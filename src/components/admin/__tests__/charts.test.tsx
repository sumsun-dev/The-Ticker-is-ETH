import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Delta } from '../ui';
import { Scatter, Sparkline, type ScatterPoint } from '../charts';

const pt = (key: string, date: string, value: number): ScatterPoint => ({ key, date, value, color: '#000', title: key });

describe('Scatter', () => {
    it('잘못된 날짜의 점은 걸러 내고 나머지를 그린다', () => {
        const { container } = render(<Scatter points={[pt('a', '2026-01-01', 10), pt('b', 'not-a-date', 5), pt('c', '2026-01-10', 20)]} unit="회" />);
        expect(container.querySelectorAll('circle')).toHaveLength(2);
    });
    it('점이 한 개면 안내만 보인다', () => {
        render(<Scatter points={[pt('a', '2026-01-01', 10)]} unit="회" />);
        expect(screen.getByText('점이 너무 적습니다')).toBeInTheDocument();
    });
    it('잘못된 날짜가 섞여 한 점만 남아도 깨지지 않는다', () => {
        render(<Scatter points={[pt('a', '2026-01-01', 10), pt('b', 'x', 5)]} unit="회" />);
        expect(screen.getByText('점이 너무 적습니다')).toBeInTheDocument();
    });
    it('값이 모두 0이어도 깨지지 않는다', () => {
        const { container } = render(<Scatter points={[pt('a', '2026-01-01', 0), pt('b', '2026-01-05', 0)]} unit="회" />);
        expect(container.querySelectorAll('circle')).toHaveLength(2);
    });
});

describe('Sparkline·Delta', () => {
    it('점이 부족하면 기록 부족, 값이 모두 같으면 변화 없음', () => {
        const { rerender } = render(<Sparkline values={[1, null, 2]} color="#000" label="x" />);
        expect(screen.getByText('기록 부족')).toBeInTheDocument();
        rerender(<Sparkline values={[5, 5, 5, 5]} color="#000" label="x" />);
        expect(screen.getByText('변화 없음')).toBeInTheDocument();
        rerender(<Sparkline values={[1, 2, 3]} color="#000" label="x" />);
        expect(screen.getByRole('img', { name: 'x' })).toBeInTheDocument();
    });
    it('0이 아닌 변화가 반올림으로 0이 되면 <1%', () => {
        const { rerender } = render(<Delta cur={1002} prev={1000} />);
        expect(screen.getByText(/<1%/)).toBeInTheDocument();
        rerender(<Delta cur={1000} prev={1000} />);
        expect(screen.getByText(/^0%/)).toBeInTheDocument();
        rerender(<Delta cur={1100} prev={1000} />);
        expect(screen.getByText(/\+10%/)).toBeInTheDocument();
    });
});
