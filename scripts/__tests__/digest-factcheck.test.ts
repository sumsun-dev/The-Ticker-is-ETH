import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { askJson, factcheckDigest, itemSource, mechanicalIssues, parseJson, type CheckDigest } from '../lib/digest-factcheck';

const URL = 'https://x.com/wolovim/status/2121272123637330397';
const inbox = [
  { url: URL, author: 'wolovim', summary: 'We should fund client diversity.' },
  { url: 'https://x.com/barnabemonnot/status/1', author: 'barnabemonnot', summary: 'Other tweet' },
  { url: 'https://example.com/a', author: 'blog', summary: '' },
];
const byUrl = new Map(inbox.map((i) => [i.url, i]));
const item = (o: Partial<CheckDigest['sections'][0]['items'][0]> = {}) => ({
  title: '클라이언트 다양성',
  summary: 'wolovim, 클라이언트 다양성 지원을 주장',
  why: '의미',
  url: URL,
  source: 'X',
  date: '2026-11-16',
  ...o,
});
const dig = (items = [item()], extra: CheckDigest['sections'] = []): CheckDigest => ({
  intro: '인트로',
  sections: [{ heading: 'A', items }, ...extra],
});

describe('mechanicalIssues', () => {
  it('11-16 사례: wolovim 트윗이 barnabemonnot 발언으로 시작하면 걸린다', () => {
    const d = dig([item({ summary: 'barnabemonnot, 이더리움 재단에 요청' })]);
    const r = [...mechanicalIssues(d, byUrl, new Map([[URL, 'rejoined the EF']])).values()];
    expect(r).toHaveLength(1);
    expect(r[0]).toContain('@wolovim');
  });
  it('lead 핸들이 원문에 나오면 통과, 원문이 없으면 검사 안 함', () => {
    const d = dig([item({ summary: 'barnabemonnot, 이더리움 재단에 요청' })]);
    expect(mechanicalIssues(d, byUrl, new Map([[URL, 'cc @barnabemonnot please']])).size).toBe(0);
    expect(mechanicalIssues(d, byUrl, new Map([[URL, 'rejoined the EF']])).size).toBe(1);
    expect(mechanicalIssues(d, byUrl, new Map()).size).toBe(0);
  });
  it('같은 status id 의 옛 사본(author 틀림)이 있어도 url 이 정확히 같은 항목만 근거로 쓴다', () => {
    const ID = '2121272123637330397';
    const m = new Map([
      [`https://x.com/barnabemonnot/status/${ID}`, { author: 'barnabemonnot' }],
      [`https://x.com/wolovim/status/${ID}`, { author: 'wolovim' }],
    ]);
    expect(mechanicalIssues(dig([item({ url: `https://x.com/wolovim/status/${ID}` })]), m).size).toBe(0);
    // url 이 인박스에 정확히 없으면 id 가 같은 옛 사본으로 author 를 비교하지 않는다
    const onlyOld = new Map([[`https://x.com/barnabemonnot/status/${ID}`, { author: 'barnabemonnot' }]]);
    expect(mechanicalIssues(dig([item({ url: `https://x.com/wolovim/status/${ID}` })]), onlyOld).size).toBe(0);
  });
  it('정상 항목은 안 걸린다', () => {
    expect(mechanicalIssues(dig(), byUrl).size).toBe(0);
  });
  it('url 계정과 인박스 author 가 다르면 걸린다', () => {
    const m = new Map([[URL, { author: 'someoneelse' }]]);
    expect(mechanicalIssues(dig(), m).size).toBe(1);
  });
});

describe('factcheckDigest', () => {
  const okAll = JSON.stringify([{ n: 1, ok: true }]);
  const fixed = JSON.stringify([{ n: 1, title: '고친 제목', summary: 'wolovim 이 지원 주장', why: '의미' }]);

  it('문제 없으면 그대로, report 비어 있음', () => {
    const d = dig();
    const r = factcheckDigest(d, inbox, () => okAll);
    expect(r.digest).toBe(d);
    expect(r.report).toEqual([]);
  });

  it('판정 실패 → 고침 → 재판정 통과면 반영하고 "고침" 보고', () => {
    const answers = [
      JSON.stringify([{ n: 1, ok: false, problem: '입장 뒤집힘' }]),
      fixed,
      okAll,
      JSON.stringify({ intro: '새 인트로' }),
    ];
    const r = factcheckDigest(dig(), inbox, () => answers.shift() as string);
    expect(r.digest.sections[0].items[0].title).toBe('고친 제목');
    expect(r.digest.intro).toBe('새 인트로');
    expect(r.report[0]).toBe('고침: 클라이언트 다양성 — 입장 뒤집힘');
  });

  it('재판정도 실패하면 항목과 빈 섹션을 뺀다', () => {
    const bad = JSON.stringify([{ n: 1, ok: false, problem: '여전히 틀림' }]);
    const answers = [bad, fixed, bad, JSON.stringify({ intro: '인트로' })];
    const keep = item({ title: '남는 항목', url: 'https://example.com/a' });
    const r = factcheckDigest(dig([item()], [{ heading: 'B', items: [keep] }]), inbox, () => answers.shift() as string);
    expect(r.digest.sections.map((s) => s.heading)).toEqual(['B']);
    expect(r.report[0]).toContain('뺌: 클라이언트 다양성');
  });

  it('기계 대조에서 걸리면 판정이 ok 여도 고침 대상이고 문제에 링크 글쓴이가 들어간다', () => {
    const prompts: string[] = [];
    const answers = [okAll, fixed, okAll, JSON.stringify({ intro: '인트로' })];
    const d = dig([item({ summary: 'barnabemonnot, 이더리움 재단에 요청' })]);
    const r = factcheckDigest(d, inbox, (p) => (prompts.push(p), answers.shift() as string));
    expect(prompts[1]).toContain('링크 글쓴이는 @wolovim');
    expect(r.report[0]).toMatch(/^고침: .*링크 글쓴이는 @wolovim/);
  });

  it('이상한 응답이면 원본 유지 + "검사 실패"', () => {
    const d = dig();
    const r = factcheckDigest(d, inbox, () => '모르겠습니다');
    expect(r.digest).toBe(d);
    expect(r.report).toHaveLength(1);
    expect(r.report[0]).toMatch(/^검사 실패: /);
  });

  it('ask 가 예외를 던져도 원본 유지', () => {
    const d = dig();
    const r = factcheckDigest(d, inbox, () => {
      throw new Error('boom');
    });
    expect(r.digest).toBe(d);
    expect(r.report[0]).toBe('검사 실패: boom');
  });

  it('원문 없는 항목은 판정 보류(모델 호출 없음)', () => {
    let calls = 0;
    const d = dig([item({ url: 'https://example.com/a', summary: '아무 말' })]);
    const r = factcheckDigest(d, inbox, () => (calls++, '[]'));
    expect(calls).toBe(0);
    expect(r.report).toEqual([]);
  });

  it('앞머리 계정 문제를 고쳤다며 그 핸들을 남기면 뺀다', () => {
    const leftover = JSON.stringify([{ n: 1, title: '복귀', summary: 'wolovim, barnabemonnot의 복귀를 전함', why: '의미' }]);
    const answers = [okAll, leftover, okAll, JSON.stringify({ intro: '인트로' })];
    const d = dig([item({ summary: 'barnabemonnot, 이더리움 재단에 복귀한다' })]);
    const r = factcheckDigest(d, inbox, () => answers.shift() as string);
    expect(r.digest.sections).toHaveLength(0);
    expect(r.report[0]).toContain('뺌: ');
  });

  it('같은 conversationId 의 다른 글이 judge 프롬프트 원문에 붙는다', () => {
    const conv = [
      { url: URL, author: 'wolovim', summary: 'MAIN TWEET', conversationId: 'c1' },
      { url: 'https://x.com/other/status/9', author: 'other', summary: 'REPLY TEXT', conversationId: 'c1' },
      { url: 'https://x.com/zzz/status/8', author: 'zzz', summary: 'UNRELATED', conversationId: 'c2' },
    ];
    const prompts: string[] = [];
    factcheckDigest(dig(), conv, (p) => (prompts.push(p), okAll));
    expect(prompts[0]).toContain('MAIN TWEET');
    expect(prompts[0]).toContain('@other: REPLY TEXT');
    expect(prompts[0].indexOf('MAIN TWEET')).toBeLessThan(prompts[0].indexOf('REPLY TEXT'));
    expect(prompts[0]).not.toContain('UNRELATED');
  });
});

describe('원문 넓히기·URL·콜 일정 (2026-12 회귀)', () => {
  const wide = [
    { url: URL, author: 'wolovim', summary: "MAIN. Thursday's core developers call", conversationId: 'c1' },
    { url: 'https://x.com/kassandraeth/status/7', author: 'kassandraETH', summary: 'KASSANDRA OTHER THREAD', conversationId: 'c9' },
    { url: 'https://x.com/zzz/status/8', author: 'zzz', summary: 'UNRELATED', conversationId: 'c8' },
  ];
  const okAll = JSON.stringify([{ n: 1, ok: true }]);
  const calls = [{ date: '2026-12-10', title: 'AllCoreDevs - Consensus #193' }];
  it('(a) 항목에 나온 다른 대화 계정 글이 판정 원문에 붙는다 (안 나온 계정은 제외)', () => {
    const prompts: string[] = [];
    factcheckDigest(dig([item({ summary: '@kassandraeth 가 정리' })]), wide, (p) => (prompts.push(p), okAll));
    expect(prompts[0]).toContain('@kassandraETH: KASSANDRA OTHER THREAD');
    expect(prompts[0]).not.toContain('UNRELATED');
  });
  it('(a2) 계정 글이 많으면 항목과 겹치는 번호·단어가 있는 글을 고른다 (최신 3건에 근거가 없을 때)', () => {
    const many = [
      wide[0],
      ...[1, 2, 3, 4].map((n) => ({ url: `https://x.com/pooja/status/${n}`, author: 'pooja', summary: `RECENT ${n} unrelated chatter`, conversationId: `p${n}` })),
      { url: 'https://x.com/pooja/status/9', author: 'pooja', summary: 'OLD a single PR to EIP-8081 moving EIPs', conversationId: 'p9' },
    ];
    const prompts: string[] = [];
    factcheckDigest(dig([item({ summary: 'pooja 는 EIP-8081 로 재분류를 제안' })]), many, (p) => (prompts.push(p), okAll));
    expect(prompts[0]).toContain('OLD a single PR to EIP-8081');
  });
  it('(b) 프롬프트에 URL 과 구체화 기준이 들어간다', () => {
    const prompts: string[] = [];
    factcheckDigest(dig(), wide, (p) => (prompts.push(p), okAll));
    expect(prompts[0]).toContain(`URL: ${URL}`);
    expect(prompts[0]).toContain('구체화');
  });
  it('(c) ACDE 언급 항목에만 콜 목록이 붙고, calls 를 안 주면 기존처럼 동작', () => {
    const prompts: string[] = [];
    factcheckDigest(dig([item({ summary: '12월 11일 ACDE 콜에서 논의' })]), wide, (p) => (prompts.push(p), okAll), calls);
    expect(prompts[0]).toContain('\n[콜 일정]\n');
    expect(prompts[0]).toContain('2026-12-10 AllCoreDevs - Consensus #193');
    const plain: string[] = [];
    factcheckDigest(dig([item({ summary: '12월 11일 ACDE 콜에서 논의' })]), wide, (p) => (plain.push(p), okAll));
    expect(plain[0]).not.toContain('\n[콜 일정]\n');
    const other: string[] = [];
    factcheckDigest(dig(), wide, (p) => (other.push(p), okAll), calls);
    expect(other[0]).not.toContain('\n[콜 일정]\n');
  });
  it('이름이 나온 계정 글이 있어도 mech 의 lead 검사 의미는 그대로(링크 원문에 핸들이 없으면 걸린다)', () => {
    const d = dig([item({ summary: 'kassandraETH, 재단에 요청' })]);
    const fix = JSON.stringify([{ n: 1, title: 't', summary: 'wolovim 의 요청', why: 'w' }]);
    const answers = [okAll, fix, okAll, JSON.stringify({ intro: '인트로' })];
    const r = factcheckDigest(d, wide, () => answers.shift() as string);
    expect(r.report.join('\n')).toContain('@kassandraeth');
  });
});

describe('parseJson / askJson (2026-11-28 position 4 오류 회귀)', () => {
  it('JSON 앞에 "[1] …" 글이 붙어도 배열을 찾는다', () => {
    expect(parseJson('[1] 확인했습니다.\n```json\n[{"n":1,"ok":true}]\n```', '[', z.array(z.object({ n: z.number(), ok: z.boolean() })))).toEqual([{ n: 1, ok: true }]);
  });
  it('JSON 뒤에 괄호 섞인 꼬리글이 있어도 찾는다', () => {
    expect(parseJson('{"intro":"a"}\n(참고: [2]번은 그대로)', '{')).toEqual({ intro: 'a' });
  });
  it('형식이 깨지면 한 번 더 묻는다', () => {
    const answers = ['죄송합니다', '[{"n":1}]'];
    expect(askJson(() => answers.shift() as string, 'p', '[', z.array(z.object({ n: z.number() })))).toEqual([{ n: 1 }]);
  });
});

describe('sources (원문 여러 개)', () => {
  const U2 = 'https://x.com/barnabemonnot/status/1';
  const okAll = JSON.stringify([{ n: 1, ok: true }]);
  it('브리핑에 없는 URL 은 sources 에서 빠지고 report 에 남는다', () => {
    const d = dig([item({ sources: [URL, 'https://x.com/ghost/status/5'] })]);
    const r = factcheckDigest(d, inbox, () => okAll, [], { known: [URL] });
    expect(r.digest.sections[0].items[0].sources).toEqual([URL]);
    expect(r.report.join('\n')).toContain('ghost');
  });
  it('남는 sources 가 없으면 항목을 뺀다 (인트로 점검 호출 포함)', () => {
    const d = dig([item({ sources: ['https://x.com/ghost/status/5'] })], [{ heading: 'B', items: [item({ title: '남는 항목' })] }]);
    const answers = [JSON.stringify([{ n: 1, ok: true }]), JSON.stringify({ intro: '인트로' })];
    const r = factcheckDigest(d, inbox, () => answers.shift() as string, [], { known: [URL] });
    expect(r.digest.sections.map((s) => s.items.length)).toEqual([1]);
    expect(r.report[0]).toContain('뺌');
  });
  it('sources 가 없는 옛 항목은 a·b 를 건너뛴다 (known 에 없어도 그대로)', () => {
    const r = factcheckDigest(dig(), inbox, () => okAll, [], { known: [] });
    expect(r.report).toEqual([]);
    expect(r.digest.sections[0].items).toHaveLength(1);
  });
  it('itemSource 는 sources 의 다른 원문을 붙인다', () => {
    const text = itemSource(item({ sources: [URL, U2] }), inbox);
    expect(text).toContain('@barnabemonnot: Other tweet');
    expect(itemSource(item(), inbox)).not.toContain('Other tweet');
  });
  it('핸들 귀속 문제는 기존 고침 경로로 넘어간다', () => {
    const rich = [{ ...inbox[0], replyTo: 'someone' }, inbox[1]];
    const d = dig([item({ summary: 'barnabemonnot 에게 반박', sources: [URL] })]);
    const fix = JSON.stringify([{ n: 1, title: 't', summary: 'someone 에게 답글', why: 'w' }]);
    const answers = [okAll, fix, okAll, JSON.stringify({ intro: '인트로' })];
    const r = factcheckDigest(d, rich, () => answers.shift() as string, [], { known: [URL] });
    expect(r.report.join('\n')).toContain('고침');
    expect(r.report.join('\n')).toContain('@barnabemonnot');
  });
});

