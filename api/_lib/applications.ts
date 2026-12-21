import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readdir, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { checkAdmin } from './auth.js';

/** 지원서 저장 폴더. 호출 때마다 읽어 테스트에서 바꿀 수 있게 한다 */
export const applyDir = () => process.env.APPLY_DIR ?? '/var/lib/ethcollective/applications';

/** 서버가 만든 id 형식. 경로에는 이 형식을 통과한 값만 쓴다 */
export const ID_RE = /^\d{8}-\d{6}-[0-9a-f]{8}$/;
export const IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
export const EXT_TYPE = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
export const STATUSES = ['new', 'reviewing', 'accepted', 'declined'] as const;

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

interface Rec {
  name?: string;
  status?: string;
  decidedAt?: unknown;
  createdAt?: unknown;
  sns?: { telegram?: string };
  [k: string]: unknown;
}

/** 거절 후 1년이 지난 지원서인가. 수락·결정 시각 없음은 절대 만료되지 않는다 */
export function isExpired(rec: Rec, now: Date): boolean {
  if (rec.status !== 'declined') return false;
  const at = typeof rec.decidedAt === 'string' ? rec.decidedAt : rec.createdAt; // decidedAt 이 없거나 문자열이 아니면 접수 시각
  if (typeof at !== 'string') return false;
  const t = Date.parse(at);
  return Number.isFinite(t) && now.getTime() - t > YEAR_MS;
}

/** 만료된 지원서의 json 과 이미지를 지우고 개수를 돌려준다. 읽기 실패 파일은 건너뜀 */
export async function purgeExpired(dir: string, now: Date): Promise<number> {
  let n = 0;
  for (const f of await readdir(dir).catch(() => [] as string[])) {
    const id = f.slice(0, -5);
    if (!f.endsWith('.json') || !ID_RE.test(id)) continue;
    try {
      if (!isExpired(JSON.parse(await readFile(path.join(dir, f), 'utf-8')) as Rec, now)) continue;
      // 이미지를 먼저 지운다. ENOENT 외 오류면 json 을 남겨 다음 기회에 다시 시도한다
      for (const ext of Object.keys(EXT_TYPE)) {
        await unlink(path.join(dir, `${id}.${ext}`)).catch((e: NodeJS.ErrnoException) => {
          if (e.code !== 'ENOENT') throw e;
        });
      }
      await unlink(path.join(dir, f));
      n++;
    } catch {
      // 깨진 파일은 건너뜀
    }
  }
  return n;
}

/** best-effort 정리. 실패해도 본 요청은 진행하고 로그는 개수만 남긴다 */
// ponytail: 크론 대신 요청 시 정리. 접수가 끊겨 아무도 안 열면 늦어질 수 있음
let lastRun = 0;
/** 테스트용: 1시간 제한 초기화 */
export const resetPurgeThrottle = () => {
  lastRun = 0;
};
export async function purgeQuietly(): Promise<void> {
  if (Date.now() - lastRun < 60 * 60 * 1000) return;
  lastRun = Date.now();
  try {
    const n = await purgeExpired(applyDir(), new Date());
    if (n) console.error(`[apply] purged ${n} expired`);
  } catch {
    // 무시
  }
}

/** 수락·거절 때 코어 팀에 보낼 [안내, 복사용 초안] */
export function decisionMessages(rec: Rec, status: 'accepted' | 'declined'): [string, string] {
  const name = rec.name ?? '';
  const tg = rec.sns?.telegram ?? '';
  const head = `[컨트리뷰터 ${status === 'accepted' ? '수락' : '거절'}] ${name} (@${tg})\n대화 열기: https://t.me/${tg}\n\n`;
  if (status === 'declined') {
    return [
      `${head}다음 메시지를 길게 눌러 복사한 뒤, 위 링크로 대화를 열어 보내 주세요.`,
      `안녕하세요, ${name} 님. ECK 컨트리뷰터에 지원해 주셔서 진심으로 감사드립니다.\n\n코어 팀이 지원서를 함께 살펴보았지만, 아쉽게도 이번에는 함께하지 못하게 되었습니다. 지원서에 담아 주신 관심과 시간은 저희에게도 큰 힘이 되었습니다.\n\nECK 컨트리뷰터는 상시 모집하고 있으니, 다음에 다시 도전해 주시면 반갑게 살펴보겠습니다. 앞으로도 ECK와 이더리움 한국 커뮤니티에 꾸준한 관심 부탁드립니다.\n\nECK 코어 팀 드림`,
    ];
  }
  return [
    `${head}할 일\n1. 다음 환영 메시지를 복사해 보내기\n2. 텔레그램 채널 관리자로 추가(작성자 서명 켜기). 서명 이름: ${name} (똑같이 맞추면 활동 기록이 자동 연결됨)\n\n팀 페이지에는 10분 안팎으로 자동 반영됩니다.\n관리자 화면: https://ethcollective.xyz/admin/applications`,
    `안녕하세요, ${name} 님. ECK 컨트리뷰터로 함께하시게 된 것을 진심으로 축하드립니다!\n\n코어 팀이 지원서를 함께 검토했고, ${name} 님과 함께하기로 했습니다. 한국에 지속가능한 이더리움 커뮤니티를 만드는 길에 함께해 주셔서 고맙습니다.\n\n첫 단계로 ECK 텔레그램 채널에 간단한 자기소개를 올려 주세요. 하고 계신 일과 관심 분야, 채널에서 다뤄 보고 싶은 주제를 편하게 적어 주시면 됩니다. 먼저 합류한 분들의 자기소개도 참고해 보세요.\nhttps://t.me/thetickeriseth/1189\nhttps://t.me/thetickeriseth/700\n\n채널 관리자 권한과 팀 페이지 등록은 곧 안내드리겠습니다.\n\n궁금한 점은 언제든 이 대화로 편하게 물어봐 주세요.\n\nECK 코어 팀 드림`,
  ];
}

/** 코어 팀 텔레그램 전송. env 가 없으면 false, 실패해도 던지지 않고(로그에는 상태 코드·오류 종류만) false */
export async function telegramSend(method: 'sendMessage' | 'sendPhoto', form: FormData): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.APPLY_TELEGRAM_CHAT;
  if (!token || !chat) return false;
  try {
    form.set('chat_id', chat);
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST', body: form, signal: AbortSignal.timeout(8000) });
    if (!r.ok) console.error(`[apply] telegram ${method} status ${r.status}`);
    return r.ok;
  } catch (e) {
    console.error('[apply] telegram failed:', e instanceof Error ? e.name : 'error');
    return false;
  }
}

/** IP 별 슬라이딩 윈도 카운터(메모리). 오래된 키는 타이머가 치우고, 키가 cap 을 넘으면 새 키는 기록하지 못한다(add=false) */
export function limiter(windowMs: number, max: number, cap: number) {
  const m = new Map<string, number[]>();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of m) if (v.every((t) => now - t >= windowMs)) m.delete(k);
  }, 60_000).unref();
  const recent = (ip: string) => (m.get(ip) ?? []).filter((t) => Date.now() - t < windowMs);
  return {
    blocked: (ip: string) => recent(ip).length >= max,
    add(ip: string) {
      if (!m.has(ip) && m.size >= cap) return false;
      m.set(ip, [...recent(ip), Date.now()]);
      return true;
    },
  };
}

/** nginx 가 `proxy_set_header X-Real-IP $remote_addr` 로 덮어쓴 값만 믿는다. X-Forwarded-For 는 클라이언트가 위조할 수 있어 쓰지 않는다 */
export function clientIp(req: VercelRequest): string {
  const real = req.headers['x-real-ip'];
  return (Array.isArray(real) ? real[0] : real) || req.socket?.remoteAddress || 'unknown';
}

// 실패 15분에 10회 → 429 (비밀번호 추측 방지)
const failures = limiter(15 * 60 * 1000, 10, 5000);

/** 관리자 비밀번호를 Authorization: Bearer 헤더로 받아 확인한다. 실패하면 응답까지 보내고 false */
export function requireAdmin(req: VercelRequest, res: VercelResponse): boolean {
  const ip = clientIp(req);
  if (failures.blocked(ip)) {
    res.status(429).json({ error: 'Too many attempts' });
    return false;
  }
  const auth = req.headers.authorization;
  // APPLICATIONS_PASSWORD 가 있으면 지원서 API 는 그것만 받는다(없으면 PUBLISH_PASSWORD)
  const result = checkAdmin(typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : '', process.env.APPLICATIONS_PASSWORD || process.env.PUBLISH_PASSWORD);
  if (result === 'ok') return true;
  if (result === 'misconfigured') res.status(500).json({ error: 'Server misconfigured' });
  else if (!failures.add(ip)) res.status(429).json({ error: 'Too many attempts' });
  else res.status(401).json({ error: 'Invalid password' });
  return false;
}
