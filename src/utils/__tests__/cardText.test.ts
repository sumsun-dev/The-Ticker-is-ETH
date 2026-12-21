import { describe, it, expect } from 'vitest';
import { cleanCardText } from '../cardText';

describe('cleanCardText', () => {
    it('removes emoji and variation selectors', () => {
        expect(cleanCardText('🚀 제목 ▪️ 끝', '요약 ✅').title).toBe('제목 끝');
        expect(cleanCardText('a', '요약 ✅').summary).toBe('요약');
    });
    it('drops summary prefix equal to the title', () => {
        expect(cleanCardText('이더리움 업그레이드', '이더리움 업그레이드. 다음 포크는 이렇다').summary).toBe('다음 포크는 이렇다');
    });
    it('keeps summary when it equals the title entirely', () => {
        expect(cleanCardText('같은 글', '같은 글').summary).toBe('같은 글');
    });
    it('collapses double periods but keeps ellipsis', () => {
        expect(cleanCardText('a', '끝났다.. 그리고').summary).toBe('끝났다. 그리고');
        expect(cleanCardText('a', '계속...').summary).toBe('계속...');
        expect(cleanCardText('a', '계속…').summary).toBe('계속…');
    });
});
