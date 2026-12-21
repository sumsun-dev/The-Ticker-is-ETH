import type { TeamMember, Activity, Contribution } from '../types/team';
import { formatDate, isStillActive } from '../utils/telegram';
import rawEnrichment from './team-enrichment.json?members';
import rawCoreTeam from './team-core.json';
import teamEn from './en/team-core.json';
import { L, T } from '../utils/lang';
import { extraContributors } from './extraContributors';
import rawAccepted from './accepted-contributors.json';
import { mergeAccepted, type AcceptedContributor } from './acceptedMerge';
import rawOverrides from './team-overrides.json';
import { applyTeamOverrides, type TeamOverrides } from './teamOverrides';

// --- Enrichment JSON 타입 ---

interface EnrichedContributor {
    name: string;
    messageCount: number;
    firstMessageDate: string;
    lastMessageDate: string;
    contributionMap: Record<string, number>;
    recentActivity?: Activity[]; // 목록용 조각에는 없다 (상세는 loadTeamEnrichment)
}

interface TeamEnrichment {
    channel: string;
    contributors: EnrichedContributor[];
}

const enrichmentData = rawEnrichment as unknown as TeamEnrichment;

// --- Sparse contributionMap → Contribution[] 변환 ---

function expandContributions(
    map: Record<string, number>,
    firstDate: Date,
): Contribution[] {
    const totalDays = Math.ceil(
        (Date.now() - firstDate.getTime()) / (24 * 60 * 60 * 1000),
    ) + 1;

    return Array.from({ length: totalDays }, (_, i) => {
        const d = new Date(Date.now() - i * 24 * 60 * 60 * 1000);
        const key = d.toISOString().slice(0, 10);
        return { date: d.toISOString(), count: map[key] ?? 0 };
    });
}

// --- Enrichment 데이터 헬퍼 ---

function findEnrichedContributor(name: string): EnrichedContributor | undefined {
    const nameMap: Record<string, string> = {
        'Sose': 'sose',
    };
    const tgName = nameMap[name] ?? name;
    return enrichmentData.contributors.find(
        c => c.name.toLowerCase() === tgName.toLowerCase()
    );
}

// --- Core Team 멤버 (JSON에서 로드) ---

const rawMembers: TeamMember[] = L(rawCoreTeam as Array<Omit<TeamMember, 'contributions' | 'recentActivity'>>, teamEn).map(m => ({
    ...m,
    contributions: [],
    recentActivity: [],
}));

// Enrichment 데이터 매핑 (contributions/recentActivity만 반영, period/isCurrent는 원본 고정)
export const baseMembers: TeamMember[] = rawMembers.map(member => {
    const enriched = findEnrichedContributor(member.name);
    if (!enriched) return member;

    const contributions = expandContributions(enriched.contributionMap, new Date(enriched.firstMessageDate));

    return {
        ...member,
        contributions,
        recentActivity: enriched.recentActivity ?? [],
    };
});

const coreByName = new Map(rawMembers.map(m => [m.name.toLowerCase(), m]));

function telegramToContributors(): (TeamMember & { category: string })[] {
    return enrichmentData.contributors.map((contributor) => {
        const slug = contributor.name.toLowerCase().replace(/\s+/g, '-');
        const contributions = expandContributions(contributor.contributionMap, new Date(contributor.firstMessageDate));
        const active = isStillActive(contributor.lastMessageDate);
        const endDate = active ? 'Present' : formatDate(contributor.lastMessageDate);
        const period = `${formatDate(contributor.firstMessageDate)} - ${endDate}`;

        return {
            id: `tg-${slug}`,
            name: contributor.name,
            role: 'Content Creator',
            period,
            isCurrent: active,
            avatarUrl: `/assets/team/${contributor.name.toLowerCase()}.jpg`,
            contributions,
            recentActivity: contributor.recentActivity ?? [],
            bio: T(`${enrichmentData.channel} 채널에서 ${Math.round(contributor.messageCount)}개의 메시지를 작성한 기여자입니다.`, `A contributor who has written ${Math.round(contributor.messageCount)} posts in the ${enrichmentData.channel} channel.`),
            memberType: 'contributor' as const,
            category: 'Content',
            social: {
                telegram: `https://t.me/${enrichmentData.channel}`,
            },
        };
    });
}

// Core Team 멤버가 컨트리뷰터에도 포함될 때, bio/social/avatar만 동기화 (period/isCurrent는 텔레그램 활동 기준 유지)
const telegramContributors = telegramToContributors().map(tc => {
    const core = coreByName.get(tc.name.toLowerCase());
    if (!core) return tc;
    return {
        ...tc,
        bio: core.bio,
        social: core.social,
        avatarUrl: core.avatarUrl,
        highlights: core.highlights,
    };
});

export const baseContributors: (TeamMember & { category: string })[] = [
    ...extraContributors,
    ...mergeAccepted(
        telegramContributors.filter(tc =>
            !['gen', 'wonjae', 'bosul mun'].includes(tc.name.toLowerCase()),
        ),
        rawAccepted as AcceptedContributor[],
        new Set([...rawMembers, ...extraContributors].map(m => m.name.toLowerCase())),
    ),
];

// 관리자(/admin/team)의 가리기·삭제·수정·추가를 얹은 최종 목록. 관리자 화면만 덮어쓰기 전 base* 를 쓴다
const applied = applyTeamOverrides(
    baseMembers,
    baseContributors,
    rawOverrides as TeamOverrides,
);
export const mockMembers: TeamMember[] = applied.core;
export const mockContributors = applied.contributors as (TeamMember & { category: string })[];
