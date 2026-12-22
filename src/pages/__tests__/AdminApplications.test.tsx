import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import AdminApplications from '../AdminApplications';
import { renderWithProviders } from '../../test/helpers/render';

const item = { id: 'a1', status: 'new', createdAt: '2026-12-20T03:00:00Z', name: '김하늘', bio: '소개', role: '리서처', sns: {}, interests: 'L2', tracks: ['research'], conflicts: { types: ['none'], detail: '' }, hasImage: false };

describe('AdminApplications 수락 확인', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('수락은 한 번 더 확인한 뒤에만 API 로 보내고, 끝나면 안내를 읽어 준다', async () => {
        const fetchMock = vi.fn().mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => (url.includes('status') ? { success: true, notified: true } : { items: [item] }) }));
        vi.stubGlobal('fetch', fetchMock);
        renderWithProviders(<AdminApplications />);
        fireEvent.click(await screen.findByRole('button', { name: /김하늘/ }));
        fireEvent.click(screen.getByRole('button', { name: '수락' }));
        expect(screen.getByText(/정말 수락할까요\? 지원자에게 텔레그램 알림이 갑니다/)).toBeInTheDocument();
        expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/status'))).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: '확인' }));
        await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/status'))).toBe(true));
        expect(await screen.findByRole('status')).toHaveTextContent('수락 처리했습니다.');
    });

    it('취소하면 API 를 부르지 않는다', async () => {
        const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ items: [item] }) });
        vi.stubGlobal('fetch', fetchMock);
        renderWithProviders(<AdminApplications />);
        fireEvent.click(await screen.findByRole('button', { name: /김하늘/ }));
        fireEvent.click(screen.getByRole('button', { name: '거절' }));
        fireEvent.click(screen.getByRole('button', { name: '취소' }));
        expect(screen.queryByText(/정말 거절할까요/)).not.toBeInTheDocument();
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});

describe('AdminApplications 만료', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('401 이면 만료 안내와 함께 로그인 화면으로 간다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
        renderWithProviders(<AdminApplications />);
        expect(await screen.findByText(/로그인이 만료됐습니다/)).toBeInTheDocument();
        expect(screen.getByLabelText('관리자 비밀번호')).toBeInTheDocument();
        expect(sessionStorage.getItem('applicationsKey')).toBeNull();
    });

    it('500 이면 로그인 화면이 아니라 다시 불러오기를 보인다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, json: async () => ({}) }));
        renderWithProviders(<AdminApplications />);
        expect(await screen.findByRole('button', { name: '다시 불러오기' })).toBeInTheDocument();
        expect(screen.queryByLabelText('관리자 비밀번호')).not.toBeInTheDocument();
    });

    it('상태 칩과 검색으로 거르고, 결과가 없으면 안내한다', async () => {
        const items = [item, { ...item, id: 'a2', name: '박바다', email: 'sea@x.io', status: 'accepted' }];
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ items }) }));
        renderWithProviders(<AdminApplications />);
        expect(await screen.findByRole('button', { name: /김하늘/ })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '전체 2' })).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(screen.getByRole('button', { name: '수락 1' }));
        expect(screen.getByRole('button', { name: '수락 1' })).toHaveAttribute('aria-pressed', 'true');
        expect(screen.queryByRole('button', { name: /김하늘/ })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '전체 2' }));
        fireEvent.change(screen.getByLabelText('이름·이메일 검색'), { target: { value: 'SEA@' } });
        expect(screen.getByRole('button', { name: /박바다/ })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: /김하늘/ })).not.toBeInTheDocument();
        fireEvent.change(screen.getByLabelText('이름·이메일 검색'), { target: { value: 'zzz' } });
        expect(screen.getByText('조건에 맞는 지원서가 없습니다.')).toBeInTheDocument();
    });

    it('상세는 빈 값 행을 숨기고 접수 시각을 분 단위까지만 보인다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ items: [item] }) }));
        renderWithProviders(<AdminApplications />);
        fireEvent.click(await screen.findByRole('button', { name: /김하늘/ }));
        expect(screen.queryByText('이해관계 설명')).not.toBeInTheDocument();
        expect(screen.queryByText('-')).not.toBeInTheDocument();
        expect(screen.getByText('관심 분야')).toBeInTheDocument();
        expect(screen.getByText(/2026\. 12\. 20\. 오후 12:00$/)).toBeInTheDocument();
    });
});

describe('AdminApplications 확인 바 접근성', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('열리면 확인 버튼에 포커스, Esc 로 닫으면 행 머리 버튼으로 돌아간다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ items: [item] }) }));
        renderWithProviders(<AdminApplications />);
        const head = await screen.findByRole('button', { name: /김하늘/ });
        fireEvent.click(head);
        fireEvent.click(screen.getByRole('button', { name: '거절' }));
        const dlg = screen.getByRole('alertdialog', { name: /거절 확인/ });
        expect(screen.getByRole('button', { name: '확인' })).toHaveFocus();
        fireEvent.keyDown(dlg, { key: 'Escape' });
        expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
        expect(head).toHaveFocus();
    });

    it('삭제도 같은 확인 바를 거치고 window.confirm 은 쓰지 않는다', async () => {
        const confirmSpy = vi.fn();
        vi.stubGlobal('confirm', confirmSpy);
        const fetchMock = vi.fn().mockImplementation(async (url: string) => ({ ok: true, status: 200, json: async () => (String(url).includes('delete') ? { success: true } : { items: [item] }) }));
        vi.stubGlobal('fetch', fetchMock);
        renderWithProviders(<AdminApplications />);
        fireEvent.click(await screen.findByRole('button', { name: /김하늘/ }));
        fireEvent.click(screen.getByRole('button', { name: '삭제' }));
        expect(screen.getByText(/완전히 삭제할까요/)).toBeInTheDocument();
        expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/delete'))).toBe(false);
        fireEvent.click(screen.getByRole('button', { name: '확인' }));
        await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/delete'))).toBe(true));
        expect(confirmSpy).not.toHaveBeenCalled();
    });
});

describe('AdminApplications 연락처', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());
    const rich = { ...item, email: 'a@b.io', sns: { telegram: 'ha_neul', github: 'https://github.com/x', website: 'javascript:alert(1)' } };

    it('http(s) 만 링크로 만들고 복사 결과를 토스트로 알린다', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ items: [rich] }) }));
        renderWithProviders(<AdminApplications />);
        fireEvent.click(await screen.findByRole('button', { name: /김하늘/ }));
        expect(screen.getByRole('link', { name: '@ha_neul' })).toHaveAttribute('href', 'https://t.me/ha_neul');
        expect(screen.getByRole('link', { name: 'https://github.com/x' })).toHaveAttribute('rel', 'noreferrer');
        expect(screen.queryByRole('link', { name: /javascript:/ })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'a@b.io 복사' }));
        await waitFor(() => expect(writeText).toHaveBeenCalledWith('a@b.io'));
        expect(await screen.findByRole('status')).toHaveTextContent('복사했습니다.');
    });

    it('복사가 막히면 오류 토스트', async () => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('no')) }, configurable: true });
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({ items: [rich] }) }));
        renderWithProviders(<AdminApplications />);
        fireEvent.click(await screen.findByRole('button', { name: /김하늘/ }));
        fireEvent.click(screen.getByRole('button', { name: 'a@b.io 복사' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('복사하지 못했습니다');
    });
});

describe('AdminApplications 오류 안내', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('오류 안내는 닫기 버튼으로 닫고, 다음 요청이 성공하면 사라진다', async () => {
        let fail = true;
        vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => {
            if (String(url).includes('status')) return fail ? { ok: false, status: 500, json: async () => ({}) } : { ok: true, status: 200, json: async () => ({ notified: true }) };
            return { ok: true, status: 200, json: async () => ({ items: [item] }) };
        }));
        renderWithProviders(<AdminApplications />);
        fireEvent.click(await screen.findByRole('button', { name: /김하늘/ }));
        fireEvent.click(screen.getByRole('button', { name: '검토 중' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('요청 실패 (500)');
        fireEvent.click(screen.getByRole('button', { name: '오류 안내 닫기' }));
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '검토 중' }));
        await screen.findByRole('alert');
        fail = false;
        fireEvent.click(screen.getByRole('button', { name: '검토 중' }));
        await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    });
});

describe('AdminApplications 사진', () => {
    beforeEach(() => sessionStorage.setItem('applicationsKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('불러오기 실패는 안내와 다시 시도 버튼, 성공하면 사진이 보인다', async () => {
        let imgOk = false;
        vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => undefined }));
        vi.stubGlobal('fetch', vi.fn().mockImplementation(async (url: string) => {
            if (String(url).includes('/image')) return imgOk ? { ok: true, status: 200, blob: async () => new Blob(['x']) } : { ok: false, status: 500, json: async () => ({}) };
            return { ok: true, status: 200, json: async () => ({ items: [{ ...item, hasImage: true }] }) };
        }));
        renderWithProviders(<AdminApplications />);
        fireEvent.click(await screen.findByRole('button', { name: /김하늘/ }));
        expect(await screen.findByText('사진을 불러오지 못했습니다')).toBeInTheDocument();
        imgOk = true;
        fireEvent.click(screen.getByRole('button', { name: '다시 시도' }));
        expect(await screen.findByRole('img', { name: '김하늘 사진' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: '김하늘 사진 크게 보기' })).toBeInTheDocument();
    });
});
