import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { Toast } from '../ui';

describe('Toast', () => {
    it('호버 중에는 멈추고 떠나면 다시 센다, 오류는 자동으로 닫히지 않는다', () => {
        vi.useFakeTimers();
        const onClose = vi.fn();
        const { rerender } = render(<Toast toast={{ text: '저장' }} onClose={onClose} />);
        const box = screen.getByRole('status');
        fireEvent.mouseEnter(box);
        act(() => void vi.advanceTimersByTime(10000));
        expect(onClose).not.toHaveBeenCalled();
        fireEvent.mouseLeave(box);
        act(() => void vi.advanceTimersByTime(4000));
        expect(onClose).toHaveBeenCalledTimes(1);
        rerender(<Toast toast={{ text: '실패', tone: 'error' }} onClose={onClose} />);
        act(() => void vi.advanceTimersByTime(20000));
        expect(onClose).toHaveBeenCalledTimes(1);
        vi.useRealTimers();
    });

    it('성공은 status 이고 4초 뒤 닫힌다', () => {
        vi.useFakeTimers();
        const onClose = vi.fn();
        const { rerender } = render(<Toast toast={{ text: '저장했습니다' }} onClose={onClose} />);
        expect(screen.getByRole('status')).toHaveTextContent('저장했습니다');
        act(() => void vi.advanceTimersByTime(4000));
        expect(onClose).toHaveBeenCalledTimes(1);
        rerender(<Toast toast={{ text: '실패', tone: 'error' }} onClose={onClose} />);
        expect(screen.getByRole('alert')).toHaveTextContent('실패');
        fireEvent.click(screen.getByRole('button', { name: '알림 닫기' }));
        expect(onClose).toHaveBeenCalledTimes(2);
        vi.useRealTimers();
    });
});
