import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import AdminWrite from '../AdminWrite';
import { renderWithProviders } from '../../test/helpers/render';

// 에디터는 브라우저 전용이라 textarea로 대신한다
vi.mock('../../components/editor/BlockNoteEditor', () => ({
    default: ({ onChange }: { onChange: (md: string) => void }) => <textarea aria-label="본문 입력" onChange={(e) => onChange(e.target.value)} />,
}));

describe('AdminWrite', () => {
    beforeEach(() => {
        sessionStorage.clear();
        localStorage.removeItem('adminWriteDraft');
    });
    afterEach(() => vi.unstubAllGlobals());

    it('비밀번호를 확인한 뒤 작성 화면을 연다', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true }) });
        vi.stubGlobal('fetch', fetchMock);
        renderWithProviders(<AdminWrite />);
        fireEvent.change(screen.getByLabelText('관리자 비밀번호'), { target: { value: 'pw' } });
        fireEvent.click(screen.getByRole('button', { name: '들어가기' }));
        expect(await screen.findByRole('button', { name: '발행' })).toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledWith('/api/auth/verify', expect.objectContaining({ method: 'POST' }));
        expect(sessionStorage.getItem('publishKey')).toBe('pw');
    });

    it('빈 칸이 있으면 발행하지 않고, 다 채우면 발행 API로 보낸다', async () => {
        sessionStorage.setItem('publishKey', 'pw');
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ id: 'research-1' }) });
        vi.stubGlobal('fetch', fetchMock);
        renderWithProviders(<AdminWrite />);
        fireEvent.click(screen.getByRole('button', { name: '발행' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('제목, 요약, 본문');
        expect(fetchMock).not.toHaveBeenCalled();

        fireEvent.change(screen.getByLabelText('제목'), { target: { value: '새 글' } });
        fireEvent.change(screen.getByLabelText(/요약/), { target: { value: '한 줄 요약' } });
        fireEvent.change(screen.getByLabelText('본문 입력'), { target: { value: '# 본문' } });
        fireEvent.click(screen.getByRole('button', { name: '발행' }));
        expect(screen.getByText(/GitHub에 바로 올라가고 사이트에는 10분 안에 반영됩니다/)).toBeInTheDocument();
        expect(fetchMock).not.toHaveBeenCalled();
        fireEvent.click(screen.getByText('올리기'));
        expect(await screen.findByText('발행했습니다')).toBeInTheDocument();
        const [url, init] = fetchMock.mock.calls[0];
        expect(url).toBe('/api/research/publish');
        expect(JSON.parse(init.body)).toMatchObject({ password: 'pw', title: '새 글', summary: '한 줄 요약', content: '# 본문', category: 'Research', thumbnailUrl: '/assets/thumbs/eck-navy.png' });
        await waitFor(() => expect(screen.getByRole('link', { name: '글 주소 열기' })).toHaveAttribute('href', '/contents/research-1'));
    });

    it('빈 칸은 칸 옆 오류와 aria-invalid 로 알리고, 쓰는 중에는 이탈 경고를 건다', async () => {
        sessionStorage.setItem('publishKey', 'pw');
        vi.stubGlobal('fetch', vi.fn());
        const add = vi.spyOn(window, 'addEventListener');
        renderWithProviders(<AdminWrite />);
        expect(screen.getByLabelText('제목')).not.toHaveAttribute('aria-invalid', 'true');
        fireEvent.click(screen.getByRole('button', { name: '발행' }));
        const title = await screen.findByLabelText('제목');
        expect(title).toHaveAttribute('aria-invalid', 'true');
        expect(title).toHaveAttribute('aria-describedby', 'w-title-err');
        expect(screen.getByText('제목을 입력해 주세요.')).toHaveAttribute('id', 'w-title-err');
        expect(add.mock.calls.some(([e]) => e === 'beforeunload')).toBe(false);
        fireEvent.change(title, { target: { value: '쓰는 중' } });
        await waitFor(() => expect(add.mock.calls.some(([e]) => e === 'beforeunload')).toBe(true));
        add.mockRestore();
    });

    it('쓴 내용을 1초 뒤 초안으로 저장하고, 다시 열면 복원하며, 지우면 비운다', async () => {
        sessionStorage.setItem('publishKey', 'pw');
        vi.stubGlobal('fetch', vi.fn());
        const first = renderWithProviders(<AdminWrite />);
        fireEvent.change(screen.getByLabelText('제목'), { target: { value: '초안 제목' } });
        await waitFor(() => expect(JSON.parse(localStorage.getItem('adminWriteDraft') ?? '{}')).toMatchObject({ title: '초안 제목' }), { timeout: 2500 });
        first.unmount();
        renderWithProviders(<AdminWrite />);
        expect(screen.getByLabelText('제목')).toHaveValue('초안 제목');
        expect(screen.getByText(/저장된 초안을 불러왔습니다/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '지우기' }));
        expect(screen.getByLabelText('제목')).toHaveValue('');
        expect(localStorage.getItem('adminWriteDraft')).toBeNull();
    });

    it('발행 중 401 이면 편집기를 두고 비밀번호를 다시 받아 같은 내용으로 발행한다', async () => {
        sessionStorage.setItem('publishKey', 'old');
        const fetchMock = vi.fn().mockImplementation(async (url: string, init: { body: string }) => {
            if (url === '/api/auth/verify') return { ok: true, status: 200, json: async () => ({}) };
            const ok = JSON.parse(init.body).password === 'new';
            return { ok, status: ok ? 200 : 401, json: async () => (ok ? { id: 'r-2' } : {}) };
        });
        vi.stubGlobal('fetch', fetchMock);
        renderWithProviders(<AdminWrite />);
        fireEvent.change(screen.getByLabelText('제목'), { target: { value: '긴 글' } });
        fireEvent.change(screen.getByLabelText(/요약/), { target: { value: '요약' } });
        fireEvent.change(screen.getByLabelText('본문 입력'), { target: { value: '본문' } });
        fireEvent.click(screen.getByRole('button', { name: '발행' }));
        fireEvent.click(screen.getByText('올리기'));
        expect(await screen.findByText(/로그인이 만료됐습니다/)).toBeInTheDocument();
        expect(screen.getByLabelText('제목')).toHaveValue('긴 글');
        fireEvent.change(screen.getByLabelText('관리자 비밀번호'), { target: { value: 'new' } });
        fireEvent.click(screen.getByRole('button', { name: /다시 인증하고 발행/ }));
        expect(await screen.findByText('발행했습니다')).toBeInTheDocument();
        expect(localStorage.getItem('adminWriteDraft')).toBeNull();
    });
});
