import core from './team-core.json';
import enrichment from './team-enrichment.json?avatars';
import { extraContributors } from './extraContributors';
import accepted from './accepted-contributors.json';
import { mergeAccepted, type AcceptedContributor } from './acceptedMerge';
import overrides from './team-overrides.json';
import { applyAvatarOverrides, type TeamOverrides } from './teamOverrides';

export type TeamAvatar = { id: string; name: string; avatarUrl: string };

// 홈 화면용: 이름·사진만. 활동 기록(0.5MB)이 든 mockData 를 홈에서 받지 않으려고 따로 둔다.
// 순서·중복 제거는 mockMembers → mockContributors 와 같다 (teamAvatars.test.ts 가 맞춰 봄)
const tg = (enrichment as { contributors: { name: string }[] }).contributors
  .filter((c) => !['gen', 'wonjae', 'bosul mun'].includes(c.name.toLowerCase()))
  .map((c) => ({
    id: `tg-${c.name.toLowerCase().replace(/\s+/g, '-')}`,
    name: c.name,
    avatarUrl: `/assets/team/${c.name.toLowerCase()}.jpg`,
  }));

// 수락된 컨트리뷰터: mockData 와 같은 규칙(mergeAccepted)으로 이름이 같으면 사진만 바꾸고, 없으면 뒤에 붙인다
const blocked = new Set([...core, ...extraContributors].map((m) => m.name.toLowerCase()));
const tgWithAccepted = mergeAccepted(
  tg.map((m) => ({ ...m, role: '', period: '', isCurrent: true, contributions: [], recentActivity: [], bio: '', memberType: 'contributor' as const, category: '', social: {} })),
  accepted as AcceptedContributor[],
  blocked,
);

const seen = new Set<string>();
export const teamAvatars: TeamAvatar[] = applyAvatarOverrides(
  [...core, ...extraContributors, ...tgWithAccepted]
    .filter((m) => !seen.has(m.name.toLowerCase()) && !!seen.add(m.name.toLowerCase()))
    .map(({ id, name, avatarUrl }) => ({ id, name, avatarUrl })),
  overrides as TeamOverrides,
);
