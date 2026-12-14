import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import apply, { telegramText } from '../contributors/apply';
import list, { statusHandler, deleteHandler, imageHandler } from '../admin/applications';

interface Res {
  code: number;
  body: unknown;
  headers: Record<string, string>;
  raw?: Buffer;
}
function call(handler: (q: VercelRequest, s: VercelResponse) => unknown, init: { method?: string; body?: unknown; headers?: Record<string, string>; url?: string }): Promise<Res> {
  return new Promise((resolve, reject) => {
    const out: Res = { code: 200, body: undefined, headers: {} };
    const res = {
      status(c: number) {
        out.code = c;
        return res;
      },
      json(b: unknown) {
        out.body = b;
        resolve(out);
        return res;
      },
      setHeader(k: string, v: string) {
        out.headers[k] = v;
      },
      end(b?: Buffer) {
        out.raw = b;
        resolve(out);
      },
    };
    const req = { method: init.method ?? 'POST', body: init.body, headers: init.headers ?? freshIp(), url: init.url ?? '/' };
    Promise.resolve(handler(req as unknown as VercelRequest, res as unknown as VercelResponse)).catch(reject);
  });
}

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
let ipN = 0;
const freshIp = () => ({ 'x-real-ip': `10.0.0.${++ipN}` });
const valid = (over: Record<string, unknown> = {}) => ({
  name: '홍길동',
  email: 'hong@example.com',
  bio: '이더리움 생태계를 오래 연구해 온 개발자입니다.',
  role: '',
  sns: { telegram: 'hong_eth', github: 'hong' },
  interests: 'L2',
  tracks: ['research'],
  conflicts: { types: ['none'], detail: '' },
  agreePolicy: true,
  agreePrivacy: true,
  website_hp: '',
  ...over,
});
const submit = (body: unknown, headers = freshIp()) => call(apply, { body, headers });
const err = (r: Res) => (r.body as { error: string }).error;

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'apply-'));
  process.env.APPLY_DIR = path.join(dir, 'apps');
  process.env.PUBLISH_PASSWORD = 'pw';
  delete process.env.TELEGRAM_BOT_TOKEN;
  delete process.env.APPLY_TELEGRAM_CHAT;
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});
const files = () => readdir(process.env.APPLY_DIR as string).catch(() => [] as string[]);

describe('POST /api/contributors/apply 검증', () => {
  it('정상 제출은 200 이고 json 을 0600 으로, 폴더는 0700 으로 저장한다', async () => {
    const r = await submit(valid());
    expect(r.code).toBe(200);
    expect(r.body).toEqual({ success: true });
    const [f] = await files();
    expect(f).toMatch(/^\d{8}-\d{6}-[0-9a-f]{8}\.json$/);
    expect((await stat(path.join(process.env.APPLY_DIR as string, f))).mode & 0o777).toBe(0o600);
    expect((await stat(process.env.APPLY_DIR as string)).mode & 0o777).toBe(0o700);
    expect(JSON.parse(await readFile(path.join(process.env.APPLY_DIR as string, f), 'utf-8'))).toMatchObject({ status: 'new', name: '홍길동', image: null });
  });

  it.each([
    ['이름 빈값', { name: '  ' }, '이름'],
    ['텔레그램 없음', { sns: {} }, '텔레그램'],
    ['텔레그램 형식 오류', { sns: { telegram: 'ab' } }, '텔레그램'],
    ['X 형식 오류', { sns: { telegram: 'hong_eth', x: 'a b' } }, 'X'],
    ['이메일 형식 오류', { email: 'nope' }, '이메일'],
    ['none 과 다른 유형 혼합', { conflicts: { types: ['none', 'token'], detail: 'x' } }, '없음'],
    ['none 아닌데 detail 없음', { conflicts: { types: ['paid'], detail: '' } }, '설명'],
    ['website javascript:', { sns: { telegram: 'hong_eth', website: 'javascript:alert(1)' } }, '웹사이트'],
    ['이름 줄바꿈', { name: '홍\n길동' }, '한 줄'],
    ['이메일 줄바꿈', { email: 'a@b.c\r\nBcc: x' }, '이메일'],
    ['역할 줄바꿈', { role: 'a\nb' }, '한 줄'],
    ['sns 줄바꿈', { sns: { telegram: 'hong_eth', github: 'a\nb' } }, '한 줄'],
    ['이해관계 유형 중복', { conflicts: { types: ['token', 'token'], detail: 'x' } }, '중복'],
    ['트랙 중복', { tracks: ['dev', 'dev'] }, '중복'],
    ['동의 안 함', { agreePrivacy: false }, '개인정보'],
  ])('%s 은 400 과 한국어 사유', async (_n, over, word) => {
    const r = await submit(valid(over));
    expect(r.code).toBe(400);
    expect(err(r)).toContain(word);
    expect(await files()).toHaveLength(0);
  });

  it('사진은 매직 바이트가 type 과 다르면 거절한다', async () => {
    const r = await submit(valid({ profileImage: { data: PNG.toString('base64'), type: 'image/jpeg' } }));
    expect(r.code).toBe(400);
    expect(err(r)).toContain('사진');
  });

  it('사진이 2MB 를 넘으면 거절한다', async () => {
    const big = Buffer.concat([JPEG, Buffer.alloc(2 * 1024 * 1024)]);
    const r = await submit(valid({ profileImage: { data: big.toString('base64'), type: 'image/jpeg' } }));
    expect(r.code).toBe(400);
    expect(err(r)).toContain('2MB');
  });

  it('올바른 사진은 같은 id 의 파일로 0600 저장한다', async () => {
    const r = await submit(valid({ profileImage: { data: JPEG.toString('base64'), type: 'image/jpeg' } }));
    expect(r.code).toBe(200);
    const fs = await files();
    expect(fs).toHaveLength(2);
    const jpg = fs.find((f) => f.endsWith('.jpg')) as string;
    expect(fs).toContain(jpg.replace('.jpg', '.json'));
    expect((await stat(path.join(process.env.APPLY_DIR as string, jpg))).mode & 0o777).toBe(0o600);
  });

  it('GET 은 405', async () => {
    expect((await call(apply, { method: 'GET' })).code).toBe(405);
  });

  it('허니팟이 차 있으면 200 이지만 저장하지 않는다', async () => {
    const r = await submit(valid({ website_hp: 'http://spam' }));
    expect(r.code).toBe(200);
    expect(await files()).toHaveLength(0);
  });

  it('X-Forwarded-For 를 바꿔도 같은 X-Real-IP 는 제한을 피하지 못한다', async () => {
    const real = freshIp();
    for (let i = 0; i < 3; i++) expect((await submit(valid(), { ...real, 'x-forwarded-for': `1.2.3.${i}` })).code).toBe(200);
    expect((await submit(valid(), { ...real, 'x-forwarded-for': '9.9.9.9' })).code).toBe(429);
  });

  it('하루 상한(APPLY_DAILY_MAX)을 넘으면 503 이고 저장하지 않는다', async () => {
    process.env.APPLY_DAILY_MAX = '2';
    try {
      expect((await submit(valid())).code).toBe(200);
      expect((await submit(valid())).code).toBe(200);
      const r = await submit(valid());
      expect(r.code).toBe(503);
      expect((r.body as { success: boolean }).success).toBe(false);
      expect(await files()).toHaveLength(2);
    } finally {
      delete process.env.APPLY_DAILY_MAX;
    }
  });

  it('같은 IP 의 4번째 요청은 429, 다른 IP 는 통과', async () => {
    const h = freshIp();
    for (let i = 0; i < 3; i++) expect((await submit(valid(), h)).code).toBe(200);
    expect((await submit(valid(), h)).code).toBe(429);
    expect((await submit(valid(), freshIp())).code).toBe(200);
  });
});

describe('텔레그램 알림', () => {
  beforeEach(() => {
    process.env.TELEGRAM_BOT_TOKEN = 't';
    process.env.APPLY_TELEGRAM_CHAT = '-100';
  });

  it('사진이 없으면 sendMessage(4096자 이내)', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', f);
    await submit(valid({ bio: 'ㅁ'.repeat(1000), conflicts: { types: ['paid'], detail: 'ㅁ'.repeat(1000) } }));
    expect(f.mock.calls[0][0]).toContain('/sendMessage');
    expect((f.mock.calls[0][1].body as FormData).get('text')?.toString().length).toBeLessThanOrEqual(4096);
    expect(await files()).toHaveLength(1);
  });

  it('사진이 있으면 sendPhoto, caption 1024자 이내, 링크 포함', async () => {
    const f = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal('fetch', f);
    await submit(valid({ bio: 'ㅁ'.repeat(1000), profileImage: { data: JPEG.toString('base64'), type: 'image/jpeg' } }));
    expect(f.mock.calls[0][0]).toContain('/sendPhoto');
    const caption = (f.mock.calls[0][1].body as FormData).get('caption')?.toString() ?? '';
    expect(caption.length).toBeLessThanOrEqual(1024);
    expect(caption).toContain('https://ethcollective.xyz/admin/applications');
  });

  it('텔레그램이 실패(예외·HTTP 오류)해도 저장되고 200, 로그에 토큰이 없다', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('boom https://api.telegram.org/bott/x')));
    expect((await submit(valid())).code).toBe(200);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    expect((await submit(valid())).code).toBe(200);
    expect(await files()).toHaveLength(2);
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/bott|홍길동/);
  });

  it('env 가 없으면 fetch 를 부르지 않는다', async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    await submit(valid());
    expect(f).not.toHaveBeenCalled();
  });

  it('요약 텍스트에 이름·연락처·트랙이 들어간다', () => {
    const t = telegramText({ ...valid(), tracks: ['dev'], sns: { telegram: 'hong_eth', github: 'hong' } } as never);
    expect(t).toContain('홍길동');
    expect(t).toContain('@hong_eth');
    expect(t).toContain('개발');
  });
});

describe('관리자 API', () => {
  const auth = { authorization: 'Bearer pw' };
  beforeEach(() => {
    delete process.env.APPLICATIONS_PASSWORD;
  });
  const seed = async (img = false) => {
    await submit(valid(img ? { profileImage: { data: PNG.toString('base64'), type: 'image/png' } } : {}));
    return (await files()).filter((f) => f.endsWith('.json')).sort().at(-1)!.slice(0, -5);
  };

  it.each([
    ['list', list, 'GET'],
    ['status', statusHandler, 'POST'],
    ['delete', deleteHandler, 'POST'],
    ['image', imageHandler, 'GET'],
  ] as const)('%s 는 인증이 없거나 틀리면 401', async (_n, h, method) => {
    expect((await call(h, { method, body: {} })).code).toBe(401);
    expect((await call(h, { method, body: {}, headers: { authorization: 'Bearer x' } })).code).toBe(401);
  });

  it('같은 IP 에서 실패 11번째는 429, 다른 IP 는 401', async () => {
    const h = { ...freshIp(), authorization: 'Bearer nope' };
    for (let i = 0; i < 10; i++) expect((await call(list, { method: 'GET', headers: h })).code).toBe(401);
    expect((await call(list, { method: 'GET', headers: h })).code).toBe(429);
    expect((await call(list, { method: 'GET', headers: { ...auth, 'x-real-ip': (h as Record<string, string>)['x-real-ip'] } })).code).toBe(429);
    expect((await call(list, { method: 'GET', headers: { ...freshIp(), authorization: 'Bearer nope' } })).code).toBe(401);
  });

  it('APPLICATIONS_PASSWORD 가 있으면 PUBLISH_PASSWORD 는 거절하고 그 값만 받는다', async () => {
    process.env.APPLICATIONS_PASSWORD = 'apps-pw';
    try {
      expect((await call(list, { method: 'GET', headers: { ...freshIp(), authorization: 'Bearer pw' } })).code).toBe(401);
      expect((await call(list, { method: 'GET', headers: { ...freshIp(), authorization: 'Bearer apps-pw' } })).code).toBe(200);
    } finally {
      delete process.env.APPLICATIONS_PASSWORD;
    }
  });

  it('목록은 최신순이고 이미지 파일명을 숨긴다', async () => {
    const a = await seed(true);
    await new Promise((r) => setTimeout(r, 1100));
    const b = await seed();
    const r = await call(list, { method: 'GET', headers: auth });
    const items = (r.body as { items: Record<string, unknown>[] }).items;
    expect(items.map((i) => i.id)).toEqual([b, a]);
    expect(items[1]).toMatchObject({ hasImage: true });
    expect(items[1]).not.toHaveProperty('image');
  });

  it('id 형식이 틀리면 400 (경로 탈출 포함)', async () => {
    for (const id of ['../etc/passwd', 'abc', '20260101-000000-ZZZZZZZZ', 5]) {
      expect((await call(statusHandler, { headers: auth, body: { id, status: 'new' } })).code).toBe(400);
      expect((await call(deleteHandler, { headers: auth, body: { id } })).code).toBe(400);
    }
    expect((await call(imageHandler, { method: 'GET', headers: auth, url: '/api/admin/applications/image?id=../../x' })).code).toBe(400);
  });

  it('상태를 바꾸고, 잘못된 상태는 400', async () => {
    const id = await seed();
    expect((await call(statusHandler, { headers: auth, body: { id, status: 'accepted' } })).code).toBe(200);
    expect(JSON.parse(await readFile(path.join(process.env.APPLY_DIR as string, `${id}.json`), 'utf-8')).status).toBe('accepted');
    expect((await call(statusHandler, { headers: auth, body: { id, status: 'weird' } })).code).toBe(400);
  });

  it('이미지는 고정 Content-Type·nosniff·no-store 로 내준다', async () => {
    const id = await seed(true);
    const r = await call(imageHandler, { method: 'GET', headers: auth, url: `/api/admin/applications/image?id=${id}` });
    expect(r.code).toBe(200);
    expect(r.headers).toMatchObject({ 'Content-Type': 'image/png', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
    expect(r.raw?.equals(PNG)).toBe(true);
  });

  it('삭제는 json 과 이미지를 모두 지운다', async () => {
    const id = await seed(true);
    expect(await files()).toHaveLength(2);
    expect((await call(deleteHandler, { headers: auth, body: { id } })).code).toBe(200);
    expect(await files()).toHaveLength(0);
    expect((await call(deleteHandler, { headers: auth, body: { id } })).code).toBe(404);
  });
});
