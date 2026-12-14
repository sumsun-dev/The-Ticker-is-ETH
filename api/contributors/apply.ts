import type { VercelRequest, VercelResponse } from '@vercel/node';
import { randomBytes } from 'node:crypto';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { applyDir, clientIp, IMAGE_EXT, limiter, telegramSend } from '../_lib/applications.js';

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const TRACKS = ['telegram', 'research', 'dev', 'events', 'other'] as const;
const CONFLICTS = ['none', 'project', 'token', 'investment', 'paid', 'other'] as const;

const oneLine = (label: string) => [(v: string) => !/[\r\n]/.test(v), `${label}은(는) 한 줄로 써 주세요.`] as const;

const str = (label: string, min: number, max: number, single = false) => {
  const base = z
    .string({ error: `${label}을(를) 입력해 주세요.` })
    .trim()
    .min(min, min === 1 ? `${label}을(를) 입력해 주세요.` : `${label}은(는) ${min}자 이상 써 주세요.`)
    .max(max, `${label}은(는) ${max}자 이하로 써 주세요.`);
  return single ? base.refine(...oneLine(label)) : base;
};

const optStr = (label: string, max: number) =>
  z.string().trim().max(max, `${label}은(는) ${max}자 이하로 써 주세요.`).refine(...oneLine(label)).optional();

/** 앞의 @·주소를 떼고 형식을 검사한 핸들. 빈 문자열은 선택 칸이라 undefined */
const handle = (label: string, re: RegExp, hosts: string[]) =>
  z
    .string({ error: `${label} 핸들을 입력해 주세요.` })
    .trim()
    .max(200, `${label}은(는) 200자 이하로 써 주세요.`)
    .refine(...oneLine(label))
    .transform((v) => {
      let h = v.replace(/^https?:\/\/(www\.)?/i, '');
      for (const host of hosts) if (h.toLowerCase().startsWith(`${host}/`)) h = h.slice(host.length + 1);
      return h.replace(/^@/, '').replace(/\/+$/, '');
    })
    .refine((h) => re.test(h), `${label} 핸들 형식이 올바르지 않습니다.`);

/** 매직 바이트로 실제 형식 확인 */
function sniff(buf: Buffer): keyof typeof IMAGE_EXT | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

export const imageSchema = z
  .object({ data: z.string().max(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 8, '사진은 2MB 이하여야 합니다.'), type: z.enum(['image/jpeg', 'image/png', 'image/webp'], { error: '사진은 JPG, PNG, WEBP만 가능합니다.' }) }, { error: '프로필 이미지를 올려 주세요.' })
  .superRefine((v, ctx) => {
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(v.data)) return ctx.addIssue({ code: 'custom', message: '사진 데이터가 올바르지 않습니다.' });
    const buf = Buffer.from(v.data, 'base64');
    if (buf.length > MAX_IMAGE_BYTES) return ctx.addIssue({ code: 'custom', message: '사진은 2MB 이하여야 합니다.' });
    if (sniff(buf) !== v.type) ctx.addIssue({ code: 'custom', message: '사진 파일 형식이 올바르지 않습니다.' });
  });

const HTTPS_MSG = 'https 주소를 넣어 주세요.';
const parseUrl = (v: string) => {
  try {
    return new URL(v);
  } catch {
    return null;
  }
};

const website = optStr('웹사이트', 200).superRefine((v, ctx) => {
  if (v && parseUrl(v)?.protocol !== 'https:') ctx.addIssue({ code: 'custom', message: HTTPS_MSG });
});

/** LinkedIn 주소. 비면 통과, linkedin.com 으로 시작하면 https:// 를 붙이고, https 가 아니거나 호스트가 linkedin.com 이 아니면 거부 */
const linkedin = optStr('LinkedIn', 200)
  .transform((v) => (v && /^(www\.)?linkedin\.com\//i.test(v) ? `https://${v}` : v))
  .superRefine((v, ctx) => {
    if (!v) return;
    const u = parseUrl(v);
    if (u && u.protocol !== 'https:') ctx.addIssue({ code: 'custom', message: HTTPS_MSG });
    else if (!u || !/(^|\.)linkedin\.com$/i.test(u.hostname)) ctx.addIssue({ code: 'custom', message: 'LinkedIn 주소를 확인해 주세요.' });
  });

const schema = z.object({
  name: str('이름', 1, 50, true),
  email: z.string().trim().max(254, '이메일은 254자 이하로 써 주세요.').pipe(z.email('이메일 형식이 올바르지 않습니다.')).optional(),
  profileImage: imageSchema,
  bio: str('소개', 20, 1000),
  role: z.string().trim().max(200, '역할은 200자 이하로 써 주세요.').refine(...oneLine('역할')),
  sns: z
    .object({
      x: handle('X', /^[A-Za-z0-9_]{1,15}$/, ['x.com', 'twitter.com']).optional(),
      telegram: handle('텔레그램', /^[A-Za-z0-9_]{5,32}$/, ['t.me']),
      github: handle('GitHub', /^[A-Za-z0-9-]{1,39}$/, ['github.com']).optional(),
      website,
      linkedin,
    }),
  interests: str('관심 분야', 1, 500),
  referrer: optStr('추천인', 100),
  tracks: z
    .array(z.enum(TRACKS, { error: '지원 분야가 올바르지 않습니다.' }), { error: '지원 분야를 선택해 주세요.' })
    .min(1, '지원 분야를 하나 이상 선택해 주세요.')
    .max(6)
    .refine((a) => new Set(a).size === a.length, '지원 분야가 중복되었습니다.'),
  conflicts: z
    .object({
      types: z
        .array(z.enum(CONFLICTS, { error: '이해관계 유형이 올바르지 않습니다.' }))
        .min(1, '이해관계 유형을 선택해 주세요.')
        .max(6)
        .refine((a) => new Set(a).size === a.length, '이해관계 유형이 중복되었습니다.'),
      detail: z.string().trim().max(1000, '이해관계 설명은 1000자 이하로 써 주세요.'),
    })
    .superRefine((c, ctx) => {
      if (c.types.includes('none') && c.types.length > 1) ctx.addIssue({ code: 'custom', message: '"없음"은 다른 유형과 함께 고를 수 없습니다.' });
      else if (!c.types.includes('none') && !c.detail) ctx.addIssue({ code: 'custom', message: '이해관계를 구체적으로 설명해 주세요.' });
    }),
  agreePolicy: z.literal(true, { error: '운영 원칙에 동의해 주세요.' }),
  agreePrivacy: z.literal(true, { error: '개인정보 수집에 동의해 주세요.' }),
  agreePublish: z.literal(true, { error: '팀 페이지 공개에 동의해 주세요.' }),
});

// ponytail: 메모리 레이트 리밋(재시작 시 초기화). nginx limit_req 가 1차, 하루 상한이 최후 방어선
const hits = limiter(10 * 60 * 1000, 3, 5000);

/** 오늘(UTC) 접수된 건수. 파일명 날짜 접두로 센다 */
async function todayCount(dir: string, d: Date): Promise<number> {
  const prefix = d.toISOString().slice(0, 10).replaceAll('-', '');
  return (await readdir(dir).catch(() => [] as string[])).filter((n) => n.startsWith(prefix) && n.endsWith('.json')).length;
}

type Input = z.infer<typeof schema>;

const TRACK_KO: Record<string, string> = { telegram: '텔레그램 콘텐츠 작성', research: '리서치 작성', dev: '개발', events: '이벤트 개최', other: '기타' };
const CONFLICT_KO: Record<string, string> = { none: '없음', project: '프로젝트', token: '토큰', investment: '투자', paid: '유상 활동', other: '기타' };

export function telegramText(a: Input): string {
  const sns = Object.entries(a.sns).filter(([k, v]) => v && (k === 'github' || k === 'website' || k === 'linkedin')).map(([k, v]) => `${k}: ${v}`).join(', ') || '-';
  return [
    '새 컨트리뷰터 지원서',
    `이름: ${a.name}`,
    `텔레그램: @${a.sns.telegram}`,
    ...(a.sns.x ? [`X: @${a.sns.x}`] : []),
    ...(a.email ? [`이메일: ${a.email}`] : []),
    `활동: ${a.tracks.map((t) => TRACK_KO[t]).join(', ')}`,
    `역할: ${a.role || '-'}`,
    `링크: ${sns}`,
    ...(a.referrer ? [`추천인: ${a.referrer}`] : []),
    `이해관계: ${a.conflicts.types.map((t) => CONFLICT_KO[t]).join(', ')}${a.conflicts.detail ? ` (${a.conflicts.detail.slice(0, 200)})` : ''}`,
    `소개: ${a.bio.slice(0, 300)}`,
    'https://ethcollective.xyz/admin/applications',
  ].join('\n');
}

/** 실패해도 저장을 막지 않는다 */
async function notify(a: Input, image?: { buf: Buffer; type: string }) {
  const text = telegramText(a);
  const form = new FormData();
  if (image) {
    form.set('caption', text.slice(0, 1024)); // ponytail: 링크가 잘릴 수 있어 소개는 앞 300자만 담음
    form.set('photo', new Blob([new Uint8Array(image.buf)], { type: image.type }), `photo.${IMAGE_EXT[image.type as keyof typeof IMAGE_EXT]}`);
  } else {
    form.set('text', text.slice(0, 4096));
  }
  await telegramSend(image ? 'sendPhoto' : 'sendMessage', form);
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: '허용되지 않는 요청입니다.' });
  const ip = clientIp(req);
  if (hits.blocked(ip) || !hits.add(ip)) return res.status(429).json({ success: false, error: '요청이 너무 잦습니다. 잠시 후 다시 시도해 주세요.' });

  const body = (req.body ?? {}) as Record<string, unknown>;
  if (typeof body.website_hp === 'string' && body.website_hp !== '') return res.status(200).json({ success: true }); // 허니팟: 봇에게는 성공처럼 보인다

  const parsed = schema.safeParse(body);
  if (!parsed.success) return res.status(400).json({ success: false, error: parsed.error.issues[0]?.message ?? '입력값이 올바르지 않습니다.' });
  const a = parsed.data;

  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const id = `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}-${randomBytes(4).toString('hex')}`;
  const dir = applyDir();
  if ((await todayCount(dir, d)) >= (Number(process.env.APPLY_DAILY_MAX) || 50)) return res.status(503).json({ success: false, error: '오늘 접수 가능한 건수가 모두 찼습니다. 내일 다시 시도해 주세요.' });
  const image = a.profileImage && { buf: Buffer.from(a.profileImage.data, 'base64'), type: a.profileImage.type, file: `${id}.${IMAGE_EXT[a.profileImage.type]}` };

  try {
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (image) await writeFile(path.join(dir, image.file), image.buf, { mode: 0o600, flag: 'wx' });
    const { profileImage: _omit, ...rest } = a;
    void _omit;
    await writeFile(path.join(dir, `${id}.json`), JSON.stringify({ id, status: 'new', createdAt: d.toISOString(), ...rest, image: image?.file ?? null }, null, 2), { mode: 0o600, flag: 'wx' });
  } catch (e) {
    console.error('[apply] save failed:', e instanceof Error ? e.message.replaceAll(dir, '<dir>') : 'error');
    return res.status(500).json({ success: false, error: '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
  }

  await notify(a, image);
  return res.status(200).json({ success: true });
}
