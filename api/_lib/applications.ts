import type { VercelRequest, VercelResponse } from '@vercel/node';
import { checkAdmin } from './auth.js';

/** 지원서 저장 폴더. 호출 때마다 읽어 테스트에서 바꿀 수 있게 한다 */
export const applyDir = () => process.env.APPLY_DIR ?? '/var/lib/ethcollective/applications';

/** 서버가 만든 id 형식. 경로에는 이 형식을 통과한 값만 쓴다 */
export const ID_RE = /^\d{8}-\d{6}-[0-9a-f]{8}$/;
export const IMAGE_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const;
export const EXT_TYPE = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as const;
export const STATUSES = ['new', 'reviewing', 'accepted', 'declined'] as const;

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
