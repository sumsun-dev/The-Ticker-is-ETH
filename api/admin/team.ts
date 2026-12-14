import type { VercelRequest, VercelResponse } from '@vercel/node';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { createFile, getFileContent, updateFile } from '../_lib/github.js';
import { IMAGE_EXT, requireAdmin } from '../_lib/applications.js';
import { imageSchema } from '../contributors/apply.js';

const PATH = 'src/data/team-overrides.json';
const MAX_FILE_BYTES = 200 * 1024;

const oneLine = (label: string) => [(v: string) => !/[\r\n]/.test(v), `${label}은(는) 한 줄로 써 주세요.`] as const;
const line = (label: string, min: number, max: number) =>
  z.string().trim().min(min, `${label}을(를) 입력해 주세요.`).max(max, `${label}은(는) ${max}자 이하로 써 주세요.`).refine(...oneLine(label));

const parseUrl = (v: string) => {
  try {
    return new URL(v);
  } catch {
    return null;
  }
};
const httpsUrl = (label: string, hostOk: (h: string) => boolean = () => true) =>
  z.string().max(300, `${label}은(는) 300자 이하로 써 주세요.`).refine((v) => {
    const u = parseUrl(v);
    return !!u && u.protocol === 'https:' && !u.username && !u.password && hostOk(u.hostname);
  }, `${label}은(는) https 주소여야 합니다.`);

/** 빈 문자열은 "그 링크 지우기" */
const orEmpty = (s: z.ZodType<string>) => z.union([z.literal(''), s]);
const social = z.strictObject({
  twitter: orEmpty(z.string().regex(/^https:\/\/x\.com\/[A-Za-z0-9_]{1,15}$/, 'X 핸들 형식이 올바르지 않습니다.')).optional(),
  github: orEmpty(z.string().regex(/^https:\/\/github\.com\/[A-Za-z0-9-]{1,39}$/, 'GitHub 핸들 형식이 올바르지 않습니다.')).optional(),
  telegram: orEmpty(z.string().regex(/^https:\/\/t\.me\/[A-Za-z0-9_]{3,64}$/, '텔레그램 주소 형식이 올바르지 않습니다.')).optional(),
  website: orEmpty(httpsUrl('웹사이트')).optional(),
  linkedin: orEmpty(httpsUrl('LinkedIn', (h) => h === 'linkedin.com' || h.endsWith('.linkedin.com'))).optional(),
});

const avatarUrl = z.string().max(200).regex(/^\/assets\/[A-Za-z0-9._/-]+$/, '사진 경로가 올바르지 않습니다.').refine((v) => !v.includes('..'), '사진 경로가 올바르지 않습니다.');
const highlights = z.array(z.strictObject({ title: line('활동 제목', 1, 100), url: httpsUrl('활동 링크').optional() })).max(20, '주요 활동은 20개까지입니다.');
const key = z.string().regex(/^[a-z0-9가-힣][a-z0-9가-힣 ._-]{0,49}$/, '키 형식이 올바르지 않습니다.');
const name = line('이름', 1, 50);
const role = line('역할', 0, 200);
const bio = z.string().trim().max(1000, '소개는 1000자 이하로 써 주세요.');

const memberOverride = z.strictObject({
  hidden: z.literal(true).optional(),
  removed: z.literal(true).optional(),
  name: name.optional(),
  role: role.optional(),
  bio: bio.optional(),
  avatarUrl: avatarUrl.optional(),
  social: social.optional(),
  highlights: highlights.optional(),
});

const added = z.strictObject({
  key,
  memberType: z.enum(['core', 'contributor']),
  name,
  role,
  bio,
  avatarUrl: avatarUrl.optional(),
  social,
  highlights,
  period: line('기간', 0, 50).optional(),
  hidden: z.literal(true).optional(),
});

const overridesSchema = z.strictObject({
  members: z.record(key, memberOverride),
  added: z.array(added).max(200).refine((a) => new Set(a.map((m) => m.key)).size === a.length, '추가한 멤버의 키가 중복되었습니다.'),
});

const bodySchema = z.object({ sha: z.string().regex(/^[0-9a-f]{40}$/, 'sha 형식이 올바르지 않습니다.'), overrides: overridesSchema });

/** GET 읽기, POST 저장 */
export default function handler(req: VercelRequest, res: VercelResponse) {
  return req.method === 'POST' ? saveHandler(req, res) : readHandler(req, res);
}

/** 저장소의 최신 덮어쓰기와 sha (배포 전에도 최신 편집이 보이게) */
async function readHandler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  try {
    const f = await getFileContent(PATH);
    return res.status(200).json({ sha: f.sha, overrides: JSON.parse(Buffer.from(f.content, 'base64').toString('utf-8')) });
  } catch (e) {
    console.error('[team] read failed:', e instanceof Error ? e.message.slice(0, 120) : 'error');
    return res.status(502).json({ error: 'GitHub read failed' });
  }
}

async function saveHandler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (!requireAdmin(req, res)) return;
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid body' });
  const text = `${JSON.stringify(parsed.data.overrides, null, 2)}\n`;
  if (Buffer.byteLength(text) > MAX_FILE_BYTES) return res.status(400).json({ error: '저장할 내용이 너무 큽니다.' });
  try {
    await updateFile(PATH, text, parsed.data.sha, 'chore: update team overrides [admin]');
  } catch (e) {
    const msg = e instanceof Error ? e.message : '';
    if (/: 409 /.test(msg)) return res.status(409).json({ error: 'Conflict' });
    console.error('[team] save failed:', msg.slice(0, 120));
    return res.status(502).json({ error: 'GitHub write failed' });
  }
  return res.status(200).json({ success: true });
}

const slugOf = (v: unknown) => (typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30) : '') || 'member';

export async function avatarHandler(req: VercelRequest, res: VercelResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const body = (req.body ?? {}) as { slug?: unknown; image?: unknown };
  const img = imageSchema.safeParse(body.image);
  if (!img.success) return res.status(400).json({ error: img.error.issues[0]?.message ?? 'Invalid image' });
  const path = `public/assets/team/custom/${slugOf(body.slug)}-${randomBytes(4).toString('hex')}.${IMAGE_EXT[img.data.type]}`;
  try {
    await createFile(path, Buffer.from(img.data.data, 'base64'), 'chore: add team photo [admin]');
  } catch (e) {
    console.error('[team] upload failed:', e instanceof Error ? e.message.slice(0, 120) : 'error');
    return res.status(502).json({ error: 'GitHub write failed' });
  }
  return res.status(200).json({ avatarUrl: path.replace(/^public/, '') });
}
