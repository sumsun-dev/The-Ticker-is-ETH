import { describe, it, expect } from 'vitest';
import { applyTeamOverrides, applyAvatarOverrides, type TeamOverrides } from '../teamOverrides';
import type { TeamMember } from '../../types/team';

type M = TeamMember & { category: string };
const mk = (id: string, name: string, memberType: 'core' | 'contributor' = 'contributor'): M => ({
  id, name, role: 'R', period: 'p', isCurrent: true, avatarUrl: `/assets/${id}.jpg`, contributions: [], recentActivity: [], bio: 'b', memberType, category: 'Content',
  social: { twitter: 'https://x.com/a', github: 'https://github.com/a' },
});
const ov = (o: Partial<TeamOverrides>): TeamOverrides => ({ members: {}, added: [], ...o });

describe('applyTeamOverrides', () => {
  const core = [mk('1', 'Sose', 'core')];
  const con = [mk('tg-a', 'Alice'), mk('tg-b', 'Bob')];

  it('빈 덮어쓰기는 그대로', () => {
    expect(applyTeamOverrides(core, con, ov({}))).toEqual({ core, contributors: con });
  });

  it('지정한 필드만 바꾸고 이름은 대소문자 무시로 매칭', () => {
    const r = applyTeamOverrides(core, con, ov({ members: { alice: { bio: '새 소개', social: { twitter: 'https://x.com/z', github: '' } } } }));
    expect(r.contributors[0]).toEqual({ ...con[0], bio: '새 소개', social: { twitter: 'https://x.com/z' } });
    expect(r.contributors[1]).toBe(con[1]);
  });

  it('hidden 과 removed 는 목록에서 뺀다', () => {
    const r = applyTeamOverrides(core, con, ov({ members: { sose: { hidden: true }, bob: { removed: true } } }));
    expect(r.core).toEqual([]);
    expect(r.contributors.map((m) => m.name)).toEqual(['Alice']);
  });

  it('없는 키와 prototype 키는 무시', () => {
    const r = applyTeamOverrides(core, con, ov({ members: { nobody: { hidden: true } } }));
    expect(r.contributors).toHaveLength(2);
    expect(applyTeamOverrides([mk('x', 'constructor')], [], ov({})).core).toHaveLength(1);
  });

  it('added 는 memberType 별 목록 끝에 붙고 hidden 이면 제외', () => {
    const base = { name: 'N', role: 'r', bio: 'b', social: { website: 'https://a.com' }, highlights: [{ title: 't' }] };
    const r = applyTeamOverrides(core, con, ov({ added: [{ key: 'n', memberType: 'core', ...base }, { key: 'm', memberType: 'contributor', ...base, name: 'M' }, { key: 'h', memberType: 'contributor', ...base, name: 'H', hidden: true }] }));
    expect(r.core.map((m) => m.name)).toEqual(['Sose', 'N']);
    expect(r.contributors.map((m) => m.name)).toEqual(['Alice', 'Bob', 'M']);
    expect(r.core[1]).toMatchObject({ id: 'adm-n', memberType: 'core', social: { website: 'https://a.com' } });
    const ids = [...r.core, ...r.contributors].map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe('applyAvatarOverrides', () => {
  it('가림·이름·사진 덮어쓰기와 추가', () => {
    const list = [{ id: '1', name: 'Sose', avatarUrl: '/a.jpg' }, { id: '2', name: 'Bob', avatarUrl: '/b.jpg' }];
    const r = applyAvatarOverrides(list, ov({ members: { sose: { avatarUrl: '/assets/n.png' }, bob: { hidden: true } }, added: [{ key: 'k', memberType: 'core', name: 'K', role: '', bio: '', social: {}, highlights: [], avatarUrl: '/assets/k.png' }] }));
    expect(r).toEqual([{ id: '1', name: 'Sose', avatarUrl: '/assets/n.png' }, { id: 'adm-k', name: 'K', avatarUrl: '/assets/k.png' }]);
  });
});
