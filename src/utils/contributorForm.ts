export const TRACKS = ['telegram', 'research', 'dev', 'events', 'other'] as const;
export const CONFLICT_TYPES = ['none', 'project', 'token', 'investment', 'paid', 'other'] as const;
export type Track = (typeof TRACKS)[number];
export type ConflictType = (typeof CONFLICT_TYPES)[number];

export interface ContributorFormState {
    name: string;
    bio: string;
    role: string;
    sns: { x: string; telegram: string; github: string; website: string; linkedin: string };
    email: string;
    interests: string;
    referrer: string;
    tracks: Track[];
    conflictTypes: ConflictType[];
    conflictDetail: string;
    agreePolicy: boolean;
    agreePrivacy: boolean;
    agreePublish: boolean;
}

export type FormErrors = Partial<Record<'name' | 'bio' | 'role' | 'telegram' | 'x' | 'github' | 'email' | 'interests' | 'referrer' | 'tracks' | 'conflictTypes' | 'conflictDetail' | 'agreePolicy' | 'agreePrivacy' | 'agreePublish', true>>;

/** 이해관계 선택: 「해당 없음」은 다른 항목과 함께 고를 수 없다. 나중에 누른 쪽이 이긴다 */
export function toggleConflict(prev: ConflictType[], type: ConflictType): ConflictType[] {
    if (prev.includes(type)) return prev.filter((x) => x !== type);
    return type === 'none' ? ['none'] : [...prev.filter((x) => x !== 'none'), type];
}

/** 핸들 앞의 @ 또는 주소(https://t.me/ 등)를 떼고 공백을 정리한다 */
export function normalizeHandle(v: string, hosts: string[]): string {
    let h = v.trim().replace(/^https?:\/\/(www\.)?/i, '');
    for (const host of hosts) if (h.toLowerCase().startsWith(`${host}/`)) h = h.slice(host.length + 1);
    return h.replace(/^@/, '').replace(/\/+$/, '');
}
export const normTelegram = (v: string) => normalizeHandle(v, ['t.me']);
export const normX = (v: string) => normalizeHandle(v, ['x.com', 'twitter.com']);

/** 순수 검증. 오류가 있는 칸만 true 로 돌려준다 (빈 객체면 통과) */
export function validateContributorForm(f: ContributorFormState): FormErrors {
    const e: FormErrors = {};
    const len = (s: string) => s.trim().length;
    if (len(f.name) < 1 || len(f.name) > 50) e.name = true;
    if (len(f.bio) < 20 || len(f.bio) > 1000) e.bio = true;
    if (len(f.role) > 200) e.role = true;
    if (!/^[A-Za-z0-9_]{5,32}$/.test(normTelegram(f.sns.telegram))) e.telegram = true;
    if (f.sns.x.trim() && !/^[A-Za-z0-9_]{1,15}$/.test(normX(f.sns.x))) e.x = true;
    if (f.sns.github.trim() && !/^[A-Za-z0-9-]{1,39}$/.test(normalizeHandle(f.sns.github, ['github.com']))) e.github = true;
    if (f.email.trim() && (f.email.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()))) e.email = true;
    if (len(f.interests) < 1 || len(f.interests) > 500) e.interests = true;
    if (len(f.referrer) > 100 || /[\r\n]/.test(f.referrer)) e.referrer = true;
    if (f.tracks.length < 1) e.tracks = true;
    if (f.conflictTypes.length < 1 || (f.conflictTypes.includes('none') && f.conflictTypes.length > 1)) e.conflictTypes = true;
    else if (!f.conflictTypes.includes('none') && (len(f.conflictDetail) < 1 || len(f.conflictDetail) > 1000)) e.conflictDetail = true;
    if (!f.agreePolicy) e.agreePolicy = true;
    if (!f.agreePrivacy) e.agreePrivacy = true;
    if (!f.agreePublish) e.agreePublish = true;
    return e;
}

export function buildPayload(f: ContributorFormState, profileImage?: { data: string; type: 'image/jpeg' | 'image/png' | 'image/webp' }) {
    const sns: Record<string, string> = { telegram: normTelegram(f.sns.telegram) };
    if (f.sns.x.trim()) sns.x = normX(f.sns.x);
    if (f.sns.github.trim()) sns.github = normalizeHandle(f.sns.github, ['github.com']);
    for (const k of ['website', 'linkedin'] as const) if (f.sns[k].trim()) sns[k] = f.sns[k].trim();
    return {
        name: f.name.trim(), ...(f.email.trim() ? { email: f.email.trim() } : {}), ...(profileImage ? { profileImage } : {}),
        bio: f.bio.trim(), role: f.role.trim(), sns, interests: f.interests.trim(), ...(f.referrer.trim() ? { referrer: f.referrer.trim() } : {}), tracks: f.tracks,
        conflicts: { types: f.conflictTypes, detail: f.conflictTypes.includes('none') ? '' : f.conflictDetail.trim() },
        agreePolicy: true as const, agreePrivacy: true as const, agreePublish: true as const, website_hp: '',
    };
}
