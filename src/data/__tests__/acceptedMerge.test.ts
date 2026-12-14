import { describe, it, expect } from 'vitest';
import { mergeAccepted, acceptedToMember, type AcceptedContributor } from '../acceptedMerge';
import type { TeamMember } from '../../types/team';

const acc = (over: Partial<AcceptedContributor> = {}): AcceptedContributor => ({
    applicationId: '20260101-000000-aaaaaaaa', id: 'c-new', name: 'New Person', role: 'Researcher', bio: '새 소개',
    social: { twitter: 'https://x.com/new' }, avatarUrl: '/assets/contributors/accepted/a.png', acceptedAt: '2026-03-05T10:00:00.000Z', ...over,
});
const tg = (name: string): TeamMember & { category: string } => ({
    id: `tg-${name.toLowerCase()}`, name, role: 'Content Creator', period: '2025.01.01 - Present', isCurrent: false, avatarUrl: '/x.jpg',
    contributions: [{ date: '2025-01-01', count: 3 }], recentActivity: [{ id: 'a', date: '2025-01-01', type: 'telegram', content: 'hi' }],
    bio: '채널 기여자', memberType: 'contributor', category: 'Content', social: { telegram: 'https://t.me/ch' },
});

describe('mergeAccepted', () => {
    it('should add a standalone item with no activity', () => {
        const [m] = mergeAccepted([], [acc()], new Set());
        expect(m).toMatchObject({ id: 'c-new', role: 'Researcher', period: '2026.03.05 - Present', isCurrent: true, contributions: [], recentActivity: [], category: 'Content', memberType: 'contributor' });
    });
    it('should enrich a telegram contributor with the same name (case-insensitive) and keep activity', () => {
        const out = mergeAccepted([tg('NEW person')], [acc()], new Set());
        expect(out).toHaveLength(1);
        expect(out[0]).toMatchObject({ id: 'tg-new person', role: 'Researcher', bio: '새 소개', avatarUrl: '/assets/contributors/accepted/a.png', period: '2025.01.01 - Present', isCurrent: false });
        expect(out[0].recentActivity).toHaveLength(1);
        expect(out[0].social).toEqual({ telegram: 'https://t.me/ch', twitter: 'https://x.com/new' });
    });
    it('should keep telegram avatar when accepted has none', () => {
        expect(mergeAccepted([tg('New Person')], [acc({ avatarUrl: undefined })], new Set())[0].avatarUrl).toBe('/x.jpg');
    });
    it('should ignore names that collide with core team or hand-made contributors', () => {
        expect(mergeAccepted([], [acc()], new Set(['new person']))).toEqual([]);
    });
    it('should build an empty-avatar member without avatarUrl', () => {
        expect(acceptedToMember(acc({ avatarUrl: undefined })).avatarUrl).toBe('');
    });
});
