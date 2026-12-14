import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import accepted, { resetAcceptedCache } from '../contributors/accepted';

interface Res { code: number; body?: unknown; headers: Record<string, string>; raw?: Buffer }
function call(url: string, method = 'GET'): Promise<Res> {
  return new Promise((resolve) => {
    const out: Res = { code: 200, headers: {} };
    const res = {
      status(c: number) { out.code = c; return res; },
      json(b: unknown) { out.body = b; resolve(out); return res; },
      setHeader(k: string, v: string) { out.headers[k] = v; },
      end(b?: Buffer) { out.raw = b; resolve(out); },
    };
    void accepted({ method, url } as VercelRequest, res as unknown as VercelResponse);
  });
}

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const OK = '20260101-000000-aaaaaaaa';
const DECLINED = '20260102-000000-bbbbbbbb';
const NEWAPP = '20260103-000000-cccccccc';
const NOCONSENT = '20260104-000000-dddddddd';
let dir: string;

const put = async (id: string, over: Record<string, unknown>) => {
  await writeFile(path.join(dir, `${id}.json`), JSON.stringify({
    id, status: 'accepted', agreePublish: true, createdAt: '2026-01-01T00:00:00.000Z', decidedAt: '2026-01-05T00:00:00.000Z',
    name: '홍길동', role: '개발자', bio: '소개 소개 소개 소개 소개', email: 'secret@example.com', interests: 'SECRET_INTEREST', referrer: 'SECRET_REF',
    conflicts: { types: ['none'], detail: 'SECRET_CONFLICT' }, tracks: ['dev'],
    sns: { telegram: 'secret_tg', x: 'hong', github: 'hong', website: 'https://hong.dev', linkedin: 'https://linkedin.com/in/hong' },
    image: `${id}.png`, ...over,
  }));
  await writeFile(path.join(dir, `${id}.png`), PNG);
};

beforeEach(async () => {
  resetAcceptedCache();
  dir = await mkdtemp(path.join(tmpdir(), 'accepted-'));
  process.env.APPLY_DIR = dir;
  await put(OK, {});
  await put(DECLINED, { status: 'declined' });
  await put(NEWAPP, { status: 'new' });
  await put(NOCONSENT, { agreePublish: false });
  await writeFile(path.join(dir, '20260105-000000-eeeeeeee.json'), '{broken');
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('GET /api/contributors/accepted', () => {
  it('수락과 공개 동의가 모두 있는 지원서만 나오고 깨진 파일은 건너뛴다', async () => {
    const r = await call('/api/contributors/accepted');
    expect(r.code).toBe(200);
    expect((r.body as { items: { id: string }[] }).items.map((i) => i.id)).toEqual([OK]);
  });

  it('공개 항목만 담고 비공개 필드는 어디에도 없다', async () => {
    const r = await call('/api/contributors/accepted');
    expect((r.body as { items: unknown[] }).items[0]).toEqual({
      id: OK, name: '홍길동', role: '개발자', bio: '소개 소개 소개 소개 소개',
      social: { x: 'hong', github: 'hong', website: 'https://hong.dev', linkedin: 'https://linkedin.com/in/hong' },
      acceptedAt: '2026-01-05T00:00:00.000Z', image: true,
    });
    const text = JSON.stringify(r.body);
    for (const s of ['secret_tg', 'secret@example.com', 'SECRET_INTEREST', 'SECRET_REF', 'SECRET_CONFLICT', 'telegram', 'email']) expect(text).not.toContain(s);
  });

  it('POST 는 405', async () => {
    expect((await call('/api/contributors/accepted', 'POST')).code).toBe(405);
    expect((await call('/api/contributors/accepted/image?id=' + OK, 'POST')).code).toBe(405);
  });

  it('60초 안에는 캐시를 쓰고, 지나면 다시 읽는다', async () => {
    const ids = async () => ((await call('/api/contributors/accepted')).body as { items: { id: string }[] }).items.map((i) => i.id);
    expect(await ids()).toEqual([OK]);
    await put(OK, { status: 'declined' });
    expect(await ids()).toEqual([OK]);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61_000);
    try {
      expect(await ids()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('폴더가 없으면 빈 목록', async () => {
    process.env.APPLY_DIR = path.join(dir, 'none');
    expect((await call('/api/contributors/accepted')).body).toEqual({ items: [] });
  });
});

describe('GET /api/contributors/accepted/image', () => {
  it('통과한 지원서의 이미지를 고정 헤더로 내준다', async () => {
    const r = await call(`/api/contributors/accepted/image?id=${OK}`);
    expect(r.code).toBe(200);
    expect(r.headers['Content-Type']).toBe('image/png');
    expect(r.headers['X-Content-Type-Options']).toBe('nosniff');
    expect(r.headers['Cache-Control']).toBe('public, max-age=300');
    expect(r.raw).toEqual(PNG);
  });

  it.each([DECLINED, NEWAPP, NOCONSENT, '20260109-000000-ffffffff', '../etc/passwd', '', 'x'])('id=%s 는 404', async (id) => {
    expect((await call(`/api/contributors/accepted/image?id=${encodeURIComponent(id)}`)).code).toBe(404);
  });

  it('id 가 없으면 404', async () => {
    expect((await call('/api/contributors/accepted/image')).code).toBe(404);
  });
});
