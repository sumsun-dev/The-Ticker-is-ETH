const MAX = 155;
const MIN = 80;
const EMOJI = /\p{Extended_Pictographic}|︎|️|‍|⃣/gu;
const LEAD = /^[\s\-*•▪▫◦·✔✓☑→▶►■□●○]+/u;

/**
 * 검색 결과·공유 카드용 설명: 앞머리 이모지·불릿 제거, 공백 정리, 문장 경계 기준 155자 이내.
 * 80자 미만이면 hint(페이지 종류별 한 줄)를 덧붙인다. generate-seo 와 usePageMeta 가 같이 쓴다.
 */
export function seoDescription(text: string | undefined | null, hint?: string): string {
    let s = (text ?? '').replace(EMOJI, '').replace(/\s+/g, ' ').replace(LEAD, '').trim();
    // 줄 중간의 불릿 기호도 문장 구분으로 바꾼다
    s = s.replace(/\s[▪▫•◦]\s?/gu, ' ');
    const chars = Array.from(s);
    if (chars.length > MAX) {
        const cut = chars.slice(0, MAX).join('');
        const m = [...cut.matchAll(/[.!?。](?=\s|$)/g)].pop();
        if (m && m.index !== undefined && m.index + 1 >= 60) s = cut.slice(0, m.index + 1);
        else {
            const sp = cut.lastIndexOf(' ');
            s = `${(sp > 60 ? cut.slice(0, sp) : cut.slice(0, MAX - 1)).replace(/[\s,.:;·-]+$/, '')}…`;
        }
    }
    if (hint && Array.from(s).length < MIN) {
        const h = hint.trim();
        s = s ? `${s}${/[.!?。…]$/.test(s) ? '' : '.'} ${h}` : h;
    }
    return s;
}

/** 제목: 이모지·불릿 제거 + 공백 정리 */
export const seoTitle = (text: string): string => text.replace(EMOJI, '').replace(/\s+/g, ' ').replace(LEAD, '').trim();
