import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import ErrorBoundary from '../components/common/ErrorBoundary';
import usePageMeta from '../hooks/usePageMeta';
import type { StatsHistory } from '../types/adminStats';
import { automatedTotal, keepPeriod, periods, summarize, kstDate, type Mode, type Period, type Summary } from '../utils/adminStats';
import { bestSlot, memberBreakdown, timeHeat, typeBreakdown } from '../utils/adminInsights';
import { authorIndex, thumbIndex, type AuthorIndex, type ThumbIndex } from '../utils/adminMedia';
import { loadResearchIndex } from '../data/researchData';
import { btnCls, btnOnCls, ChannelKpis, LoadError, NoData, PageHeader, StatsSkeleton } from '../components/admin/ui';
import { AuthError, HttpError, loginCheck } from '../components/admin/adminApi';
import AdminShell, { AdminLogin } from '../components/admin/AdminShell';
import { LinkedInPane, MembersPane, SitePane, TelegramPane, type SeriesRow } from '../components/admin/sections';

const todayKst = () => kstDate(new Date().toISOString());

type Load = { state: 'idle' } | { state: 'loading' } | { state: 'error'; message: string } | { state: 'empty' } | { state: 'ok'; data: StatsHistory };

async function fetchStats(password: string): Promise<StatsHistory> {
    const res = await fetch('/api/admin/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
    });
    if (res.status === 401) {
        sessionStorage.removeItem('publishKey');
        throw new AuthError();
    }
    if (res.status === 404) throw new HttpError('아직 쌓인 데이터가 없습니다', 404);
    if (!res.ok) throw new HttpError(`서버 응답 ${res.status}`, res.status);
    return (await res.json()) as StatsHistory;
}

/* ── 페이지 ────────────────────────────────────────────────────── */

const btn = btnCls();
const btnOn = btnOnCls;
const btnOff = '';

const ModeTabs: React.FC<{ mode: Mode; onChange: (m: Mode) => void }> = ({ mode, onChange }) => (
    <div className="flex gap-1.5" role="tablist" aria-label="집계 단위">
        {(['day', 'week', 'month'] as const).map((m) => (
            <button key={m} role="tab" aria-selected={mode === m} onClick={() => onChange(m)} className={`${btn} ${mode === m ? btnOn : btnOff}`}>
                {{ day: '일별', week: '주별', month: '월별' }[m]}
            </button>
        ))}
    </div>
);

const periodText = (p: Period, mode: Mode) => (mode === 'day' ? p.label : mode === 'week' ? `${p.start.slice(5).replace('-', '.')} – ${p.end.slice(5).replace('-', '.')}` : p.label);

const TABS = [
    { key: 'telegram', label: '텔레그램' },
    { key: 'site', label: '홈페이지' },
    { key: 'linkedin', label: '링크드인' },
] as const;
type Tab = (typeof TABS)[number]['key'];

const PaneFallback = (
    <p role="alert" className="rounded-xl border border-theme-border p-6 text-sm text-theme-text-muted">
        이 영역을 표시하지 못했습니다
    </p>
);

const Dashboard: React.FC<{ data: StatsHistory; updated: string }> = ({ data, updated }) => {
    const [mode, setMode] = useState<Mode>('week');
    const [tab, setTab] = useState<Tab>('telegram');
    const list = useMemo(() => periods(data, mode, todayKst()), [data, mode]);
    const [selected, setSelected] = useState<string>('');
    const [idx, setIdx] = useState<ThumbIndex>(() => new Map());
    const [authors, setAuthors] = useState<AuthorIndex>(() => new Map());
    useEffect(() => {
        let alive = true;
        loadResearchIndex()
            .then((items) => {
                if (!alive) return;
                setIdx(thumbIndex(items));
                setAuthors(authorIndex(items));
            })
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, []);
    const sums = useMemo(() => new Map(list.map((p) => [p.key, summarize(data, p)])), [data, list]);
    const types = useMemo(() => typeBreakdown(data.tgPosts, data.updatedAt), [data]);
    const heat = useMemo(() => timeHeat(data.tgPosts, data.updatedAt), [data]);
    const slot = useMemo(() => bestSlot(heat), [heat]);

    const sel = list.find((p) => p.key === selected) ?? list[0];
    if (!sel) return <NoData title="표시할 기간이 없습니다" />;
    const i = list.indexOf(sel);
    const cur = sums.get(sel.key) as Summary;
    const prevPeriod = list[i + 1];
    const prev = prevPeriod ? (sums.get(prevPeriod.key) as Summary) : null;
    const trend = (f: (s: Summary) => number | null) =>
        list
            .slice(i, i + 12)
            .reverse()
            .map((p) => f(sums.get(p.key) as Summary));
    const shortLabel = (p: Period) => (mode !== 'month' ? p.start.slice(5).replace('-', '.') : `${p.start.slice(2, 4)}.${p.start.slice(5, 7)}`);
    // 차트·표용: 보이는 모든 기간, 오래된 것부터
    const series: SeriesRow[] = [...list].reverse().map((p) => ({ key: p.key, label: shortLabel(p), partial: p.end >= todayKst(), sum: sums.get(p.key) as Summary }));
    const membersOf = (p: Period) =>
        memberBreakdown(
            data.tgPosts.filter((x) => {
                const d = kstDate(x.date);
                return d >= p.start && d <= p.end;
            }),
            (id) => authors.get(id),
            data.updatedAt,
        );
    const members = membersOf(sel);
    const memberSeries = list
        .slice(0, 12)
        .reverse()
        .map((p) => ({ key: p.key, label: shortLabel(p), members: membersOf(p) }));
    const ongoing = sel.end >= todayKst();
    const visitorSub = (s: Summary) => {
        const auto = automatedTotal(s.automated);
        return s.visitors !== null && auto !== null ? `사람(추정) ${(s.visitors - auto).toLocaleString('en-US')} · 자동 ${auto.toLocaleString('en-US')}` : undefined;
    };
    const visitorNote = (s: Summary, m: string) => {
        const auto = automatedTotal(s.automated);
        const split = s.visitors !== null && auto !== null ? `사람(추정) ${(s.visitors - auto).toLocaleString('en-US')} · 자동 방문 ${auto.toLocaleString('en-US')}` : null;
        const days = m === 'month' && s.visitors !== null ? `일별 방문자 합, ${s.siteDays}일치` : null;
        return [split, days].filter(Boolean).join(' · ') || undefined;
    };
    const aiCount = (s: Summary) => (s.site ? s.site.bots.ai.reduce((a, [, v]) => a + v, 0) : null);
    const searchPct = (s: Summary) => {
        const total = s.site?.sources.reduce((a, [, v]) => a + v, 0);
        return s.site && total ? Math.round(((s.site.sources.find(([k]) => k === '검색')?.[1] ?? 0) / total) * 1000) / 10 : null;
    };
    const liPerPost = (s: Summary) => (s.liImpressions !== null && s.liPosts ? Math.round(s.liImpressions / s.liPosts) : null);
    const go = (step: number) => {
        const next = list[i + step];
        if (next) setSelected(next.key);
    };

    return (
        <>
            <PageHeader
                title="성과"
                description={`마지막 수집 ${updated}`}
                descriptionClassName="md:hidden"
                actions={
                    <>
                    <ModeTabs
                        mode={mode}
                        onChange={(m) => {
                            setSelected(keepPeriod(periods(data, m, todayKst()), sel.start));
                            setMode(m);
                        }}
                    />
                    {/* 이동 버튼과 기간 선택은 한 묶음으로 줄을 바꾼다 */}
                    <div className="flex items-center gap-1.5">
                        <button onClick={() => go(1)} disabled={!prevPeriod} aria-label="이전 기간" className={`${btn} px-2 disabled:opacity-40`}>
                            <ChevronLeft size={15} />
                        </button>
                        <select value={sel.key} onChange={(e) => setSelected(e.target.value)} aria-label="기간 선택" className={`${btn} ${btnOn} tabular-nums focus:outline-none`}>
                            {list.map((p) => (
                                <option key={p.key} value={p.key}>
                                    {periodText(p, mode)}
                                </option>
                            ))}
                        </select>
                        <button onClick={() => go(-1)} disabled={i === 0} aria-label="다음 기간" className={`${btn} px-2 disabled:opacity-40`}>
                            <ChevronRight size={15} />
                        </button>
                    </div>
                    </>
                }
            />

            <nav className="-mt-2 mb-4 flex gap-2 md:hidden" aria-label="이 페이지 구역">
                {[
                    ['stats-kpi', '채널별 성과'],
                    ['stats-members', '기여자'],
                    ['stats-channel', '채널 상세'],
                ].map(([id, label]) => (
                    <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ block: 'start' })} className={btn}>
                        {label}
                    </button>
                ))}
            </nav>

            <div id="stats-kpi" className="grid scroll-mt-16 gap-4 xl:grid-cols-3">
                <ChannelKpis
                    ongoing={ongoing}
                    channel="telegram"
                    metrics={[
                        { label: '구독자', value: cur.subscribers, prev: prev?.subscribers ?? null, unit: '명', trend: trend((s) => s.subscribers), emptyReason: mode === 'day' ? '그날 기록 없음' : '기록 전' },
                        { label: '평균 조회수', value: cur.tgAvgViews, prev: prev?.tgAvgViews ?? null, unit: '회', trend: trend((s) => s.tgAvgViews), emptyReason: '조회 쌓인 글 부족', note: `글당 평균${cur.tgFresh ? `, 최근 ${cur.tgFresh}개 글은 조회가 쌓이는 중이라 제외` : ''}` },
                        { cumulative: true, label: '올린 글', value: cur.tgPosts, prev: prev?.tgPosts ?? null, unit: '개', trend: trend((s) => s.tgPosts) },
                    ]}
                />
                <ChannelKpis
                    ongoing={ongoing}
                    channel="site"
                    metrics={[
                        { cumulative: true, label: '방문자', value: cur.visitors, prev: prev?.visitors ?? null, unit: '명', trend: trend((s) => s.visitors), emptyReason: '기간 전체 로그 없음', note: visitorNote(cur, mode), sub: visitorSub(cur) },
                        { cumulative: true, label: 'AI 크롤러', value: aiCount(cur), prev: prev ? aiCount(prev) : null, unit: '회', trend: trend(aiCount), emptyReason: '상세 기록 없음', note: 'AI 답변 엔진이 사이트를 읽어 간 요청 수' },
                        { label: '검색 유입', value: searchPct(cur), prev: prev ? searchPct(prev) : null, unit: '%', deltaSuffix: '%p', trend: trend(searchPct), emptyReason: '상세 기록 없음', note: '첫 진입 중 검색엔진에서 온 비중' },
                    ]}
                />
                <ChannelKpis
                    ongoing={ongoing}
                    channel="linkedin"
                    metrics={[
                        { label: '팔로워', value: cur.followers, prev: prev?.followers ?? null, unit: '명', trend: trend((s) => s.followers), emptyReason: mode === 'day' ? '월요일에만 기록' : '기록 전' },
                        { cumulative: true, label: '노출', value: cur.liImpressions, prev: prev?.liImpressions ?? null, unit: '회', trend: trend((s) => s.liImpressions), emptyReason: '기록 시작 전' },
                        { label: '글당 노출', value: liPerPost(cur), prev: prev ? liPerPost(prev) : null, unit: '회', trend: trend(liPerPost), emptyReason: '기록 시작 전' },
                    ]}
                />
            </div>

            <section id="stats-members" className="mt-10 scroll-mt-16" aria-label="기여자">
                <h2 className="mb-4 text-base font-bold text-theme-text">기여자</h2>
                <ErrorBoundary fallback={PaneFallback} resetKey={sel.key}>
                    <MembersPane data={data} cur={cur} members={members} memberSeries={memberSeries} period={sel} />
                </ErrorBoundary>
            </section>

            <h2 id="stats-channel" className="mt-14 scroll-mt-16 text-base font-bold text-theme-text">채널 상세</h2>
            <div className="mb-6 mt-2 flex gap-6 border-b border-theme-border" role="tablist" aria-label="채널">
                {TABS.map((t) => (
                    <button
                        key={t.key}
                        role="tab"
                        aria-selected={tab === t.key}
                        onClick={() => setTab(t.key)}
                        className={`-mb-px min-h-[44px] whitespace-nowrap border-b-2 py-2.5 text-sm md:min-h-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-700 ${tab === t.key ? 'border-theme-text font-semibold text-theme-text' : 'border-transparent text-theme-text-muted hover:text-theme-text'}`}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            <div role="tabpanel" aria-label={TABS.find((t) => t.key === tab)?.label}>
              <ErrorBoundary fallback={PaneFallback} resetKey={`${tab}${sel.key}`}>
                {tab === 'telegram' && <TelegramPane data={data} cur={cur} prev={prev} period={sel} series={series} idx={idx} types={types} heat={heat} slot={slot} />}
                {tab === 'site' && <SitePane data={data} cur={cur} prev={prev} period={sel} series={series} idx={idx} />}
                {tab === 'linkedin' && <LinkedInPane data={data} cur={cur} prev={prev} period={sel} series={series} idx={idx} />}
              </ErrorBoundary>
            </div>
        </>
    );
};

const AdminStats: React.FC = () => {
    usePageMeta({ title: 'Stats', description: 'ECK 성과 대시보드', noindex: true });
    // /admin에서 로그인한 세션이면 비밀번호를 다시 묻지 않고 바로 연다
    const [load, setLoad] = useState<Load>(() => (sessionStorage.getItem('publishKey') ? { state: 'loading' } : { state: 'idle' }));

    const [expired, setExpired] = useState('');
    // 401 이면 로그인 폼(만료 안내와 함께), 그 밖의 실패는 사유와 다시 불러오기
    const fail = (e: unknown) => {
        if (e instanceof AuthError) {
            setExpired(e.message);
            setLoad({ state: 'idle' });
        } else if (e instanceof HttpError && e.status === 404) setLoad({ state: 'empty' });
        else setLoad({ state: 'error', message: e instanceof Error ? e.message : '알 수 없는 오류' });
    };

    const open = (pw: string) =>
        fetchStats(pw).then((data) => {
            sessionStorage.setItem('publishKey', pw);
            setLoad({ state: 'ok', data });
        });

    useEffect(() => {
        const saved = sessionStorage.getItem('publishKey');
        if (saved)
            open(saved).catch(fail);
    }, []);

    const updated =
        load.state === 'ok' && load.data.updatedAt
            ? new Date(load.data.updatedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
            : null;

    return (
        <AdminShell
            active="stats"
            width="wide"
            footnote={
                updated && (
                    <>
                        마지막 수집 {updated}
                        <br />
                        매주 월요일 09:00 갱신
                    </>
                )
            }
        >
            {load.state === 'ok' ? (
                <Dashboard data={load.data} updated={updated ?? '-'} />
            ) : load.state === 'loading' ? (
                <StatsSkeleton />
            ) : load.state === 'empty' ? (
                <NoData />
            ) : load.state === 'error' ? (
                <LoadError
                    message={load.message}
                    onRetry={() => {
                        setLoad({ state: 'loading' });
                        open(sessionStorage.getItem('publishKey') ?? '').catch(fail);
                    }}
                />
            ) : (
                <AdminLogin title="성과 대시보드" notice={expired} check={loginCheck(open)} />
            )}
        </AdminShell>
    );
};

export default AdminStats;
