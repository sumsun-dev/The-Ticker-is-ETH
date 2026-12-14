import { describe, expect, it } from 'vitest';
import { callIssues, handleIssue, urlKey, vetSources, type MechEntry, type MechItem } from '../lib/digest-mech';

const it0 = (o: Partial<MechItem> = {}): MechItem => ({ title: 't', summary: 's', why: 'w', url: 'https://x.com/a/status/1', ...o });
const calls = [
  { series: 'acdc', number: 193, date: '2026-12-10' },
  { series: 'acdc', number: 192, date: '2026-11-26' },
  { series: 'acde', number: 250, date: '2026-12-03' },
  { series: 'acde', number: 249, date: '2026-11-19' },
];
const TODAY = '2026-12-13';

describe('vetSources (a. 출처 실재)', () => {
  const known = new Set(['https://x.com/a/status/1', 'https://x.com/b/status/2'].map(urlKey));
  it('브리핑에 없는 URL 은 sources 에서 빠진다', () => {
    const r = vetSources(it0({ sources: ['https://x.com/a/status/1', 'https://x.com/zz/status/99'] }), known);
    expect(r.item?.sources).toEqual(['https://x.com/a/status/1']);
    expect(r.removed).toEqual(['https://x.com/zz/status/99']);
  });
  it('계정이 달라도 같은 status id 면 같은 글로 본다', () => {
    expect(vetSources(it0({ sources: ['https://twitter.com/other/status/2'] }), known).item?.sources).toHaveLength(1);
  });
  it('남는 게 없으면 항목을 뺀다', () => {
    expect(vetSources(it0({ sources: ['https://x.com/zz/status/99'] }), known).item).toBeNull();
  });
  it('url 이 빠지면 남은 첫 근거가 url, url 이 실재하면 맨 앞에 둔다', () => {
    const a = vetSources(it0({ url: 'https://x.com/zz/status/99', sources: ['https://x.com/zz/status/99', 'https://x.com/b/status/2'] }), known).item;
    expect(a?.url).toBe('https://x.com/b/status/2');
    const b = vetSources(it0({ sources: ['https://x.com/b/status/2', 'https://x.com/a/status/1'] }), known).item;
    expect(b?.sources).toEqual(['https://x.com/a/status/1', 'https://x.com/b/status/2']);
  });
  it('6개까지만 남기고, sources 없는 옛 항목은 그대로 둔다', () => {
    const many = Array.from({ length: 9 }, (_, i) => `https://x.com/a/status/${i + 100}`);
    const k = new Set([...many, 'https://x.com/a/status/1'].map(urlKey));
    expect(vetSources(it0({ sources: ['https://x.com/a/status/1', ...many] }), k).item?.sources).toHaveLength(6);
    const old = it0();
    expect(vetSources(old, new Set()).item).toBe(old);
  });
});

describe('handleIssue (b. 핸들 귀속)', () => {
  const entries: MechEntry[] = [
    { url: 'https://x.com/alice/status/1', author: 'alice', summary: '@bob 에게 답글', replyTo: 'bob' },
    { url: 'https://x.com/carol/status/2', author: 'carol', summary: 'hello', quotedAuthor: 'dave' },
  ];
  const byKey = new Map(entries.map((e) => [urlKey(e.url), e]));
  const authors = new Set(['alice', 'bob', 'carol', 'dave', 'erinwilliams']);
  const src = (...u: string[]) => it0({ sources: u });
  it('작성자·답글 상대·인용 작성자는 통과', () => {
    expect(handleIssue({ ...src('https://x.com/alice/status/1'), summary: '@alice 가 @bob 에게 답했다' }, byKey, authors)).toBeUndefined();
    expect(handleIssue({ ...src('https://x.com/carol/status/2'), summary: 'carol 이 @dave 의 글을 인용' }, byKey, authors)).toBeUndefined();
  });
  it('답글 상대가 아닌 다른 알려진 계정에게 한 말로 쓰면 걸린다', () => {
    const msg = handleIssue({ ...src('https://x.com/alice/status/1'), summary: 'alice 가 @carol 에게 반박했다' }, byKey, authors);
    expect(msg).toContain('@carol');
  });
  it('@ 없는 긴 계정 이름도 잡는다', () => {
    expect(handleIssue({ ...src('https://x.com/alice/status/1'), summary: 'erinwilliams 의 주장에 반박' }, byKey, authors)).toContain('@erinwilliams');
  });
  it('알려지지 않은 핸들, sources 없음, 원문을 못 찾는 source 는 건너뛴다', () => {
    expect(handleIssue({ ...src('https://x.com/alice/status/1'), summary: '@nobody 언급' }, byKey, authors)).toBeUndefined();
    expect(handleIssue({ ...it0(), summary: '@carol 에게 반박' }, byKey, authors)).toBeUndefined();
    expect(handleIssue({ ...src('https://x.com/alice/status/1', 'https://forum.example/t/1'), summary: '@carol 에게 반박' }, byKey, authors)).toBeUndefined();
  });
});

describe('callIssues (c. 콜 이름·날짜)', () => {
  it('"12월 11일 ACDE 콜에서" 는 걸린다 (2026-12-13 호의 실제 오류)', () => {
    const r = callIssues('12월 11일 ACDE 콜에서 논의했다.', calls, TODAY);
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('ACDE');
  });
  it('"12월 10일 ACDC 콜" 은 통과', () => {
    expect(callIssues('12월 10일 ACDC 콜에서 결정했다.', calls, TODAY)).toEqual([]);
  });
  it('ACDC(12월 10일) 처럼 뒤에 날짜가 와도 확인한다', () => {
    expect(callIssues('ACDC 콜(12월 10일)에서', calls, TODAY)).toEqual([]);
    expect(callIssues('ACDC 콜(12월 11일)에서', calls, TODAY)).toHaveLength(1);
  });
  it('존재하지 않는 회차는 걸린다', () => {
    const gap = [...calls.filter((c) => c.number !== 192), { series: 'acdc', number: 191, date: '2026-11-12' }];
    expect(callIssues('ACDC #192 에서 논의', gap, TODAY)[0]).toContain('ACDC #192');
  });
  it('목록 범위 밖(미래 회차)은 판단하지 않는다', () => {
    expect(callIssues('다음 주 ACDE #251 은 12월 17일', calls, TODAY)).toEqual([]);
  });
  it('회차와 같은 문장의 날짜가 다르면 걸리고, 같으면 통과', () => {
    expect(callIssues('ACDC #193 (12월 11일) 에서 결정', calls, TODAY)[0]).toContain('2026-12-10');
    expect(callIssues('ACDC #193 (12월 10일) 에서 결정', calls, TODAY)).toEqual([]);
    expect(callIssues('ACDE #250, 2026-12-03 에서', calls, TODAY)).toEqual([]);
  });
  it('최근 하루 안의 날짜(목록 갱신 전)와 미래 날짜는 건너뛴다', () => {
    expect(callIssues('12월 13일 ACDE 콜', calls, TODAY)).toEqual([]);
    expect(callIssues('12월 17일 ACDE 콜', calls, TODAY)).toEqual([]);
  });
  it('series·number 가 없는 목록이면 아무것도 하지 않는다', () => {
    expect(callIssues('12월 11일 ACDE 콜', [{ date: '2026-12-10' }], TODAY)).toEqual([]);
  });
});
