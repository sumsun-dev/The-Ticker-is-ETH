import { describe, it, expect, vi, afterEach } from 'vitest';
import { slugOf, toEntry, validateItem, planSync, fetchList, type AcceptedItem } from '../sync-accepted-contributors';

const item = (over: Partial<AcceptedItem> = {}): AcceptedItem => ({
    id: '20260101-000000-abcd1234', name: 'Hong Gil-dong', role: '', bio: '소개', social: {}, acceptedAt: '2026-01-05T00:00:00.000Z', image: false, ...over,
});

describe('slugOf', () => {
    it('should make an ascii slug', () => expect(slugOf('Hong Gil-dong!', 'x')).toBe('hong-gil-dong'));
    it('should use the last 8 chars of applicationId for Korean names', () => expect(slugOf('홍길동', '20260101-000000-abcd1234')).toBe('abcd1234'));
});

describe('toEntry', () => {
    it('should default role and build social urls', () => {
        const e = toEntry(item({ social: { x: 'hong', github: 'hong', website: 'https://h.dev', linkedin: 'https://linkedin.com/in/h' } }), new Set(), '/a.png');
        expect(e).toEqual({
            applicationId: '20260101-000000-abcd1234', id: 'c-hong-gil-dong', name: 'Hong Gil-dong', role: 'Contributor', bio: '소개',
            social: { twitter: 'https://x.com/hong', github: 'https://github.com/hong', website: 'https://h.dev', linkedin: 'https://linkedin.com/in/h' },
            avatarUrl: '/a.png', acceptedAt: '2026-01-05T00:00:00.000Z',
        });
    });
    it('should keep a given role, a full github url, and omit avatarUrl when none', () => {
        const e = toEntry(item({ role: '개발자', social: { github: 'https://github.com/h' } }), new Set());
        expect(e.role).toBe('개발자');
        expect(e.social.github).toBe('https://github.com/h');
        expect(e).not.toHaveProperty('avatarUrl');
    });
    it('should avoid id collisions', () => {
        const taken = new Set(['c-hong-gil-dong']);
        expect(toEntry(item(), taken).id).toBe('c-hong-gil-dong-abcd1234');
        expect(taken.size).toBe(2);
    });
});

const raw = (over: Record<string, unknown> = {}) => ({ ...item(), ...over });

describe('validateItem', () => {
    it('should accept a normal item and normalize urls', () => {
        const v = validateItem(raw({ social: { x: 'hong', github: 'github.com/hong-dev', website: 'https://h.dev', linkedin: 'https://kr.linkedin.com/in/h' } }));
        expect(v?.social).toEqual({ x: 'hong', github: 'hong-dev', website: 'https://h.dev/', linkedin: 'https://kr.linkedin.com/in/h' });
    });
    it.each([
        ['path traversal id', { id: '../../etc/passwd' }],
        ['id with slash', { id: '20260101-000000-abcd1234/../x' }],
        ['javascript website', { social: { website: 'javascript:alert(1)' } }],
        ['http website', { social: { website: 'http://h.dev' } }],
        ['other linkedin host', { social: { linkedin: 'https://evil.com/in/h' } }],
        ['lookalike linkedin host', { social: { linkedin: 'https://notlinkedin.com/in/h' } }],
        ['github with path', { social: { github: 'https://github.com/a/b' } }],
        ['github other host', { social: { github: 'https://evil.com/a' } }],
        ['x with bad chars', { social: { x: 'a b' } }],
        ['name not string', { name: 1 }],
        ['name too long', { name: 'a'.repeat(51) }],
        ['bio too long', { bio: 'a'.repeat(1001) }],
        ['role with newline', { role: 'a\nb' }],
        ['bad date', { acceptedAt: 'tomorrow' }],
    ])('should reject %s', (_n, over) => expect(validateItem(raw(over))).toBeNull());
    it('should reject non-objects', () => {
        expect(validateItem(null)).toBeNull();
        expect(validateItem('x')).toBeNull();
    });
});

describe('planSync', () => {
    const entry = (i: AcceptedItem) => toEntry(i, new Set());
    it('should add only new valid items and warn about invalid ones', () => {
        const a = item(), b = item({ id: '20260102-000000-11111111' });
        const p = planSync([raw(), { ...b }, raw({ id: '../x' })], [entry(a)]);
        expect(p.add.map((x) => x.id)).toEqual([b.id]);
        expect(p.remove).toEqual([]);
        expect(p.warnings).toHaveLength(1);
    });
    it('should remove entries missing from the remote list', () => {
        const a = item(), b = item({ id: '20260102-000000-11111111' });
        const p = planSync([raw()], [entry(a), entry(b)]);
        expect(p.remove.map((e) => e.applicationId)).toEqual([b.id]);
    });
    it('should not delete when the remote list is empty or all invalid', () => {
        const ex = [entry(item())];
        for (const list of [[], [{ id: 'bad' }]]) {
            const p = planSync(list, ex);
            expect(p.remove).toEqual([]);
            expect(p.warnings.some((w) => w.includes('not deleting'))).toBe(true);
        }
    });
    it('should keep an existing entry whose remote item is merely invalid', () => {
        const a = item();
        expect(planSync([raw({ bio: 'a'.repeat(2000) }), raw({ id: '20260102-000000-11111111' })], [entry(a)]).remove).toEqual([]);
    });
});

describe('fetchList', () => {
    afterEach(() => vi.unstubAllGlobals());
    const stub = (res: Response) => vi.stubGlobal('fetch', vi.fn().mockResolvedValue(res));
    it('should return items', async () => {
        stub(new Response(JSON.stringify({ items: [1] })));
        expect(await fetchList('http://x')).toEqual([1]);
    });
    it('should reject non-array items', async () => {
        stub(new Response(JSON.stringify({ items: {} })));
        await expect(fetchList('http://x')).rejects.toThrow('items');
    });
    it('should reject a declared huge response', async () => {
        stub(new Response('{"items":[]}', { headers: { 'content-length': String(5 * 1024 * 1024) } }));
        await expect(fetchList('http://x')).rejects.toThrow('too large');
    });
    it('should stop reading an undeclared huge response', async () => {
        stub(new Response(JSON.stringify({ items: ['a'.repeat(1024 * 1024 + 10)] })));
        await expect(fetchList('http://x')).rejects.toThrow('too large');
    });
});
