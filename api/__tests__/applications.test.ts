import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import apply, { telegramText } from '../contributors/apply';
import { decisionMessages, isExpired, purgeExpired, resetPurgeThrottle } from '../_lib/applications';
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
  agreePublish: true,
  website_hp: '',
  profileImage: { data: PNG.toString('base64'), type: 'image/png' },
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
    const f = (await files()).find((x) => x.endsWith('.json'))!;
    expect(f).toMatch(/^\d{8}-\d{6}-[0-9a-f]{8}\.json$/);
    expect((await stat(path.join(process.env.APPLY_DIR as string, f))).mode & 0o777).toBe(0o600);
    expect((await stat(process.env.APPLY_DIR as string)).mode & 0o777).toBe(0o700);
    expect(JSON.parse(await readFile(path.join(process.env.APPLY_DIR as string, f), 'utf-8'))).toMatchObject({ status: 'new', name: '홍길동', image: expect.stringMatching(/\.png$/) });
  });

  const saved = async () => JSON.parse(await readFile(path.join(process.env.APPLY_DIR as string, (await files()).find((x) => x.endsWith('.json'))!), 'utf-8'));

  it.each([
    ['linkedin.com/in/hong', 'https://linkedin.com/in/hong'],
    ['www.linkedin.com/in/hong', 'https://www.linkedin.com/in/hong'],
    ['https://kr.linkedin.com/in/hong', 'https://kr.linkedin.com/in/hong'],
  ])('LinkedIn %s 은 %s 로 정규화해 저장한다', async (input, out) => {
    expect((await submit(valid({ sns: { telegram: 'hong_eth', linkedin: input } }))).code).toBe(200);
    expect((await saved()).sns.linkedin).toBe(out);
  });

  it.each([['https://github.com/hong/', 'hong'], ['github.com/Hong-Dev', 'Hong-Dev'], ['@hong', 'hong']])('GitHub %s 은 핸들 %s 로 저장한다', async (input, out) => {
    expect((await submit(valid({ sns: { telegram: 'hong_eth', github: input } }))).code).toBe(200);
    expect((await saved()).sns.github).toBe(out);
  });

  it('추천인은 저장하고, 없으면 생략한다', async () => {
    expect((await submit(valid({ referrer: ' 김철수 ' }))).code).toBe(200);
    expect((await saved()).referrer).toBe('김철수');
  });
  it('추천인을 안 보내면 키가 없다', async () => {
    await submit(valid());
    expect(await saved()).not.toHaveProperty('referrer');
  });

  it.each([
    ['이름 빈값', { name: '  ' }, '이름'],
    ['텔레그램 없음', { sns: {} }, '텔레그램'],
    ['프로필 이미지 없음', { profileImage: undefined }, '프로필 이미지'],
    ['텔레그램 형식 오류', { sns: { telegram: 'ab' } }, '텔레그램'],
    ['X 형식 오류', { sns: { telegram: 'hong_eth', x: 'a b' } }, 'X'],
    ['이메일 형식 오류', { email: 'nope' }, '이메일'],
    ['none 과 다른 유형 혼합', { conflicts: { types: ['none', 'token'], detail: 'x' } }, '없음'],
    ['none 아닌데 detail 없음', { conflicts: { types: ['paid'], detail: '' } }, '설명'],
    ['website javascript:', { sns: { telegram: 'hong_eth', website: 'javascript:alert(1)' } }, 'https 주소'],
    ['website http', { sns: { telegram: 'hong_eth', website: 'http://hong.dev' } }, 'https 주소'],
    ['LinkedIn http', { sns: { telegram: 'hong_eth', linkedin: 'http://linkedin.com/in/h' } }, 'https 주소'],
    ['LinkedIn javascript:', { sns: { telegram: 'hong_eth', linkedin: 'javascript:alert(1)' } }, 'https 주소'],
    ['GitHub 하위 경로', { sns: { telegram: 'hong_eth', github: 'github.com/hong/repo' } }, 'GitHub'],
    ['GitHub 다른 도메인', { sns: { telegram: 'hong_eth', github: 'https://evil.com/hong' } }, 'GitHub'],
    ['GitHub 특수문자', { sns: { telegram: 'hong_eth', github: 'a b<script>' } }, 'GitHub'],
    ['이름 줄바꿈', { name: '홍\n길동' }, '한 줄'],
    ['이메일 줄바꿈', { email: 'a@b.c\r\nBcc: x' }, '이메일'],
    ['역할 줄바꿈', { role: 'a\nb' }, '한 줄'],
    ['sns 줄바꿈', { sns: { telegram: 'hong_eth', github: 'a\nb' } }, '한 줄'],
    ['이해관계 유형 중복', { conflicts: { types: ['token', 'token'], detail: 'x' } }, '중복'],
    ['트랙 중복', { tracks: ['dev', 'dev'] }, '중복'],
    ['동의 안 함', { agreePrivacy: false }, '개인정보'],
    ['공개 동의 안 함', { agreePublish: false }, '팀 페이지 공개'],
    ['공개 동의 없음', { agreePublish: undefined }, '팀 페이지 공개'],
    ['LinkedIn 다른 도메인', { sns: { telegram: 'hong_eth', linkedin: 'https://evil.com/in/x' } }, 'LinkedIn 주소'],
    ['LinkedIn 비슷한 도메인', { sns: { telegram: 'hong_eth', linkedin: 'https://notlinkedin.com/in/x' } }, 'LinkedIn 주소'],
    ['추천인 줄바꿈', { referrer: 'a\nb' }, '한 줄'],
    ['추천인 100자 초과', { referrer: 'a'.repeat(101) }, '100자'],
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
      expect(await files()).toHaveLength(4);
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
    expect(await files()).toHaveLength(4);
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
    expect(t).not.toContain('추천인');
    const t2 = telegramText({ ...valid(), referrer: '김철수', sns: { telegram: 'hong_eth', linkedin: 'https://linkedin.com/in/h' } } as never);
    expect(t2).toContain('추천인: 김철수');
    expect(t2).toContain('linkedin: https://linkedin.com/in/h');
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

  describe('수락·거절 DM', () => {
    const f = vi.fn();
    const post = (id: string, status: string) => call(statusHandler, { headers: auth, body: { id, status } });
    const rec = async (id: string) => JSON.parse(await readFile(path.join(process.env.APPLY_DIR as string, `${id}.json`), 'utf-8'));
    const texts = () => f.mock.calls.map((c) => (c[1].body as FormData).get('text')?.toString() ?? '');
    beforeEach(() => {
      f.mockReset().mockResolvedValue({ ok: true, status: 200 });
      vi.stubGlobal('fetch', f);
      process.env.TELEGRAM_BOT_TOKEN = 't';
      process.env.APPLY_TELEGRAM_CHAT = '-100';
    });

    it('거절이면 2통을 보내고 decidedAt 을 저장한다', async () => {
      const id = await seed();
      f.mockClear();
      expect((await post(id, 'declined')).code).toBe(200);
      expect(f).toHaveBeenCalledTimes(2);
      expect(texts()[0]).toContain('t.me/hong_eth');
      expect(texts()[0]).toContain('[컨트리뷰터 거절]');
      expect(texts()[1]).toContain('다음에 다시 도전');
      expect((await rec(id)).decidedAt).toMatch(/^\d{4}-/);
    });

    it('수락이면 할 일 안내와 축하 초안', async () => {
      const id = await seed();
      f.mockClear();
      await post(id, 'accepted');
      expect(texts()[0]).toContain('텔레그램 채널 관리자로 추가(작성자 서명 켜기). 서명 이름: 홍길동 (똑같이 맞추면 활동 기록이 자동 연결됨)');
      expect(texts()[0]).toContain('10분 안팎으로 자동 반영');
      expect(texts()[1]).toContain('축하');
    });

    it('같은 상태 재클릭은 전송 0회, reviewing 으로 돌리면 decidedAt 제거', async () => {
      const id = await seed();
      await post(id, 'declined');
      const first = (await rec(id)).decidedAt;
      f.mockClear();
      await post(id, 'declined');
      expect(f).not.toHaveBeenCalled();
      expect((await rec(id)).decidedAt).toBe(first);
      await post(id, 'reviewing');
      expect(f).not.toHaveBeenCalled();
      expect(await rec(id)).not.toHaveProperty('decidedAt');
    });

    it('notified: 성공 true, 토큰 없음 false, 대상 아님 생략', async () => {
      const id = await seed();
      expect((await post(id, 'declined')).body).toEqual({ success: true, notified: true });
      expect((await post(id, 'reviewing')).body).toEqual({ success: true });
      delete process.env.TELEGRAM_BOT_TOKEN;
      expect((await post(id, 'accepted')).body).toEqual({ success: true, notified: false });
    });

    it('토큰이 없으면 전송 없이 200', async () => {
      const id = await seed();
      delete process.env.TELEGRAM_BOT_TOKEN;
      f.mockClear();
      expect((await post(id, 'accepted')).code).toBe(200);
      expect(f).not.toHaveBeenCalled();
    });

    it.each([['reject', () => f.mockRejectedValue(new Error('boom'))], ['ok:false', () => f.mockResolvedValue({ ok: false, status: 500 })]])('전송 실패(%s)여도 200, 로그에 이름·토큰 없음', async (_n, fail) => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const id = await seed();
      fail();
      expect((await post(id, 'declined')).code).toBe(200);
      expect((await rec(id)).status).toBe('declined');
      expect(JSON.stringify(log.mock.calls)).not.toMatch(/bott|홍길동/);
    });
  });
});

describe('만료 삭제', () => {
  const DAY = 86_400_000;
  const now = new Date('2026-12-14T00:00:00Z');
  const ago = (d: number) => new Date(now.getTime() - d * DAY).toISOString();

  it('isExpired', () => {
    expect(isExpired({ status: 'declined', decidedAt: ago(366) }, now)).toBe(true);
    expect(isExpired({ status: 'declined', decidedAt: ago(364) }, now)).toBe(false);
    expect(isExpired({ status: 'accepted', decidedAt: ago(400) }, now)).toBe(false);
    expect(isExpired({ status: 'declined' }, now)).toBe(false);
  });

  it('purgeExpired 는 만료 거절의 json 과 이미지만 지운다', async () => {
    const d = process.env.APPLY_DIR as string;
    await mkdir(d, { recursive: true });
    const put = (id: string, r: object, img = false) => Promise.all([writeFile(path.join(d, `${id}.json`), JSON.stringify(r)), img ? writeFile(path.join(d, `${id}.png`), PNG) : undefined]);
    await put('20240101-000000-aaaaaaaa', { status: 'declined', decidedAt: ago(400) }, true);
    await put('20240101-000000-bbbbbbbb', { status: 'accepted', decidedAt: ago(400) });
    await put('20240101-000000-cccccccc', { status: 'declined', decidedAt: ago(10) });
    await writeFile(path.join(d, '20240101-000000-dddddddd.json'), '{broken');
    expect(await purgeExpired(d, now)).toBe(1);
    expect((await files()).sort()).toEqual(['20240101-000000-bbbbbbbb.json', '20240101-000000-cccccccc.json', '20240101-000000-dddddddd.json']);
  });

  it('isExpired 경계와 대체 규칙', () => {
    expect(isExpired({ status: 'declined', decidedAt: ago(365) }, now)).toBe(false);
    expect(isExpired({ status: 'declined', decidedAt: ago(-5) }, now)).toBe(false);
    expect(isExpired({ status: 'declined', decidedAt: 'garbage' }, now)).toBe(false);
    expect(isExpired({ status: 'declined', createdAt: ago(400) }, now)).toBe(true);
    expect(isExpired({ status: 'declined', decidedAt: 123, createdAt: ago(400) }, now)).toBe(true);
    expect(isExpired({ status: 'declined', decidedAt: 123 }, now)).toBe(false);
  });

  it('purgeExpired: 폴더 없음은 0, ID 형식이 아닌 파일은 남고, 이미지 삭제 실패면 json 이 남는다', async () => {
    const d = process.env.APPLY_DIR as string;
    expect(await purgeExpired(path.join(d, 'none'), now)).toBe(0);
    await mkdir(d, { recursive: true });
    const old = JSON.stringify({ status: 'declined', decidedAt: ago(400) });
    await writeFile(path.join(d, 'foo.json'), old);
    // 이미지 자리에 비어 있지 않은 폴더를 두면 unlink 가 EISDIR/EPERM 으로 실패한다
    await mkdir(path.join(d, '20240101-000000-eeeeeeee.png'));
    await writeFile(path.join(d, '20240101-000000-eeeeeeee.json'), old);
    expect(await purgeExpired(d, now)).toBe(0);
    expect((await files()).sort()).toEqual(['20240101-000000-eeeeeeee.json', '20240101-000000-eeeeeeee.png', 'foo.json']);
  });

  it('목록 핸들러는 1시간에 한 번만 정리한다', async () => {
    const d = process.env.APPLY_DIR as string;
    await mkdir(d, { recursive: true });
    const put = (id: string) => writeFile(path.join(d, `${id}.json`), JSON.stringify({ status: 'declined', decidedAt: ago(400) }));
    const auth = { authorization: 'Bearer pw' };
    resetPurgeThrottle();
    await put('20240101-000000-aaaaaaaa');
    await call(list, { method: 'GET', headers: { ...auth, ...freshIp() } });
    expect(await files()).toHaveLength(0);
    await put('20240101-000000-bbbbbbbb');
    await call(list, { method: 'GET', headers: { ...auth, ...freshIp() } });
    expect(await files()).toHaveLength(1);
    resetPurgeThrottle();
  });

  it('decisionMessages 는 2통을 돌려준다', () => {
    expect(decisionMessages({ name: '홍', sns: { telegram: 'hong_eth' } }, 'declined')).toHaveLength(2);
  });

  it('수락 환영 메시지에 자기소개 예시 링크가 들어간다', () => {
    const [, welcome] = decisionMessages({ name: '홍', sns: { telegram: 'hong_eth' } }, 'accepted');
    expect(welcome).toContain('https://t.me/thetickeriseth/1189');
    expect(welcome).toContain('https://t.me/thetickeriseth/700');
  });
});
