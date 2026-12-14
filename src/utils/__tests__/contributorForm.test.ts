import { describe, it, expect } from 'vitest';
import { validateContributorForm, toggleConflict, buildPayload, type ContributorFormState } from '../contributorForm';

const ok: ContributorFormState = {
    name: '홍길동', contact: '@hong', bio: '이더리움 리서치를 오래 해 왔습니다. 번역도 합니다.', role: '', 
    sns: { x: '', telegram: '@hong', github: '', website: '' }, interests: 'L2', tracks: ['research'],
    conflictTypes: ['none'], conflictDetail: '', agreePolicy: true, agreePrivacy: true,
};

describe('validateContributorForm', () => {
    it('should pass a valid form', () => expect(validateContributorForm(ok)).toEqual({}));
    it('should require at least one sns', () => expect(validateContributorForm({ ...ok, sns: { x: '', telegram: ' ', github: '', website: '' } }).sns).toBe(true));
    it('should require detail unless none', () => {
        expect(validateContributorForm({ ...ok, conflictTypes: ['token'] }).conflictDetail).toBe(true);
        expect(validateContributorForm({ ...ok, conflictTypes: ['token'], conflictDetail: 'ETH 보유' })).toEqual({});
    });
    it('should reject none mixed with others', () => expect(validateContributorForm({ ...ok, conflictTypes: ['none', 'paid'] }).conflictTypes).toBe(true));
    it('should reject short bio and missing agreements', () => {
        const e = validateContributorForm({ ...ok, bio: '짧음', agreePolicy: false, agreePrivacy: false });
        expect(e.bio && e.agreePolicy && e.agreePrivacy).toBe(true);
    });
});

describe('toggleConflict', () => {
    it('should make none exclusive', () => {
        expect(toggleConflict(['project'], 'none')).toEqual(['none']);
        expect(toggleConflict(['none'], 'paid')).toEqual(['paid']);
        expect(toggleConflict(['paid'], 'paid')).toEqual([]);
    });
});

describe('buildPayload', () => {
    it('should drop empty sns and detail for none', () => {
        const p = buildPayload({ ...ok, conflictDetail: 'x' });
        expect(p.sns).toEqual({ telegram: '@hong' });
        expect(p.conflicts.detail).toBe('');
        expect(p.website_hp).toBe('');
    });
});
