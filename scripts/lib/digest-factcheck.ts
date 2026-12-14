/**
 * 다이제스트 사실 검사. 생성 모델과 별개로 각 항목 문장을 인용 원문(인박스 summary)과 대조해
 * 주어 오귀속·입장 뒤집힘·수치 오류를 잡고 고친다 (2026-11-16 호: wolovim 트윗을 barnabemonnot 발언으로 서술).
 * 모델 호출은 ask 로 주입받는다. 검사가 실패해도 원본을 그대로 돌려줘 출고를 막지 않는다.
 */
import { z } from 'zod';
import { callIssues, handleIssue, urlKey, vetSources, type MechEntry } from './digest-mech';

export interface CheckItem {
  title: string;
  summary: string;
  why: string;
  url: string;
  /** 인용·근거로 쓴 원문 URL (첫째는 url). 없으면 url 하나만 쓴 옛 항목 */
  sources?: string[];
  source: string;
  date: string;
}
export interface CheckDigest {
  intro: string;
  sections: { heading: string; items: CheckItem[] }[];
}
export interface InboxEntry {
  url: string;
  author: string;
  summary: string;
  conversationId?: string;
  /** 저장소 레코드에서만: 답글 상대·인용된 글의 작성자 */
  replyTo?: string;
  quotedAuthor?: string;
}
export interface CallRef {
  date: string;
  title: string;
  series?: string;
  number?: number;
}
export interface CheckOptions {
  /** 이번 호 브리핑 입력 URL. 없으면 inbox 전체 */
  known?: string[];
  /** 콜 날짜 검사 기준일(YYYY-MM-DD). 기본 오늘 */
  today?: string;
}
export type Ask = (prompt: string) => string;

const CHUNK = 15; // 원문이 항목당 최대 MAX_SOURCE 자라 묶음 프롬프트 크기를 맞춘다
export const MAX_SOURCE = 6000;
const BASE_MAX = 3000; // 링크 트윗+같은 대화에 쓰는 몫. 나머지는 항목에 이름이 나온 계정 글·콜 목록 몫
const EXTRA_MAX = 5000; // 링크 원문 + 계정 글의 합계 상한 (콜 목록은 그 뒤에 붙는다)
const PER_AUTHOR = 3;
const CALL_LIST = 12;
const CTX_SEP = '\n---\n'; // 대화 맥락이 붙은 원문(논쟁·스레드)은 다른 참여자가 주어일 수 있어 lead 검사를 하지 않는다
export const NO_SOURCE = '원문 없음';

const JudgeSchema = z.array(z.object({ n: z.number(), ok: z.boolean(), problem: z.string().optional() }));
const FixSchema = z.array(z.object({ n: z.number(), title: z.string(), summary: z.string(), why: z.string() }));
const IntroSchema = z.object({ intro: z.string() });

const handleOf = (url: string): string | undefined =>
  /^https?:\/\/(?:www\.)?(?:x|twitter)\.com\/([^/?#]+)\/status\//i.exec(url)?.[1]?.toLowerCase();

const statusId = (url: string): string | undefined => /\/status\/(\d+)/.exec(url)?.[1];

// 정확한 url → 쿼리 뺀 url → 같은 status id (계정이 잘못 박힌 옛 url 도 같은 트윗으로 찾는다)
export const lookup = <T>(map: Map<string, T>, url: string): T | undefined => {
  const hit = map.get(url) ?? map.get(url.split('?')[0]);
  if (hit !== undefined) return hit;
  const id = statusId(url);
  if (!id) return undefined;
  for (const [k, v] of map) if (statusId(k) === id) return v;
  return undefined;
};

const positions = (t: string, ch: string): number[] => [...t].flatMap((c, i) => (c === ch ? [i] : []));

/** 응답 속 JSON 을 찾는다. 앞뒤에 "[1] …" 같은 글이 붙어도 파싱되는 첫 구간을 쓴다 (2026-11-28: position 4 오류로 그날 검사 전체가 빠짐) */
export function parseJson<T = unknown>(text: string, open: '[' | '{', schema?: z.ZodType<T>): T {
  const close = open === '[' ? ']' : '}';
  const starts = positions(text, open);
  const ends = positions(text, close).reverse().slice(0, 8); // ponytail: 뒤쪽 닫는 괄호 8개만 시도, 긴 꼬리글이면 늘린다
  for (const s of starts)
    for (const e of ends) {
      if (e <= s) continue;
      try {
        const v: unknown = JSON.parse(text.slice(s, e + 1));
        if (!schema) return v as T;
        const r = schema.safeParse(v); // "[1]" 같은 글 속 괄호도 올바른 JSON 이라 스키마로 거른다
        if (r.success) return r.data;
      } catch {
        // 다음 후보
      }
    }
  throw new Error(`응답에 맞는 JSON ${open === '[' ? '배열' : '객체'} 없음: ${text.slice(0, 80)}`);
}

/** 모델에 묻고 schema 로 검증. 형식이 깨지면 한 번 더 묻는다 */
export function askJson<T>(ask: Ask, prompt: string, open: '[' | '{', schema: z.ZodType<T>): T {
  try {
    return parseJson(ask(prompt), open, schema);
  } catch {
    return parseJson(ask(prompt), open, schema);
  }
}

/** 코드 대조: 링크 계정 ≠ 인박스 author, 또는 요약 맨 앞 계정이 링크 계정과 다른 알려진 계정 */
export function mechanicalIssues(
  digest: CheckDigest,
  inboxByUrl: Map<string, { author: string }>,
  sources: Map<string, string> = new Map(),
): Map<CheckItem, string> {
  return new Map([...mech(digest, inboxByUrl, sources)].map(([i, m]) => [i, m.problem]));
}

/** lead: 앞머리 계정 불일치로 걸렸을 때 그 잘못된 핸들 */
function mech(
  digest: CheckDigest,
  inboxByUrl: Map<string, { author: string }>,
  sources: Map<string, string>,
): Map<CheckItem, { problem: string; lead?: string }> {
  const known = new Set([...inboxByUrl.values()].map((i) => i.author.replace(/^@/, '').toLowerCase()));
  const out = new Map<CheckItem, { problem: string; lead?: string }>();
  for (const item of digest.sections.flatMap((s) => s.items)) {
    const urlHandle = handleOf(item.url);
    if (!urlHandle) continue;
    // 글쓴이 대조는 url 이 정확히 같은 인박스 항목만 근거로 쓴다 (같은 status id 의 옛 사본은 author 가 틀릴 수 있다)
    const author = (inboxByUrl.get(item.url) ?? inboxByUrl.get(item.url.split('?')[0]))?.author.replace(/^@/, '').toLowerCase();
    if (author && author !== urlHandle) {
      out.set(item, { problem: `링크 글쓴이는 @${urlHandle}인데 인박스 author 는 @${author}` });
      continue;
    }
    for (const text of [item.summary, item.title]) {
      const lead = /^\s*@?([A-Za-z0-9_]{1,15})\b/.exec(text)?.[1]?.toLowerCase();
      // 원문(대화 맥락 포함)에 그 핸들이 나오면 정상(논쟁 항목 등). 원문이 없으면 검사하지 않는다
      const source = lookup(sources, item.url)?.toLowerCase();
      if (lead && lead !== urlHandle && known.has(lead) && source && !source.includes(CTX_SEP) && !source.includes(lead)) {
        out.set(item, { problem: `링크 글쓴이는 @${urlHandle}인데 문장이 @${lead} 의 발언처럼 시작함`, lead });
        break;
      }
    }
  }
  return out;
}

const src = (sources: Map<string, string>, url: string): string =>
  (lookup(sources, url) || NO_SOURCE).slice(0, MAX_SOURCE);

const render = (items: CheckItem[], sources: Map<string, string>): string =>
  items
    .map((i, k) => `[${k + 1}] 제목: ${i.title}\n요약: ${i.summary}\n의미: ${i.why}\nURL: ${i.url}\n원문: ${src(sources, i.url)}`)
    .join('\n\n');

/** 모델 판정. 원문 없는 항목은 보류(ok). 반환: 문제 있는 항목 → 문제 설명 */
export function judgeItems(items: CheckItem[], sources: Map<string, string>, ask: Ask): Map<CheckItem, string> {
  const out = new Map<CheckItem, string>();
  const checkable = items.filter((i) => src(sources, i.url) !== NO_SOURCE);
  for (let c = 0; c < checkable.length; c += CHUNK) {
    const chunk = checkable.slice(c, c + CHUNK);
    const prompt = `당신은 사실 검사관입니다. 아래 다이제스트 항목(제목·요약·의미)이 각 항목의 "원문"과 맞는지 대조하세요.
확인할 것: (1) 주어: 누가 말하거나 행동했는가(사람뿐 아니라 경찰·법원·재단 같은 기관도) (2) 입장: 찬성·반대·주장 방향이 원문과 같은가(무엇이 "깨진 것"을 비판했는지 "도입"을 비판했는지 등) (3) 수치·이름·EIP 번호·장소(GitHub PR인지 포럼 글인지)가 원문과 맞는가 (4) 확정 앞당김·일반화: 제안·질문을 결정·인정으로, 특정 EIP 하나를 포크 전체로, 특정 사람의 일정을 다른 대상의 마감으로 바꿔 쓰지 않았는가.
원문은 링크 트윗, 같은 대화의 다른 글, 항목에 이름이 나온 계정의 다른 글입니다. URL 의 주소(슬러그의 회차·날짜 번호 등)와 "[콜 일정]" 목록도 근거로 쓸 수 있습니다. 원문에 없는 내용이 더 있는 것은 다른 출처에서 왔을 수 있으니 문제가 아닙니다.
단, 원문의 표현을 더 구체화한 것(요일→날짜, '콜'→특정 콜 이름·회차, 인원·번호 추가)은 원문·URL·콜 일정에서 확인되지 않으면 문제입니다.
원문과 **모순**되거나 원문보다 **확정·범위를 넓힌** 것만 ok=false 와 problem(한 줄)으로 쓰세요: 원문 글쓴이가 아닌 사람·기관을 그 말·행동의 주인으로 씀, 입장·방향이 반대, 수치·EIP 번호·장소가 틀림, 위 (4)에 해당. 「의미」의 해석·전망은 문제가 아닙니다.
JSON 배열만 답하세요: [{"n":1,"ok":true},{"n":2,"ok":false,"problem":"..."}]  (모든 번호에 대해)

${render(chunk, sources)}`;
    const verdicts = askJson(ask, prompt, '[', JudgeSchema);
    for (const v of verdicts) {
      const item = chunk[v.n - 1];
      if (item && !v.ok) out.set(item, v.problem || '원문과 어긋남');
    }
  }
  return out;
}

/** 걸린 항목만 원문 기준으로 고친다. 답이 없는 항목은 결과에서 빠진다 (url·source·date 는 유지) */
export function fixItems(
  flagged: { item: CheckItem; problem: string }[],
  sources: Map<string, string>,
  ask: Ask,
): Map<CheckItem, CheckItem> {
  const out = new Map<CheckItem, CheckItem>();
  for (let c = 0; c < flagged.length; c += CHUNK) {
    const chunk = flagged.slice(c, c + CHUNK);
    const body = chunk
      .map(
        ({ item: i, problem }, k) =>
          `[${k + 1}] 제목: ${i.title}\n요약: ${i.summary}\n의미: ${i.why}\nURL: ${i.url}\n문제: ${problem}\n원문: ${src(sources, i.url)}`,
      )
      .join('\n\n');
    const prompt = `아래 다이제스트 항목에 사실 오류가 있습니다. "문제"를 바로잡도록 제목·요약·의미를 원문에 맞게 고치세요.
원문은 URL 계정(@X) 본인이 쓴 글입니다. 원문에 나오지 않는 사람을 주어나 대상으로 쓰지 마세요. 원문에 없는 내용은 쓰지 말고, 주어(누가 말했나)는 URL 계정의 실제 작성자 기준으로 쓰세요. 문체와 길이는 유지하세요.
JSON 배열만 답하세요: [{"n":1,"title":"...","summary":"...","why":"..."}]

${body}`;
    for (const f of askJson(ask, prompt, '[', FixSchema)) {
      const orig = chunk[f.n - 1]?.item;
      if (orig) out.set(orig, { ...orig, title: f.title, summary: f.summary, why: f.why });
    }
  }
  return out;
}

export function factcheckDigest<D extends CheckDigest>(
  digest: D,
  inbox: InboxEntry[],
  ask: Ask,
  calls: CallRef[] = [],
  opts: CheckOptions = {},
): { digest: D; report: string[] } {
  try {
    return run(digest, inbox, ask, calls, opts);
  } catch (error) {
    return { digest, report: [`검사 실패: ${error instanceof Error ? error.message : String(error)}`] };
  }
}

/** 링크 트윗을 맨 앞에, 같은 conversationId 의 다른 항목(author: summary)을 뒤에 붙인다 (합계 MAX_SOURCE 자) */
export function contextOf(main: InboxEntry, inbox: InboxEntry[]): string {
  const rest = main.conversationId
    ? inbox.filter((o) => o !== main && o.summary && o.conversationId === main.conversationId)
    : [];
  return [main.summary, ...rest.map((o) => `@${o.author.replace(/^@/, '')}: ${o.summary}`)].join(CTX_SEP).slice(0, MAX_SOURCE);
}

const callMention = /\bACD[CET]?\b|AllCoreDevs|core\s*dev(?:eloper)?s?|코어\s*개발자|올코어/i;
/** 겹침 비교용: 3자리 이상 숫자(EIP 번호 등)와 4자 이상 영단어, 소문자 */
const tokens = (s: string): string[] => s.toLowerCase().match(/\d{3,}|[a-z]{4,}/g) ?? [];
const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * 항목의 판정용 원문: contextOf(링크 트윗+같은 대화) 뒤에, 항목 텍스트에 핸들이 나오는 계정의 인박스 글(계정당 PER_AUTHOR 건, 인박스 순서=최신 먼저)을
 * `@author: summary` 로 붙이고, ACD 콜을 언급하면 최근 콜 목록을 붙인다. 링크 원문이 없으면 '' (판정 보류).
 * mech() 의 lead 검사는 이 함수가 아니라 contextOf 원문을 쓴다 (그 의미를 바꾸지 않기 위해).
 */
export function itemSource(item: CheckItem, inbox: InboxEntry[], calls: CallRef[] = []): string {
  const find = (url: string) => inbox.find((i) => i.summary && i.url === url) ?? inbox.find((i) => i.summary && urlKey(i.url) === urlKey(url));
  const main = find(item.url) ?? item.sources?.map(find).find(Boolean);
  if (!main) return '';
  const base = contextOf(main, inbox).slice(0, BASE_MAX);
  const text = `${item.title} ${item.summary} ${item.why}`;
  const itemTokens = new Set(tokens(text));
  const authors = new Set(inbox.map((i) => i.author.replace(/^@/, '')).filter(Boolean));
  const seen = new Set([main.author.replace(/^@/, '').toLowerCase()]);
  let out = base;
  const sep = CTX_SEP;
  // sources 에 적힌 다른 원문을 확장 규칙보다 먼저 붙인다
  for (const u of item.sources ?? []) {
    const e = find(u);
    if (!e || e === main) continue;
    const line = `${sep}@${e.author.replace(/^@/, '')}: ${e.summary}`;
    if (out.length + line.length > EXTRA_MAX) break;
    out += line;
  }
  for (const a of authors) {
    const key = a.toLowerCase();
    if (seen.has(key) || !new RegExp(`(?<![A-Za-z0-9_])@?${escape(a)}(?![A-Za-z0-9_])`, 'i').test(text)) continue;
    seen.add(key);
    // 계정 글이 많으면 항목과 겹치는 단어·번호가 많은 글부터 (최신순만 쓰면 poojaranjan19 의 EIP-8081 글처럼 정작 근거가 빠진다)
    const mine = inbox
      .filter((i) => i !== main && i.summary && i.author.replace(/^@/, '').toLowerCase() === key && !(main.conversationId && i.conversationId === main.conversationId))
      .map((i, k) => ({ i, k, score: tokens(i.summary).filter((t) => itemTokens.has(t)).length }))
      .sort((x, y) => y.score - x.score || x.k - y.k)
      .slice(0, PER_AUTHOR)
      .map((x) => x.i);
    for (const i of mine) {
      const line = `${sep}@${a}: ${i.summary}`;
      if (out.length + line.length > EXTRA_MAX) break;
      out += line;
    }
  }
  if (calls.length && callMention.test(text)) {
    const list = [...calls].sort((x, y) => y.date.localeCompare(x.date)).slice(0, CALL_LIST).map((c) => `${c.date} ${c.title}`);
    out += `\n[콜 일정]\n${list.join('\n')}`;
  }
  return out.slice(0, MAX_SOURCE);
}

function run<D extends CheckDigest>(
  digest: D,
  inbox: InboxEntry[],
  ask: Ask,
  calls: CallRef[],
  opts: CheckOptions,
): { digest: D; report: string[] } {
  const byUrl = new Map<string, { author: string }>();
  const sources = new Map<string, string>();
  for (const i of inbox) {
    if (!byUrl.has(i.url)) byUrl.set(i.url, i);
    if (i.summary && !sources.has(i.url)) sources.set(i.url, contextOf(i, inbox));
  }

  // a. 브리핑 입력에 없는 sources URL 은 빼고, 남는 게 없는 항목은 뺀다 (sources 없는 옛 항목은 그대로)
  const known = new Set((opts.known ?? inbox.map((i) => i.url)).map(urlKey));
  const report: string[] = [];
  let dropped = 0;
  const vetted = digest.sections.map((s) => ({
    ...s,
    items: s.items.flatMap((i) => {
      const v = vetSources(i, known);
      if (v.removed.length) report.push(`${v.item ? '출처 뺌' : '뺌'}: ${i.title} — 브리핑에 없는 sources ${v.removed.join(', ')}`);
      if (!v.item) dropped++;
      return v.item ? [v.item] : [];
    }),
  }));
  if (report.length) digest = { ...digest, sections: vetted.filter((s) => s.items.length > 0) }; // 바뀐 게 없으면 원본 그대로

  const all = digest.sections.flatMap((s) => s.items);
  // 판정·수정용 원문은 넓힌 것, mech 는 contextOf 원문(sources) 그대로
  const wide = new Map(sources);
  for (const i of all) {
    const w = itemSource(i, inbox, calls);
    if (w) wide.set(i.url, w);
  }
  // b·c. 핸들 귀속, 콜 이름·날짜 (고침 대상). 원문 레코드는 인박스·저장소 항목을 키로 찾는다
  const byKey = new Map<string, MechEntry>();
  for (const i of inbox) if (!byKey.has(urlKey(i.url))) byKey.set(urlKey(i.url), i);
  const authors = new Set(inbox.map((i) => i.author.replace(/^@/, '').toLowerCase()).filter(Boolean));
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const extra = (i: CheckItem): string | undefined => {
    const found = [handleIssue(i, byKey, authors), ...callIssues(`${i.title}\n${i.summary}\n${i.why}`, calls, today)].filter(Boolean);
    return found.length ? found.join('; ') : undefined;
  };

  const problems = new Map<CheckItem, string>(all.length ? judgeItems(all, wide, ask) : []);
  // 기계 대조에서 걸린 항목은 모델 판정과 무관하게 고친다
  const mechs = mech(digest, byUrl, sources);
  for (const [item, { problem: p }] of mechs) {
    const model = problems.get(item);
    problems.set(item, model ? `${p}; ${model}` : p);
  }
  for (const item of all) {
    const e = extra(item);
    if (!e) continue;
    const prev = problems.get(item);
    problems.set(item, prev ? `${e}; ${prev}` : e);
  }
  if (problems.size === 0 && dropped === 0) return { digest, report };

  const fixed = problems.size ? fixItems([...problems].map(([item, problem]) => ({ item, problem })), wide, ask) : new Map<CheckItem, CheckItem>();
  const stillBad = judgeItems([...fixed.values()], wide, ask);
  const replace = new Map<CheckItem, CheckItem | null>();
  for (const [item, problem] of problems) {
    const f = fixed.get(item);
    const stillMech = f ? mech({ intro: '', sections: [{ heading: '', items: [f] }] }, byUrl, sources).has(f) || !!extra(f) : true;
    // 앞머리 계정 문제였다면 잘못된 핸들이 고친 글에 그대로 남아 있는지(원문에는 없는데) 결정적으로 확인
    const lead = mechs.get(item)?.lead;
    const leadLeft = !!(f && lead && `${f.title} ${f.summary}`.toLowerCase().includes(lead));
    if (f && !stillBad.has(f) && !stillMech && !leadLeft) {
      replace.set(item, f);
      report.push(`고침: ${item.title} — ${problem}`);
    } else {
      replace.set(item, null);
      report.push(`뺌: ${item.title} — ${problem}`);
    }
  }

  const sections = digest.sections
    .map((s) => ({
      ...s,
      items: s.items.flatMap((i) => (replace.has(i) ? (replace.get(i) ? [replace.get(i) as CheckItem] : []) : [i])),
    }))
    .filter((s) => s.items.length > 0);
  let next = { ...digest, sections } as D;

  const list = sections
    .flatMap((s) => s.items)
    .map((i) => `- ${i.title}: ${i.summary}`)
    .join('\n');
  const prompt = `다이제스트 항목 일부가 사실 오류로 고쳐지거나 빠졌습니다. 아래 인트로(에디터 칼럼)를 최종 항목 목록과 대조해,
항목과 어긋나는 문장(사람·입장·사실)이 있으면 그 부분만 고친 인트로를, 없으면 원래 인트로를 그대로 돌려주세요. 문체와 분량은 유지하세요.
JSON 객체만 답하세요: {"intro":"..."}

[인트로]
${digest.intro}

[최종 항목]
${list}`;
  const { intro } = askJson(ask, prompt, '{', IntroSchema);
  if (intro.trim() && intro !== digest.intro) {
    next = { ...next, intro };
    report.push('고침: 인트로 — 최종 항목과 어긋난 문장 정리');
  }
  return { digest: next, report };
}
