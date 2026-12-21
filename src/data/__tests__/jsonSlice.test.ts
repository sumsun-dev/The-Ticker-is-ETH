import { describe, it, expect } from 'vitest';
import full from '../eth-calls.json';
import { sliceCalls, sliceList, sliceDigests } from '../../../vite-json-slice';

type Calls = { calls: Array<{ id: string; topics: Array<{ title: string; positions: unknown[] }>; chat: unknown[]; decisions: unknown[] }> };

describe('vite-json-slice sliceCalls', () => {
    it('should keep every call, decision and topic title but drop remarks and chat', () => {
        const f = full as unknown as Calls;
        const l = sliceCalls(f as never) as unknown as Calls;
        expect(l.calls.map((c) => c.id)).toEqual(f.calls.map((c) => c.id));
        l.calls.forEach((c, i) => {
            expect(c.decisions).toEqual(f.calls[i].decisions);
            expect(c.topics.map((t) => t.title)).toEqual(f.calls[i].topics.map((t) => t.title));
            expect(c.topics.every((t) => t.positions.length === 0)).toBe(true);
            expect(c.chat).toEqual([]);
        });
        expect(JSON.stringify(l).length).toBeLessThan(JSON.stringify(f).length / 2);
    });
});

describe('vite-json-slice sliceList', () => {
    it('should keep only list fields for every record', () => {
        const out = sliceList({ updatedAt: 'x', eips: [{ number: 1, titleKo: 'a', topic: 't', summary: 's', meta: { status: 'Final' }, deep: 'long' }] });
        expect(out).toEqual({ updatedAt: 'x', eips: [{ number: 1, titleKo: 'a', topic: 't', summary: 's', meta: { status: 'Final' } }] });
    });
});

describe('sliceDigests', () => {
  it('should keep sections only for the latest digest', async () => {
    const full = (await import('../eth-digests.json')).default as { digests: Array<{ date: string; sections: unknown[] }> };
    const slim = sliceDigests(full) as typeof full;
    expect(slim.digests.map((d) => d.date)).toEqual(full.digests.map((d) => d.date));
    expect(slim.digests[0].sections.length).toBeGreaterThan(0);
    expect(slim.digests.slice(1).every((d) => d.sections.length === 0)).toBe(true);
  });
});

describe('vite-json-slice sliceMembers·sliceCount', () => {
    it('기여자 활동 기록만 빼고 나머지는 그대로 둔다', async () => {
        const { sliceMembers } = await import('../../../vite-json-slice');
        const out = sliceMembers({ contributors: [{ name: 'a', messageCount: 3, recentActivity: [{ id: 1 }] }] } as never) as { contributors: Record<string, unknown>[] };
        expect(out.contributors[0]).toEqual({ name: 'a', messageCount: 3 });
    });

    it('글 개수만 담는다', async () => {
        const { sliceCount } = await import('../../../vite-json-slice');
        expect(sliceCount([1, 2, 3])).toEqual({ count: 3 });
    });
});

describe('sliceCalls 상세 전용 필드', () => {
    it('발언자는 참석 인원 계산에 쓰는 share 만 남기고 상세용 배열은 비운다', () => {
        const f = full as unknown as { calls: Array<{ speakers: Array<{ share: number }> }> };
        const l = sliceCalls(f as never) as unknown as { calls: Array<Record<string, unknown> & { speakers: Array<{ share: number }> }> };
        l.calls.forEach((c, i) => {
            expect(c.speakers.filter((s) => s.share > 0).length).toBe(f.calls[i].speakers.filter((s) => s.share > 0).length);
            expect([c.glossary, c.agenda, c.actions, c.targets]).toEqual([[], [], [], []]);
        });
    });
});
