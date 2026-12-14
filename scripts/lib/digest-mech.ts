/**
 * 다이제스트 기계 검사 (모델 없음). 항목의 sources 가 실재하는지, 문장 속 핸들이 sources 글의 당사자인지,
 * 콜 이름·날짜가 eth-calls.json 과 맞는지. 확실하지 않으면 건너뛴다 (오탐보다 누락이 낫다).
 */
export const MAX_SOURCES = 6;

export interface MechItem {
  title: string;
  summary: string;
  why: string;
  url: string;
  sources?: string[];
}
/** 원문 한 건. 저장소 레코드에서만 replyTo·quotedAuthor 가 채워진다 */
export interface MechEntry {
  url: string;
  author: string;
  summary?: string;
  replyTo?: string;
  quotedAuthor?: string;
}
export interface MechCall {
  date: string;
  series?: string;
  number?: number;
}

const statusId = (url: string): string | undefined => /\/status\/(\d+)/.exec(url)?.[1];

/** 같은 글을 같은 키로: 트윗은 status id(계정이 틀린 옛 url 도 같은 글), 그 밖은 쿼리·해시·끝 슬래시를 뺀 주소 */
export const urlKey = (url: string): string => {
  const id = statusId(url);
  return id ? `s:${id}` : url.split(/[?#]/)[0].replace(/\/+$/, '').toLowerCase();
};

/** a. 브리핑 입력에 없는 URL 을 sources 에서 뺀다. 남는 게 없으면 item 은 null(항목 제외). sources 가 없는 항목은 그대로 */
export function vetSources<I extends MechItem>(item: I, known: Set<string>): { item: I | null; removed: string[] } {
  if (!item.sources?.length) return { item, removed: [] };
  const removed: string[] = [];
  const kept = new Map<string, string>();
  for (const u of item.sources) {
    const k = urlKey(u);
    if (!known.has(k)) removed.push(u);
    else if (!kept.has(k)) kept.set(k, u);
  }
  if (kept.size === 0) return { item: null, removed };
  const own = urlKey(item.url);
  const list = [...kept.entries()];
  // url 이 근거로 실재하면 그대로 맨 앞, 아니면 남은 첫 근거가 url 이 된다
  const ordered = kept.has(own) ? [item.url, ...list.filter(([k]) => k !== own).map(([, u]) => u)] : list.map(([, u]) => u);
  const sources = ordered.slice(0, MAX_SOURCES);
  return { item: { ...item, url: sources[0], sources }, removed };
}

const STOP_BARE = new Set(['ethereum']);
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** b. 문장 속 핸들이 sources 글의 작성자·답글 상대·인용 작성자·본문 멘션이 아니면 문제. 원문을 못 찾는 source 가 있으면 건너뜀 */
export function handleIssue(
  item: MechItem,
  byKey: Map<string, MechEntry>,
  knownAuthors: Set<string>,
): string | undefined {
  if (!item.sources?.length) return undefined;
  const entries = item.sources.map((u) => byKey.get(urlKey(u)));
  if (entries.some((e) => !e)) return undefined;
  const allowed = new Set<string>();
  for (const e of entries as MechEntry[]) {
    for (const h of [e.author, e.replyTo, e.quotedAuthor]) if (h) allowed.add(h.replace(/^@/, '').toLowerCase());
    for (const m of (e.summary ?? '').matchAll(/@([A-Za-z0-9_]{1,15})\b/g)) allowed.add(m[1].toLowerCase());
  }
  const text = `${item.title} ${item.summary} ${item.why}`;
  const bad = new Set<string>();
  for (const m of text.matchAll(/(?<![\w@])@([A-Za-z0-9_]{1,15})\b/g)) {
    const h = m[1].toLowerCase();
    if (knownAuthors.has(h) && !allowed.has(h)) bad.add(h);
  }
  for (const h of knownAuthors) {
    if (h.length < 6 || STOP_BARE.has(h) || allowed.has(h)) continue;
    if (new RegExp(`(?<![A-Za-z0-9_])${esc(h)}(?![A-Za-z0-9_])`, 'i').test(text)) bad.add(h);
  }
  if (bad.size === 0) return undefined;
  const who = [...allowed].slice(0, 6).map((h) => `@${h}`).join(', ');
  return `문장의 ${[...bad].map((h) => `@${h}`).join(', ')} 는 sources 글의 작성자·답글 상대·인용 작성자가 아님 (sources 쪽 계정: ${who})`;
}

const mmdd = (m: string, d: string): string => `${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
const validDate = (m: string, d: string): boolean => +m >= 1 && +m <= 12 && +d >= 1 && +d <= 31;

const dayBefore = (date: string): string => new Date(Date.parse(`${date}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/**
 * c. 콜 회차·날짜. 번호가 붙은 회차(ACDE #251)가 목록 범위 안인데 없거나, 같은 문장 날짜와 어긋나면 문제.
 * 회차 없이 "N월 N일 ACDE 콜" 이면 그 날짜에 그 종류 콜이 있는지 본다 (today 하루 전까지의 날짜만. 목록 갱신이 늦을 수 있어서).
 */
export function callIssues(text: string, calls: MechCall[], today: string): string[] {
  const known = calls.filter((c): c is Required<MechCall> => !!c.series && typeof c.number === 'number');
  if (!known.length) return [];
  const limit = dayBefore(today).slice(5);
  const out: string[] = [];
  for (const s of text.split(/(?<=[.!?。])\s+|\n/)) {
    const dates = [
      ...[...s.matchAll(/(\d{1,2})월\s*(\d{1,2})일/g)].filter((m) => validDate(m[1], m[2])).map((m) => mmdd(m[1], m[2])),
      ...[...s.matchAll(/(?<![\w.-])(?:\d{4}-)?(\d{1,2})-(\d{1,2})(?![\w-])/g)].filter((m) => validDate(m[1], m[2])).map((m) => mmdd(m[1], m[2])),
    ];
    const found: Required<MechCall>[] = [];
    for (const m of s.matchAll(/\bACD([CET])\s*(?:#|No\.?\s*)?(\d{1,3})\b/gi)) {
      const series = `acd${m[1].toLowerCase()}`;
      const n = +m[2];
      const rows = known.filter((c) => c.series === series);
      if (!rows.length) continue;
      const hit = rows.find((c) => c.number === n);
      if (hit) found.push(hit);
      else if (n >= Math.min(...rows.map((c) => c.number)) && n <= Math.max(...rows.map((c) => c.number)))
        out.push(`${series.toUpperCase()} #${n} 회차가 콜 목록(eth-calls.json)에 없음: "${s.slice(0, 80)}"`);
    }
    if (found.length && dates.length && !dates.some((d) => found.some((c) => c.date.slice(5) === d)))
      out.push(`${found.map((c) => `${c.series.toUpperCase()} #${c.number}`).join(', ')} 의 실제 날짜는 ${found.map((c) => c.date).join(', ')} 인데 문장은 ${dates.join(', ')}: "${s.slice(0, 80)}"`);

    const pairs: [string, string][] = [];
    for (const m of s.matchAll(/(\d{1,2})월\s*(\d{1,2})일(?:\s*에)?(?:\s*열린)?\s*(ACD[CET])\b(?!\s*#?\d)/gi)) pairs.push([mmdd(m[1], m[2]), m[3]]);
    for (const m of s.matchAll(/\b(ACD[CET])\b(?!\s*#?\d)\s*(?:콜|call)?\s*\(\s*(\d{1,2})월\s*(\d{1,2})일/gi)) pairs.push([mmdd(m[2], m[3]), m[1]]);
    for (const [d, name] of pairs) {
      const series = name.toLowerCase();
      if (d > limit || !known.some((c) => c.series === series)) continue;
      if (!known.some((c) => c.series === series && c.date.slice(5) === d))
        out.push(`${d} 에 ${name.toUpperCase()} 콜이 없음: "${s.slice(0, 80)}"`);
    }
  }
  return [...new Set(out)];
}
