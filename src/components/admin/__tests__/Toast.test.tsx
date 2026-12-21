import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { Toast } from '../ui';

describe('Toast', () => {
    it('성공은 status, 오류는 alert 이고 4초 뒤 닫힌다', () => {
        vi.useFakeTimers();
        const onClose = vi.fn();
        const { rerender } = render(<Toast toast={{ text: '저장했습니다' }} onClose={onClose} />);
        expect(screen.getByRole('status')).toHaveTextContent('저장했습니다');
        rerender(<Toast toast={{ text: '실패', tone: 'error' }} onClose={onClose} />);
        expect(screen.getByRole('alert')).toHaveTextContent('실패');
        act(() => void vi.advanceTimersByTime(4000));
        expect(onClose).toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: '알림 닫기' }));
        expect(onClose).toHaveBeenCalledTimes(2);
        vi.useRealTimers();
    });
});
