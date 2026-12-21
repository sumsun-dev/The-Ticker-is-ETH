import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import AdminStats from '../AdminStats';
import { renderWithProviders } from '../../test/helpers/render';
import type { StatsHistory } from '../../types/adminStats';

vi.mock('../../data/researchData', () => ({
    loadResearchIndex: vi.fn().mockResolvedValue([{ id: 'tg-3', thumbnailUrl: 'https://r2.dev/telegram/tg-3.jpg', author: 'sose', authorAvatar: '' }]),
}));

const site = {
    visitors: 240, newVisitors: 226, pageLoads: 325, mobilePct: 10, daily: [], peakHour: 3,
    sections: [['콘텐츠', 153]] as Array<[string, number]>, topPages: [['/events/ek1-genesis', 12]] as Array<[string, number]>,
    sources: [['직접', 303], ['검색', 19]] as Array<[string, number]>, refHosts: [], bots: { search: 724, ai: [['Google AI', 227]] as Array<[string, number]> }, notFound: [],
};

// 오늘(시스템 시각)이 언제든 "지난주"가 데이터 안에 들어오도록 기준 주를 오늘에서 계산한다
const monday = (() => {
    const t = Date.now() + 9 * 3600e3;
    const d = new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5 - 7 * 864e5);
    return d.toISOString().slice(0, 10);
})();
const at = (days: number) => new Date(Date.parse(monday) + days * 864e5 + 3600e3).toISOString();

const data = (): StatsHistory => ({
    updatedAt: new Date(Date.parse(monday) + 30 * 864e5).toISOString(),
    channel: 'thetickeriseth',
    weeks: [{ week: monday, site: { ...site, titles: { '/events/ek1-genesis': 'Ethereum Korea One · Genesis' } }, tg: { subscribers: 1510 } }],
    siteDaily: Array.from({ length: 7 }, (_, i) => ({ date: at(i).slice(0, 10), visitors: 30 + i, pageLoads: 40 })),
    tgPosts: [
        { id: 1, date: at(-6), views: 300, text: 'ACDT #100 · 콜' },
        { id: 3, date: at(1), views: 1600, text: '[이더리움 코리아 기관 컨퍼런스 보고서] 9월 28일' },
        { id: 4, date: at(2), views: 200, text: '폴리마켓, V2 공개' },
        { id: 5, date: at(3), views: 250, text: '디라이브, V3 출시' },
    ],
    liPosts: [{ title: '이더리움 코리아 기관 컨퍼런스 보고서 정리', urn: 'urn:li:activity:1', date: at(2).slice(0, 10), impressions: 230, reactions: 6, comments: 0 }],
});

const mockFetch = (body: StatsHistory) =>
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => body }));

describe('AdminStats', () => {
    beforeEach(() => sessionStorage.setItem('publishKey', 'pw'));
    afterEach(() => {
        sessionStorage.clear();
        vi.unstubAllGlobals();
    });

    it('요약 상자 없이 탭마다 수치 인사이트를 보여 준다', async () => {
        mockFetch(data());
        renderWithProviders(<AdminStats />);
        expect(await screen.findByText('구독자 도달률')).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: '인사이트' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('tab', { name: '홈페이지' }));
        expect(screen.getByText('AI 크롤러', { selector: 'dt' })).toBeInTheDocument();
        expect(screen.getByText('Google AI 최다', { exact: false })).toBeInTheDocument();
    });

    it('KPI와 썸네일 붙은 인기 글을 보여 준다', async () => {
        mockFetch(data());
        renderWithProviders(<AdminStats />);
        const tg = await screen.findByRole('region', { name: '텔레그램 주요 성과' });
        expect(within(tg).getAllByText(/^(구독자|평균 조회수|올린 글)$/).map((e) => e.textContent)).toEqual(['구독자', '평균 조회수', '올린 글']);
        expect(within(screen.getByRole('region', { name: '홈페이지 주요 성과' })).getAllByText(/^(방문자|AI 크롤러|검색 유입)$/).map((e) => e.textContent)).toEqual(['방문자', 'AI 크롤러', '검색 유입']);
        expect(within(screen.getByRole('region', { name: '링크드인 주요 성과' })).getAllByText(/^(팔로워|노출|글당 노출)$/).map((e) => e.textContent)).toEqual(['팔로워', '노출', '글당 노출']);
        expect(screen.getByRole('region', { name: '링크드인 주요 성과' })).toBeInTheDocument();
        const top = await within(screen.getByRole('tabpanel')).findByRole('link', { name: /기관 컨퍼런스 보고서\] 9월 28일/ });
        expect(top).toHaveAttribute('href', 'https://t.me/thetickeriseth/3');
        await waitFor(() => expect(top.querySelector('img')).toHaveAttribute('src', 'https://r2.dev/telegram/tg-3.jpg'));
        fireEvent.click(screen.getByRole('tab', { name: '홈페이지' }));
        expect(screen.getByText('Ethereum Korea One · Genesis').closest('a')?.querySelector('img')).toHaveAttribute('src', '/assets/events/ek1-genesis/main-banner.jpg');
    });

    it('월별로 바꾸면 기간 선택이 월 단위가 된다', async () => {
        mockFetch(data());
        renderWithProviders(<AdminStats />);
        fireEvent.click(await screen.findByRole('tab', { name: '월별' }));
        expect(screen.getByRole('tab', { name: '월별' })).toHaveAttribute('aria-selected', 'true');
        expect((screen.getByRole('combobox', { name: '기간 선택' }) as HTMLSelectElement).value).toMatch(/^\d{4}-\d{2}$/);
    });

    it('성과와 채널 상세 사이에 기여자 기여를 보여 준다', async () => {
        mockFetch(data());
        renderWithProviders(<AdminStats />);
        const section = await screen.findByRole('region', { name: '기여자' });
        expect(screen.queryByRole('tab', { name: '기여자' })).not.toBeInTheDocument();
        const table = await within(section).findByRole('table');
        expect(within(table).getByText('sose')).toBeInTheDocument();
        expect(screen.getByText('가장 많이 쓴 기여자')).toBeInTheDocument();
    });

    it('홈페이지 탭에 AI 노출(AEO): AI 답변 유입, 봇 용도, AI만 읽은 페이지, 오류', async () => {
        const base = data();
        const aeo = {
            referrals: [['ChatGPT', 3]] as Array<[string, number]>,
            kinds: [['실시간 답변', 12], ['학습 수집', 40]] as Array<[string, number]>,
            pages: [['/events/ek1-genesis', 20, 12], ['/calls/acde-244', 9, 0]] as Array<[string, number, number]>,
            errors: [['404 /old', 2]] as Array<[string, number]>,
        };
        mockFetch({ ...base, weeks: [{ ...base.weeks[0], site: { ...base.weeks[0].site!, aeo } }] });
        renderWithProviders(<AdminStats />);
        fireEvent.click(await screen.findByRole('tab', { name: '홈페이지' }));
        const section = screen.getByRole('region', { name: 'AI 노출' });
        expect(within(section).getByText('ChatGPT')).toBeInTheDocument();
        expect(within(section).getByText('실시간 답변')).toBeInTheDocument();
        expect(within(section).getByRole('link', { name: 'Ethereum Korea One · Genesis' })).toHaveAttribute('href', 'https://ethcollective.xyz/events/ek1-genesis');
        expect(within(section).getByText('AI만')).toBeInTheDocument();
        expect(within(section).getByText('404 /old')).toBeInTheDocument();
        const header = screen.getByRole('columnheader', { name: 'AI 학습 수집' });
        expect(header).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'AI 검색 색인' })).toBeInTheDocument();
        expect(screen.getByRole('columnheader', { name: 'AI 실시간 답변' })).toBeInTheDocument();
        const row = header.closest('table')!.querySelector('tbody tr')!;
        expect(within(row as HTMLElement).getByText('40')).toBeInTheDocument();
    });

    it('AEO 기록 전 기간은 안내만 보여 준다', async () => {
        mockFetch(data());
        renderWithProviders(<AdminStats />);
        fireEvent.click(await screen.findByRole('tab', { name: '홈페이지' }));
        expect(within(screen.getByRole('region', { name: 'AI 노출' })).getByText(/2026년 11월 수집부터/)).toBeInTheDocument();
    });
});

describe('AdminStats 불러오기 실패', () => {
    beforeEach(() => sessionStorage.setItem('publishKey', 'pw'));
    afterEach(() => vi.unstubAllGlobals());

    it('500 은 로그인 폼 대신 사유와 다시 불러오기 버튼을 보이고, 누르면 다시 요청한다', async () => {
        const f = vi.fn().mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) }).mockResolvedValue({ ok: true, status: 200, json: async () => data() });
        vi.stubGlobal('fetch', f);
        renderWithProviders(<AdminStats />);
        expect(await screen.findByRole('alert')).toHaveTextContent('불러오지 못했습니다 (서버 응답 500)');
        expect(screen.queryByLabelText('관리자 비밀번호')).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
        await waitFor(() => expect(f).toHaveBeenCalledTimes(2));
        expect(await screen.findByRole('tab', { name: '텔레그램' })).toBeInTheDocument();
    });

    it('401 만 로그인 폼으로 보낸다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) }));
        renderWithProviders(<AdminStats />);
        expect(await screen.findByLabelText('관리자 비밀번호')).toBeInTheDocument();
        expect(screen.getByText(/로그인이 만료됐습니다/)).toBeInTheDocument();
    });

    it('404 는 오류가 아니라 비었다는 안내와 수집 일정을 보인다', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({}) }));
        renderWithProviders(<AdminStats />);
        expect(await screen.findByText('아직 쌓인 통계가 없습니다')).toBeInTheDocument();
        expect(screen.getByText(/매주 월요일 09:00에 수집/)).toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
});
