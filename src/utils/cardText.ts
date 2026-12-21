/** 카드에 보일 제목·요약 정리: 이모지 제거, 요약 첫머리의 제목 반복 제거, 「..」→「.」 (「...」「…」 유지) */
const EMOJI = /\p{Extended_Pictographic}|︎|️|‍|⃣/gu;

const tidy = (s: string) =>
    s.replace(EMOJI, '').replace(/(?<!\.)\.\.(?!\.)/g, '.').replace(/\s{2,}/g, ' ').trim();

export function cleanCardText(title: string, summary: string): { title: string; summary: string } {
    const t = tidy(title);
    let s = tidy(summary);
    if (t && s.startsWith(t)) {
        const rest = s.slice(t.length).replace(/^[\s.:,·|-]+/, '');
        if (rest) s = rest;
    }
    return { title: t, summary: s };
}

export const cleanCardItems = <T extends { title: string; summary: string }>(items: T[]): T[] =>
    items.map((i) => ({ ...i, ...cleanCardText(i.title, i.summary) }));
