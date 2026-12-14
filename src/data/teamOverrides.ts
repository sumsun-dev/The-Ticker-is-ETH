import type { TeamMember } from '../types/team';

// 관리자(/admin/team)가 team-overrides.json 에 남기는 덮어쓰기. 원천 데이터(코어·수동·텔레그램·수락자)는 그대로 두고 여기서 얹는다.
// ponytail: 덮어쓴 문구는 영어 사전(en/*.json)에 없어 /en 에서도 한국어 그대로 보인다. 필요하면 translate-en 에 이 파일을 더한다.

export type Social = Partial<Record<'twitter' | 'github' | 'website' | 'linkedin' | 'telegram', string>>;
export type Highlight = { title: string; url?: string };

/** 키는 멤버 이름 소문자. 지정한 필드만 덮어쓴다. social 은 키별로 합치고 빈 문자열이면 그 링크를 지운다 */
export interface MemberOverride {
  hidden?: true;
  removed?: true;
  name?: string;
  role?: string;
  bio?: string;
  avatarUrl?: string;
  social?: Social;
  highlights?: Highlight[];
}

export interface AddedMember {
  key: string;
  memberType: 'core' | 'contributor';
  name: string;
  role: string;
  bio: string;
  avatarUrl?: string;
  social: Social;
  highlights: Highlight[];
  period?: string;
  hidden?: true;
}

export interface TeamOverrides {
  members: Record<string, MemberOverride>;
  added: AddedMember[];
}

type Member = TeamMember & { category: string };

/** 이름의 덮어쓰기. 상속 키(constructor 등)는 걸러낸다 */
export const overrideOf = (ov: TeamOverrides, name: string): MemberOverride | undefined => {
  const k = name.toLowerCase();
  return Object.hasOwn(ov.members, k) ? ov.members[k] : undefined;
};
export const isGone = (o?: MemberOverride) => !!(o?.hidden || o?.removed);

export function mergeSocial(base: Social, patch: Social = {}): Social {
  const out: Social = { ...base };
  for (const [k, v] of Object.entries(patch) as [keyof Social, string][]) {
    if (v) out[k] = v;
    else delete out[k];
  }
  return out;
}

function applyOne<T extends TeamMember>(m: T, o: MemberOverride): T {
  return {
    ...m,
    ...(o.name !== undefined && { name: o.name }),
    ...(o.role !== undefined && { role: o.role }),
    ...(o.bio !== undefined && { bio: o.bio }),
    ...(o.avatarUrl !== undefined && { avatarUrl: o.avatarUrl }),
    ...(o.highlights !== undefined && { highlights: o.highlights }),
    ...(o.social !== undefined && { social: mergeSocial(m.social, o.social) }),
  };
}

export const addedToMember = (a: AddedMember): Member => ({
  id: `adm-${a.key.replace(/\s+/g, '-')}`,
  name: a.name,
  role: a.role,
  period: a.period || 'Present',
  isCurrent: true,
  avatarUrl: a.avatarUrl ?? '',
  contributions: [],
  recentActivity: [],
  bio: a.bio,
  memberType: a.memberType,
  category: 'Content',
  social: mergeSocial({}, a.social),
  highlights: a.highlights,
});

const addedOf = (ov: TeamOverrides, type: AddedMember['memberType']) =>
  ov.added.filter((a) => a.memberType === type && !a.hidden).map(addedToMember);

function applyList<T extends TeamMember>(list: T[], ov: TeamOverrides): T[] {
  return list.flatMap((m) => {
    const o = overrideOf(ov, m.name);
    return isGone(o) ? [] : [o ? applyOne(m, o) : m];
  });
}

export function applyTeamOverrides<C extends TeamMember, D extends TeamMember>(core: C[], contributors: D[], ov: TeamOverrides) {
  return {
    core: [...applyList(core, ov), ...addedOf(ov, 'core')] as (C | Member)[],
    contributors: [...applyList(contributors, ov), ...addedOf(ov, 'contributor')] as (D | Member)[],
  };
}

/** 홈 아바타 목록용(이름·사진만) */
export function applyAvatarOverrides<T extends { id: string; name: string; avatarUrl: string }>(list: T[], ov: TeamOverrides): { id: string; name: string; avatarUrl: string }[] {
  return [
    ...list.flatMap((m) => {
      const o = overrideOf(ov, m.name);
      if (isGone(o)) return [];
      return [{ id: m.id, name: o?.name ?? m.name, avatarUrl: o?.avatarUrl ?? m.avatarUrl }];
    }),
    ...ov.added.filter((a) => !a.hidden).map(addedToMember).map(({ id, name, avatarUrl }) => ({ id, name, avatarUrl })),
  ];
}
