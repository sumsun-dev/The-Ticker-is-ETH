/** 관리자 성과 대시보드 집계: 누적 기록(StatsHistory)을 일·주·월 단위로 묶는다 */
import type { AeoPage, AeoWeek, LiPostRecord, Ranked, SiteWeek, StatsHistory, TgPostRecord } from '../types/adminStats';

export type Mode = 'day' | 'week' | 'month';
export interface Period { key: string; label: string; start: string; end: string }

const DAY = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** UTC 시각 문자열의 KST 날짜 */
export const kstDate = (s: string) => iso(Date.parse(s) + 9 * 3600e3);
const inP = (d: string, p: Period) => d >= p.start && d <= p.end;

/**
 * 텔레그램 조회는 올린 뒤 며칠 동안 쌓인다. 이 기간이 지난 글만 평균·비교에 쓴다.
 * 수집이 월요일 09:00이라 7일로 잡으면 "지난주" 글이 거의 다 빠진다. 조회 대부분이 붙는 3일로 둔다
 */
export const MATURE_DAYS = 3;
/** 평균을 낼 최소 글 수. 이보다 적으면 한두 글에 좌우되니 null */
export const MIN_MATURE_POSTS = 3;
export const isMature = (date: string, now: string) => Date.parse(now) - Date.parse(date) >= MATURE_DAYS * DAY;

/** 단위를 바꿀 때: 고른 기간의 시작일을 포함하는 새 단위의 기간 키, 없으면 최신(빈 값) */
export const keepPeriod = (list: Period[], start: string): string => list.find((p) => p.start <= start && start <= p.end)?.key ?? '';

/** 데이터가 있는 가장 이른 날부터. 일은 마지막 수집 전날 또는 마지막 일별 기록까지, 주는 지난주까지, 월은 진행 중인 이번 달까지. 최신이 앞 */
export function periods(h: StatsHistory, mode: Mode, today: string, limit = mode === 'day' ? 90 : mode === 'week' ? 26 : 24): Period[] {
  const firsts = [h.siteDaily[0]?.date, h.tgDaily?.[0]?.date, h.tgPosts[0] && kstDate(h.tgPosts[0].date), h.liPosts[0]?.date, h.weeks[0]?.week].filter(Boolean) as string[];
  if (!firsts.length) return [];
  const first = firsts.sort()[0];
  const out: Period[] = [];
  if (mode === 'day') {
    // 주간 수집 전날, 또는 그 뒤에 따로 쌓인 일별 기록(서버 cron 구독자, --site-only) 중 늦은 날부터
    const lastDay = [iso(Date.parse(kstDate(h.updatedAt)) - DAY), h.siteDaily.at(-1)?.date ?? '', h.tgDaily?.at(-1)?.date ?? ''].sort().at(-1) as string;
    for (let t = Date.parse(lastDay); out.length < limit && iso(t) >= first; t -= DAY) {
      const d = iso(t);
      out.push({ key: d, label: `${d.slice(5).replace('-', '.')} (${'일월화수목금토'[new Date(t).getUTCDay()]})`, start: d, end: d });
    }
  } else if (mode === 'week') {
    const t = Date.parse(today);
    let mon = t - ((new Date(t).getUTCDay() + 6) % 7) * DAY - 7 * DAY; // 지난주 월요일
    while (out.length < limit && iso(mon + 6 * DAY) >= first) {
      const start = iso(mon);
      const end = iso(mon + 6 * DAY);
      out.push({ key: start, label: `${start.slice(5).replace('-', '.')} 주`, start, end });
      mon -= 7 * DAY;
    }
  } else {
    let [y, m] = today.split('-').map(Number);
    m += 1;
    for (let i = 0; i < limit; i++) {
      m -= 1;
      if (m === 0) [y, m] = [y - 1, 12];
      const start = `${y}-${String(m).padStart(2, '0')}-01`;
      const end = iso(Date.UTC(y, m, 1) - DAY);
      if (end < first) break;
      const ongoing = end >= today;
      out.push({ key: start.slice(0, 7), label: `${y}.${String(m).padStart(2, '0')}${ongoing ? ' (진행 중)' : ''}`, start, end });
    }
  }
  return out;
}

/** 여러 주의 순위표를 합친다 */
function mergeRanked(lists: Ranked[], top = 10): Ranked {
  const m = new Map<string, number>();
  for (const list of lists) for (const [k, v] of list) m.set(k, (m.get(k) ?? 0) + v);
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, top);
}

/** 여러 주의 AEO 기록을 합친다. 기록이 있는 주가 없으면 undefined */
export function mergeAeo(list: AeoWeek[]): AeoWeek | undefined {
  if (!list.length) return undefined;
  const pages = new Map<string, AeoPage>();
  for (const [p, ai, human] of list.flatMap((a) => a.pages)) {
    const prev = pages.get(p);
    pages.set(p, [p, ai + (prev?.[1] ?? 0), human + (prev?.[2] ?? 0)]);
  }
  return {
    referrals: mergeRanked(list.map((a) => a.referrals)),
    kinds: mergeRanked(list.map((a) => a.kinds)),
    pages: [...pages.values()].sort((a, b) => b[1] - a[1]).slice(0, 10),
    errors: mergeRanked(list.map((a) => a.errors), 5),
  };
}

export interface Summary {
  /** 주는 주간 고유 방문자, 월은 일별 방문자 합 (로그가 있는 날만). 주인데 로그가 7일을 다 덮지 못하면 null (부분 주와 비교하면 증감이 왜곡된다) */
  visitors: number | null;
  pageLoads: number | null;
  siteDays: number;
  /** visitors 중 자동 방문(클라우드 데이터센터·검색엔진 렌더링), 출처별. 분류 기록(2026-11-10 수집)이 없는 기간은 null */
  automated: Ranked | null;
  site?: Pick<SiteWeek, 'sources' | 'sections' | 'topPages' | 'refHosts'> & { bots: SiteWeek['bots']; aeo?: AeoWeek; newVisitors?: number; mobilePct?: number; daily?: Ranked };
  titles: Record<string, string>;
  tgPosts: number;
  tgViews: number;
  /** 조회가 다 쌓인(MATURE_DAYS 지난) 글의 글당 평균 조회. 그런 글이 MIN_MATURE_POSTS개보다 적으면 null */
  tgAvgViews: number | null;
  /** 아직 조회가 쌓이는 중이라 평균에서 뺀 글 수 */
  tgFresh: number;
  subscribers: number | null;
  liPosts: number;
  /** 링크드인 기록이 시작되기 전이거나 기간 일부만 덮으면 null */
  liImpressions: number | null;
  liReactions: number;
  liComments: number;
  /** (반응+댓글) ÷ 노출, % (소수 첫째 자리). 노출이 없거나 링크드인 기록이 기간을 다 덮지 못하면 null */
  liEngagement: number | null;
  followers: number | null;
  topTg: TgPostRecord[];
  topLi: LiPostRecord[];
}

/** 합칠 목록이 없으면 null (분류 기록이 없는 기간) */
const mergeOrNull = (xs: Ranked[]): Ranked | null => (xs.length ? mergeRanked(xs) : null);

/** 자동 방문 합계 */
export const automatedTotal = (r: Ranked | null | undefined): number | null => (r ? r.reduce((a, [, v]) => a + v, 0) : null);

export function summarize(h: StatsHistory, p: Period): Summary {
  const days = h.siteDaily.filter((d) => inP(d.date, p));
  const weeks = h.weeks.filter((w) => inP(w.week, p));
  const oneDay = p.start === p.end;
  // 주간 순위표는 하루로 쪼갤 수 없다. 일은 그날 상세(siteDaily.site)가 있을 때만 쓴다
  const siteWeeks = oneDay ? [] : weeks.flatMap((w) => (w.site ? [w.site] : []));
  const daySite = oneDay ? days[0]?.site : undefined;
  const exactWeek = weeks.length === 1 && weeks[0].week === p.start && p.end === iso(Date.parse(p.start) + 6 * DAY) ? weeks[0].site : undefined;
  const tg = h.tgPosts.filter((x) => inP(kstDate(x.date), p));
  const li = h.liPosts.filter((x) => inP(x.date, p));
  const weekMode = p.end === iso(Date.parse(p.start) + 6 * DAY);
  const liStart = h.liPosts[0]?.date;
  // 주는 기간 전체를 덮어야, 월은 기록이 시작된 달부터 보여 준다 (부분 주끼리 비교하면 증감이 왜곡된다)
  const liCovered = !!liStart && (weekMode ? liStart <= p.start : liStart <= p.end);
  const last = <T,>(xs: Array<T | undefined>) => xs.filter((x): x is T => x !== undefined).at(-1) ?? null;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const mature = tg.filter((x) => isMature(x.date, h.updatedAt));
  const liImp = sum(li.map((x) => x.impressions));
  return {
    visitors: exactWeek ? exactWeek.visitors : days.length && !(weekMode && days.length < 7) ? sum(days.map((d) => d.visitors)) : null,
    pageLoads: exactWeek ? exactWeek.pageLoads : days.length && !(weekMode && days.length < 7) ? sum(days.map((d) => d.pageLoads)) : null,
    siteDays: days.length,
    automated: exactWeek ? (exactWeek.automated ?? null) : mergeOrNull(days.flatMap((d) => (d.site?.automated ? [d.site.automated] : []))),
    site: daySite
      ? { sources: daySite.sources, sections: daySite.sections, topPages: daySite.topPages, refHosts: daySite.refHosts, bots: daySite.bots, aeo: daySite.aeo, newVisitors: daySite.newVisitors, mobilePct: daySite.mobilePct }
      : siteWeeks.length
      ? {
          sources: mergeRanked(siteWeeks.map((s) => s.sources)),
          sections: mergeRanked(siteWeeks.map((s) => s.sections)),
          topPages: mergeRanked(siteWeeks.map((s) => s.topPages)),
          refHosts: mergeRanked(siteWeeks.map((s) => s.refHosts), 5),
          bots: { search: sum(siteWeeks.map((s) => s.bots.search)), ai: mergeRanked(siteWeeks.map((s) => s.bots.ai)) },
          aeo: mergeAeo(siteWeeks.flatMap((s) => (s.aeo ? [s.aeo] : []))),
          ...(exactWeek ? { newVisitors: exactWeek.newVisitors, mobilePct: exactWeek.mobilePct, daily: exactWeek.daily } : {}),
        }
      : undefined,
    // 일은 그날이 든 주의 페이지 제목을 빌린다
    titles: Object.assign({}, ...(oneDay ? h.weeks.filter((w) => w.week <= p.start && p.start <= iso(Date.parse(w.week) + 6 * DAY)) : weeks).map((w) => w.site?.titles ?? {})),
    tgPosts: tg.length,
    tgViews: sum(tg.map((x) => x.views)),
    tgAvgViews: mature.length >= MIN_MATURE_POSTS ? Math.round(sum(mature.map((x) => x.views)) / mature.length) : null,
    tgFresh: tg.length - mature.length,
    // 일은 서버가 매일 남긴 구독자만 쓴다. 주·월은 월요일 수집값
    subscribers: oneDay ? (h.tgDaily?.find((d) => d.date === p.start)?.subscribers ?? null) : last(weeks.map((w) => w.tg?.subscribers)),
    liPosts: li.length,
    liImpressions: liCovered ? sum(li.map((x) => x.impressions)) : null,
    liReactions: sum(li.map((x) => x.reactions)),
    liComments: sum(li.map((x) => x.comments)),
    liEngagement: liCovered && liImp ? Math.round((sum(li.map((x) => x.reactions + x.comments)) / liImp) * 1000) / 10 : null,
    followers: last(weeks.map((w) => w.li?.followers)),
    topTg: [...tg].sort((a, b) => b.views - a.views).slice(0, 5),
    topLi: [...li].sort((a, b) => b.impressions - a.impressions).slice(0, 5),
  };
}
