/** '15 min'·'3분'·'1 min' 같은 문자열에서 분 숫자만 뽑는다. 못 찾으면 1. */
export function parseReadMinutes(value: string | number | undefined | null): number {
    const n = typeof value === 'number' ? value : parseInt(String(value ?? '').match(/\d+/)?.[0] ?? '', 10);
    return Number.isFinite(n) && n > 0 ? n : 1;
}
