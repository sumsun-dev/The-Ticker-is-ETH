import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, within, waitFor } from '@testing-library/react';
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

describe('AdminTeam 저장 뒤 재조회 실패', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('저장은 한 번만 보내고 다시 불러오기를 안내한다', async () => {
        let gets = 0;
        const fetchMock = vi.fn().mockImplementation(async (_u: string, init?: { method?: string }) => {
            if (init?.method === 'POST') return { ok: true, status: 200, json: async () => ({}) };
            gets += 1;
            return gets === 1 ? { ok: true, status: 200, json: async () => team } : gets === 2 ? { ok: false, status: 500, json: async () => ({}) } : { ok: true, status: 200, json: async () => team };
        });
        vi.stubGlobal('fetch', fetchMock);
        renderWithProviders(<AdminTeam />);
        fireEvent.click((await screen.findAllByRole('button', { name: '수정' }))[0]);
        const form = screen.getByLabelText('이름').closest('form') as HTMLElement;
        fireEvent.change(screen.getByLabelText('이름'), { target: { value: '새 이름' } });
        fireEvent.click(within(form).getByRole('button', { name: '저장' }));
        expect(await screen.findByText(/저장했습니다\. 목록을 새로 불러오지 못했습니다/)).toBeInTheDocument();
        expect(fetchMock.mock.calls.filter(([, i]) => i?.method === 'POST')).toHaveLength(1);
        fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
        await waitFor(() => expect(screen.queryByText(/목록을 새로 불러오지 못했습니다/)).not.toBeInTheDocument());
    });
});

describe('AdminTeam LinkedIn', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('인코딩된 주소는 읽기 좋게 보이고, 그대로 두면 원문으로 저장한다', async () => {
        const enc = 'https://www.linkedin.com/in/%ED%95%98%EB%8A%98';
        const t = { sha: 's', overrides: { members: {}, added: [{ key: 'ha', memberType: 'contributor', name: '하늘', role: '', bio: '', social: { linkedin: enc }, highlights: [] }] } };
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => t });
        vi.stubGlobal('fetch', fetchMock);
        renderWithProviders(<AdminTeam />);
        fireEvent.click(await screen.findByRole('button', { name: /^컨트리뷰터/ }));
        fireEvent.change(screen.getByLabelText('검색'), { target: { value: '하늘' } });
        fireEvent.click(screen.getByRole('button', { name: '수정' }));
        expect(screen.getByLabelText(/LinkedIn/)).toHaveValue('https://www.linkedin.com/in/하늘');
        expect(screen.getByRole('link', { name: '열기' })).toHaveAttribute('href', enc);
        const form = screen.getByLabelText('이름').closest('form') as HTMLElement;
        fireEvent.click(within(form).getByRole('button', { name: '저장' }));
        await waitFor(() => expect(fetchMock.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(true));
        const post = fetchMock.mock.calls.find(([, i]) => i?.method === 'POST') as [string, { body: string }];
        expect(JSON.parse(post[1].body).overrides.added[0].social.linkedin).toBe(enc);
    });
});
