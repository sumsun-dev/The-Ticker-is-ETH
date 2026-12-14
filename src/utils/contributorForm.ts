export const TRACKS = ['research', 'curation', 'factcheck', 'translation', 'events', 'dev'] as const;
export const CONFLICT_TYPES = ['none', 'project', 'token', 'investment', 'paid', 'other'] as const;
export type Track = (typeof TRACKS)[number];
export type ConflictType = (typeof CONFLICT_TYPES)[number];

export interface ContributorFormState {
    name: string;
    contact: string;
    bio: string;
    role: string;
    sns: { x: string; telegram: string; github: string; website: string };
    interests: string;
    tracks: Track[];
    conflictTypes: ConflictType[];
    conflictDetail: string;
    agreePolicy: boolean;
    agreePrivacy: boolean;
}

export type FormErrors = Partial<Record<'name' | 'contact' | 'bio' | 'role' | 'sns' | 'interests' | 'tracks' | 'conflictTypes' | 'conflictDetail' | 'agreePolicy' | 'agreePrivacy', true>>;

/** 이해관계 선택: 「해당 없음」은 다른 항목과 함께 고를 수 없다. 나중에 누른 쪽이 이긴다 */
export function toggleConflict(prev: ConflictType[], type: ConflictType): ConflictType[] {
    if (prev.includes(type)) return prev.filter((x) => x !== type);
    return type === 'none' ? ['none'] : [...prev.filter((x) => x !== 'none'), type];
}

/** 순수 검증. 오류가 있는 칸만 true 로 돌려준다 (빈 객체면 통과) */
export function validateContributorForm(f: ContributorFormState): FormErrors {
    const e: FormErrors = {};
    const len = (s: string) => s.trim().length;
    if (len(f.name) < 1 || len(f.name) > 50) e.name = true;
    if (len(f.contact) < 1 || len(f.contact) > 100) e.contact = true;
    if (len(f.bio) < 20 || len(f.bio) > 1000) e.bio = true;
    if (len(f.role) > 200) e.role = true;
    if (!Object.values(f.sns).some((v) => v.trim())) e.sns = true;
    if (len(f.interests) < 1 || len(f.interests) > 500) e.interests = true;
    if (f.tracks.length < 1) e.tracks = true;
    if (f.conflictTypes.length < 1 || (f.conflictTypes.includes('none') && f.conflictTypes.length > 1)) e.conflictTypes = true;
    else if (!f.conflictTypes.includes('none') && (len(f.conflictDetail) < 1 || len(f.conflictDetail) > 1000)) e.conflictDetail = true;
    if (!f.agreePolicy) e.agreePolicy = true;
    if (!f.agreePrivacy) e.agreePrivacy = true;
    return e;
}

export function buildPayload(f: ContributorFormState, profileImage?: { data: string; type: 'image/jpeg' | 'image/png' | 'image/webp' }) {
    const sns: Record<string, string> = {};
    for (const [k, v] of Object.entries(f.sns)) if (v.trim()) sns[k] = v.trim();
    return {
        name: f.name.trim(), contact: f.contact.trim(), ...(profileImage ? { profileImage } : {}),
        bio: f.bio.trim(), role: f.role.trim(), sns, interests: f.interests.trim(), tracks: f.tracks,
        conflicts: { types: f.conflictTypes, detail: f.conflictTypes.includes('none') ? '' : f.conflictDetail.trim() },
        agreePolicy: true as const, agreePrivacy: true as const, website_hp: '',
    };
}
