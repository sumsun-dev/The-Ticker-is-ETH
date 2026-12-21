import { describe, it, expect, vi, afterEach } from 'vitest';
import { adminFetch, AuthError, HttpError } from '../adminApi';

describe('adminFetch', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('401 이면 저장된 비밀번호를 지우고 AuthError 를 던진다', async () => {
        sessionStorage.setItem('publishKey', 'pw');
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
        await expect(adminFetch('publishKey', 'pw', '/api/x')).rejects.toBeInstanceOf(AuthError);
        expect(sessionStorage.getItem('publishKey')).toBeNull();
    });

    it('500 은 HttpError 이고 비밀번호는 지우지 않는다', async () => {
        sessionStorage.setItem('publishKey', 'pw');
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
        await expect(adminFetch('publishKey', 'pw', '/api/x')).rejects.toMatchObject({ status: 500, message: '요청 실패 (500)' });
        await expect(adminFetch('publishKey', 'pw', '/api/x')).rejects.toBeInstanceOf(HttpError);
        expect(sessionStorage.getItem('publishKey')).toBe('pw');
    });

    it('body 가 있으면 인증 헤더와 함께 POST 한다', async () => {
        const f = vi.fn().mockResolvedValue({ ok: true, status: 200 });
        vi.stubGlobal('fetch', f);
        await adminFetch('k', 'pw', '/api/x', { a: 1 });
        expect(f).toHaveBeenCalledWith('/api/x', expect.objectContaining({ method: 'POST', headers: expect.objectContaining({ Authorization: 'Bearer pw' }) }));
    });
});
