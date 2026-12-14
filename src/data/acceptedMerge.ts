import type { TeamMember } from '../types/team';

/** scripts/sync-accepted-contributors.ts 가 쓰는 항목 (accepted-contributors.json) */
export interface AcceptedContributor {
    applicationId: string;
    id: string;
    name: string;
    role: string;
    bio: string;
    social: TeamMember['social'];
    avatarUrl?: string;
    acceptedAt: string;
}

type Member = TeamMember & { category: string };

/** 수락된 컨트리뷰터 → 활동 기록 없는 독립 항목. category 는 기존 값 체계('Content')를 따른다 */
export function acceptedToMember(a: AcceptedContributor): Member {
    return {
        id: a.id,
        name: a.name,
        role: a.role || 'Contributor',
        period: `${a.acceptedAt.slice(0, 10).replaceAll('-', '.')} - Present`,
        isCurrent: true,
        avatarUrl: a.avatarUrl ?? '',
        contributions: [],
        recentActivity: [],
        bio: a.bio,
        memberType: 'contributor',
        category: 'Content',
        social: a.social,
    };
}

/**
 * 텔레그램 집계 컨트리뷰터(base)에 수락자를 합친다.
 * - blocked(코어팀·손으로 넣은 기여자 이름, 소문자)와 겹치는 수락자는 무시
 * - base 와 이름이 같으면(대소문자 무시) avatar·bio·social·role 만 보강하고 활동 기록·기간은 base 유지
 * - 그 밖에는 독립 항목으로 뒤에 붙인다
 */
export function mergeAccepted(base: Member[], accepted: AcceptedContributor[], blocked: Set<string>): Member[] {
    const byName = new Map(accepted.filter((a) => !blocked.has(a.name.toLowerCase())).map((a) => [a.name.toLowerCase(), a]));
    const used = new Set<string>();
    const merged = base.map((m) => {
        const a = byName.get(m.name.toLowerCase());
        if (!a) return m;
        used.add(a.name.toLowerCase());
        return {
            ...m,
            role: a.role || m.role,
            bio: a.bio || m.bio,
            avatarUrl: a.avatarUrl ?? m.avatarUrl,
            social: { ...m.social, ...a.social },
        };
    });
    const standalone = [...byName.entries()].filter(([k]) => !used.has(k)).map(([, a]) => acceptedToMember(a));
    return [...merged, ...standalone];
}
