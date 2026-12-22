import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import AdminShell from '../AdminShell';
import { renderWithProviders } from '../../../test/helpers/render';

describe('AdminShell', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('본문 건너뛰기 링크가 main 으로 포커스를 옮긴다', () => {
        renderWithProviders(<AdminShell>내용</AdminShell>);
        fireEvent.click(screen.getByRole('link', { name: '본문으로 건너뛰기' }));
        expect(screen.getByRole('main')).toHaveFocus();
    });

    it('로그아웃은 저장된 비밀번호와 표시를 지운다', () => {
        sessionStorage.setItem('publishKey', 'a');
        sessionStorage.setItem('applicationsKey', 'b');
        localStorage.setItem('isAdmin', 'true');
        renderWithProviders(<AdminShell>내용</AdminShell>);
        fireEvent.click(screen.getAllByRole('button', { name: '로그아웃' })[0]);
        expect(sessionStorage.getItem('publishKey')).toBeNull();
        expect(sessionStorage.getItem('applicationsKey')).toBeNull();
        expect(localStorage.getItem('isAdmin')).toBeNull();
    });
});
