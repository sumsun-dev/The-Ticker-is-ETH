import type { Contribution, TeamMember } from '../types/team';

export function getAvatarFallbackUrl(name: string, size = 64): string {
    return `https://ui-avatars.com/api/?name=${encodeURIComponent(name)}&background=3C4CA8&color=fff&size=${size}`;
}

export function getTotalContributions(contributions: Contribution[]): number {
    return contributions.reduce((acc, c) => acc + c.count, 0);
}

/** period "YYYY.MM[ - ...]" 의 시작 월을 로컬 1일 시각(ms)으로. 파싱 실패는 Infinity(정렬 뒤, 최소값 계산에서 제외) */
export function parsePeriodStart(period: string): number {
    const m = /^\s*(\d{4})\.(\d{1,2})/.exec(period);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, 1).getTime() : Infinity;
}

type SortOption = 'contributions' | 'seniority';

export function sortMembers<T extends Pick<TeamMember, 'contributions' | 'period'>>(
    members: T[],
    sortBy: SortOption,
): T[] {
    return [...members].sort((a, b) => {
        if (sortBy === 'contributions') {
            return getTotalContributions(b.contributions) - getTotalContributions(a.contributions);
        }
        const aDate = parsePeriodStart(a.period);
        const bDate = parsePeriodStart(b.period);
        // Infinity - Infinity = NaN 방지
        return aDate === bDate ? 0 : aDate < bDate ? -1 : 1;
    });
}
