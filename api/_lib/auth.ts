import { createHash, timingSafeEqual } from 'crypto';

function safeCompare(a: string, b: string): boolean {
  // sha256 으로 길이를 맞춘 뒤 비교해 길이 정보도 새지 않게 한다
  return timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
}

/** 관리자 비밀번호(기본 PUBLISH_PASSWORD) 확인. 서버에 비밀번호가 없으면 'misconfigured' */
export function checkAdmin(password: unknown, expected = process.env.PUBLISH_PASSWORD): 'ok' | 'invalid' | 'misconfigured' {
  if (!expected) return 'misconfigured';
  return typeof password === 'string' && password && safeCompare(password, expected) ? 'ok' : 'invalid';
}
