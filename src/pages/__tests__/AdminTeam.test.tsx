import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, within } from '@testing-library/react';
import AdminTeam from '../AdminTeam';
import { renderWithProviders } from '../../test/helpers/render';

const team = { sha: 's', overrides: { members: {}, added: [] } };

describe('AdminTeam 저장', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('저장 실패는 편집기 안 저장 버튼 위에 alert 로 보인다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(async (_u: string, init?: { method?: string }) => (init?.method === 'POST' ? { ok: false, status: 500, json: async () => ({}) } : { ok: true, status: 200, json: async () => team })));
        renderWithProviders(<AdminTeam />);
        fireEvent.click((await screen.findAllByRole('button', { name: '수정' }))[0]);
        const form = screen.getByLabelText('이름').closest('form') as HTMLElement;
        fireEvent.change(screen.getByLabelText('이름'), { target: { value: '새 이름' } });
        fireEvent.click(within(form).getByRole('button', { name: '저장' }));
        expect(await within(form).findByRole('alert')).toHaveTextContent('요청 실패 (500)');
    });

    it('저장 성공은 토스트로 알린다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => team }));
        renderWithProviders(<AdminTeam />);
        fireEvent.click((await screen.findAllByRole('button', { name: '수정' }))[0]);
        const form = screen.getByLabelText('이름').closest('form') as HTMLElement;
        fireEvent.change(screen.getByLabelText('이름'), { target: { value: '새 이름' } });
        fireEvent.click(within(form).getByRole('button', { name: '저장' }));
        expect(await screen.findByRole('status')).toHaveTextContent('저장했습니다');
    });
});

describe('AdminTeam 사진 업로드', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('이름이 비면 파일 입력이 꺼지고 안내가 보인다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => team }));
        renderWithProviders(<AdminTeam />);
        fireEvent.click(await screen.findByRole('button', { name: '멤버 추가' }));
        const file = screen.getByLabelText(/사진/);
        expect(file).toBeDisabled();
        expect(screen.getByText('이름을 먼저 입력해 주세요')).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('이름'), { target: { value: 'Ha Neul' } });
        expect(file).not.toBeDisabled();
    });

    it('업로드 중 401 이면 로그인 화면으로 간다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockImplementation(async (u: string) => (String(u).includes('avatar') ? { ok: false, status: 401, json: async () => ({}) } : { ok: true, status: 200, json: async () => team })));
        renderWithProviders(<AdminTeam />);
        fireEvent.click(await screen.findByRole('button', { name: '멤버 추가' }));
        fireEvent.change(screen.getByLabelText('이름'), { target: { value: 'Ha Neul' } });
        const f = new File(['x'], 'a.png', { type: 'image/png' });
        fireEvent.change(screen.getByLabelText(/사진/), { target: { files: [f] } });
        expect(await screen.findByText(/로그인이 만료됐습니다/)).toBeInTheDocument();
    });
});
