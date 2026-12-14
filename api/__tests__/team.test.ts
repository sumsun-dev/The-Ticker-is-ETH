import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { VercelRequest, VercelResponse } from '@vercel/node';

const gh = vi.hoisted(() => ({
  createFile: vi.fn().mockResolvedValue(undefined),
  getFileContent: vi.fn(),
  updateFile: vi.fn().mockResolvedValue(undefined),
  deleteFile: vi.fn(),
}));
vi.mock('../_lib/github.js', () => gh);
import handler, { avatarHandler } from '../admin/team';

const SHA = 'a'.repeat(40);
let n = 0;
const call = async (h: (q: VercelRequest, s: VercelResponse) => unknown, method: string, body?: unknown, auth: string | null = 'Bearer pw') => {
  let status = 200;
  let json: Record<string, unknown> = {};
  const headers: Record<string, string> = {};
  const res = { status: (c: number) => ((status = c), res), json: (j: Record<string, unknown>) => ((json = j), res), setHeader: (k: string, v: string) => void (headers[k] = v) } as unknown as VercelResponse;
  const req = { method, body, headers: { 'x-real-ip': `10.1.0.${++n % 250}`, ...(auth ? { authorization: auth } : {}) } } as unknown as VercelRequest;
  await h(req, res);
  return { status, json, headers };
};
const save = (overrides: unknown, extra: Record<string, unknown> = {}) => call(handler, 'POST', { sha: SHA, overrides, ...extra });
const empty = { members: {}, added: [] };
const withMember = (m: Record<string, unknown>) => ({ members: { alice: m }, added: [] });
const added = (m: Record<string, unknown>) => ({ members: {}, added: [{ key: 'k', memberType: 'contributor', name: 'N', role: '', bio: '', social: {}, highlights: [], ...m }] });

beforeEach(() => {
  process.env.APPLICATIONS_PASSWORD = 'pw';
  vi.clearAllMocks();
});

describe('admin team API', () => {
  it('인증 없거나 틀리면 401', async () => {
    expect((await call(handler, 'GET', undefined, null)).status).toBe(401);
    expect((await call(handler, 'POST', { sha: SHA, overrides: empty }, 'Bearer bad')).status).toBe(401);
    expect((await call(avatarHandler, 'POST', {}, null)).status).toBe(401);
    expect(gh.updateFile).not.toHaveBeenCalled();
  });

  it('허용하지 않는 메서드는 405, 모든 응답 no-store', async () => {
    const r = await call(handler, 'DELETE');
    expect(r.status).toBe(405);
    expect(r.headers['Cache-Control']).toBe('no-store');
    expect((await call(avatarHandler, 'GET')).status).toBe(405);
  });

  it('GET 은 최신 파일과 sha 를 돌려준다', async () => {
    gh.getFileContent.mockResolvedValue({ sha: SHA, content: Buffer.from(JSON.stringify(empty)).toString('base64') });
    const r = await call(handler, 'GET');
    expect(r.status).toBe(200);
    expect(r.json).toEqual({ sha: SHA, overrides: empty });
    expect(gh.getFileContent).toHaveBeenCalledWith('src/data/team-overrides.json');
  });

  it('정상 저장은 updateFile 을 부른다', async () => {
    const ov = withMember({ hidden: true, bio: '소개', social: { twitter: 'https://x.com/ab_c', linkedin: 'https://www.linkedin.com/in/x', github: '' }, avatarUrl: '/assets/team/custom/a-1234abcd.png', highlights: [{ title: 't', url: 'https://a.com/x' }] });
    const r = await save(ov);
    expect(r.status).toBe(200);
    const [path, content, sha, msg] = gh.updateFile.mock.calls[0];
    expect(path).toBe('src/data/team-overrides.json');
    expect(JSON.parse(content)).toEqual(ov);
    expect(sha).toBe(SHA);
    expect(msg).toMatch(/team overrides/);
  });

  it('sha 불일치(GitHub 409)는 409', async () => {
    gh.updateFile.mockRejectedValueOnce(new Error('GitHub PUT (update) x: 409 - conflict'));
    expect((await save(empty)).status).toBe(409);
  });

  it.each([
    ['javascript: 링크', withMember({ highlights: [{ title: 't', url: 'javascript:alert(1)' }] })],
    ['http 링크', withMember({ social: { website: 'http://a.com' } })],
    ['다른 도메인 linkedin', withMember({ social: { linkedin: 'https://evil.com/linkedin.com/in/x' } })],
    ['linkedin 닮은 도메인', withMember({ social: { linkedin: 'https://notlinkedin.com/in/x' } })],
    ['잘못된 X 핸들', withMember({ social: { twitter: 'https://x.com/a/b' } })],
    ['잘못된 github 핸들', withMember({ social: { github: 'https://github.com/a_b' } })],
    ['avatar ..', withMember({ avatarUrl: '/assets/../etc/passwd' })],
    ['avatar 외부', withMember({ avatarUrl: 'https://evil.com/a.png' })],
    ['긴 bio', withMember({ bio: 'a'.repeat(1001) })],
    ['여러 줄 이름', withMember({ name: 'a\nb' })],
    ['빈 이름', withMember({ name: '  ' })],
    ['긴 role', withMember({ role: 'a'.repeat(201) })],
    ['highlights 21개', withMember({ highlights: Array.from({ length: 21 }, () => ({ title: 't' })) })],
    ['알 수 없는 필드', withMember({ evil: 1 })],
    ['이상한 키', { members: { '../x': { hidden: true } }, added: [] }],
    ['added 키 중복', { members: {}, added: [added({}).added[0], added({}).added[0]] }],
    ['added 잘못된 memberType', added({ memberType: 'admin' })],
  ])('zod 거부: %s', async (_l, ov) => {
    expect((await save(ov)).status).toBe(400);
    expect(gh.updateFile).not.toHaveBeenCalled();
  });

  it('__proto__ 키는 저장 내용에 남지 않는다', async () => {
    await save(JSON.parse('{"members":{"__proto__":{"hidden":true}},"added":[]}'));
    expect(gh.updateFile.mock.calls[0]?.[1] ?? '').not.toContain('__proto__');
  });

  it('sha 형식 오류와 너무 큰 파일은 거부', async () => {
    expect((await save(empty, { sha: 'zz' })).status).toBe(400);
    const big = { members: {}, added: Array.from({ length: 200 }, (_, i) => ({ key: `k${i}`, memberType: 'contributor', name: 'N', role: '', bio: 'a'.repeat(1000), social: {}, highlights: Array.from({ length: 20 }, () => ({ title: 't'.repeat(100) })) })) };
    expect((await save(big)).status).toBe(400);
  });
});

describe('admin team avatar API', () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(20)]);
  const img = (buf: Buffer, type = 'image/png') => ({ type, data: buf.toString('base64') });

  it('정상 업로드는 custom 경로에 바이너리로 커밋', async () => {
    const r = await call(avatarHandler, 'POST', { slug: 'Jay Kim!', image: img(png) });
    expect(r.status).toBe(200);
    const [path, content] = gh.createFile.mock.calls[0];
    expect(path).toMatch(/^public\/assets\/team\/custom\/jay-kim-[0-9a-f]{8}\.png$/);
    expect(Buffer.isBuffer(content)).toBe(true);
    expect(r.json.avatarUrl).toBe(path.replace(/^public/, ''));
  });

  it('slug 가 이상하면 member 로, 경로 문자는 못 들어간다', async () => {
    await call(avatarHandler, 'POST', { slug: '../../x/한글', image: img(png) });
    expect(gh.createFile.mock.calls[0][0]).toMatch(/^public\/assets\/team\/custom\/x-[0-9a-f]{8}\.png$/);
  });

  it('매직 바이트 불일치·형식 오류·큰 파일은 거부', async () => {
    expect((await call(avatarHandler, 'POST', { image: img(Buffer.from('not an image at all')) })).status).toBe(400);
    expect((await call(avatarHandler, 'POST', { image: img(png, 'image/jpeg') })).status).toBe(400);
    expect((await call(avatarHandler, 'POST', { image: img(png, 'image/gif') })).status).toBe(400);
    expect((await call(avatarHandler, 'POST', { image: img(Buffer.concat([png, Buffer.alloc(2 * 1024 * 1024)])) })).status).toBe(400);
    expect((await call(avatarHandler, 'POST', {})).status).toBe(400);
    expect(gh.createFile).not.toHaveBeenCalled();
  });
});
