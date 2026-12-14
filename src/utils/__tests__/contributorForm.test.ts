import { describe, it, expect } from 'vitest';
import { validateContributorForm, toggleConflict, buildPayload, type ContributorFormState } from '../contributorForm';

const ok: ContributorFormState = {
    name: '홍길동', email: '', bio: '이더리움 리서치를 오래 해 왔습니다. 번역도 합니다.', role: '', 
    sns: { x: '', telegram: '@hong_eth', github: '', website: '', linkedin: '' }, interests: 'L2', referrer: '', tracks: ['research'],
    conflictTypes: ['none'], conflictDetail: '', agreePolicy: true, agreePrivacy: true, agreePublish: true,
};

describe('validateContributorForm', () => {
    it('should pass a valid form', () => expect(validateContributorForm(ok)).toEqual({}));
    it('should require telegram', () => expect(validateContributorForm({ ...ok, sns: { ...ok.sns, telegram: ' ' } }).telegram).toBe(true));
    it('should reject bad telegram format', () => expect(validateContributorForm({ ...ok, sns: { ...ok.sns, telegram: 'ab!' } }).telegram).toBe(true));
    it('should accept t.me url and validate x', () => {
        expect(validateContributorForm({ ...ok, sns: { ...ok.sns, telegram: 'https://t.me/hong_eth', x: 'https://x.com/hong' } })).toEqual({});
        expect(validateContributorForm({ ...ok, sns: { ...ok.sns, x: 'a b' } }).x).toBe(true);
    });
    it('should validate optional email', () => {
        expect(validateContributorForm({ ...ok, email: 'hong@example.com' })).toEqual({});
        expect(validateContributorForm({ ...ok, email: 'nope' }).email).toBe(true);
    });
    it('should require detail unless none', () => {
        expect(validateContributorForm({ ...ok, conflictTypes: ['token'] }).conflictDetail).toBe(true);
        expect(validateContributorForm({ ...ok, conflictTypes: ['token'], conflictDetail: 'ETH 보유' })).toEqual({});
    });
    it('should reject none mixed with others', () => expect(validateContributorForm({ ...ok, conflictTypes: ['none', 'paid'] }).conflictTypes).toBe(true));
    it('should reject short bio and missing agreements', () => {
        const e = validateContributorForm({ ...ok, bio: '짧음', agreePolicy: false, agreePrivacy: false });
        expect(e.bio && e.agreePolicy && e.agreePrivacy).toBe(true);
    });
    it('should accept github handle or github.com address only', () => {
        for (const g of ['hong-dev', '@hong', 'github.com/hong', 'https://github.com/hong/']) expect(validateContributorForm({ ...ok, sns: { ...ok.sns, github: g } }).github).toBeUndefined();
        for (const g of ['https://evil.com/hong', 'github.com/a/b', 'a b', 'a'.repeat(40)]) expect(validateContributorForm({ ...ok, sns: { ...ok.sns, github: g } }).github).toBe(true);
    });
    it('should require publish agreement', () => expect(validateContributorForm({ ...ok, agreePublish: false }).agreePublish).toBe(true));
    it('should reject referrer over 100 chars or with newline', () => {
        expect(validateContributorForm({ ...ok, referrer: 'a'.repeat(101) }).referrer).toBe(true);
        expect(validateContributorForm({ ...ok, referrer: 'a\nb' }).referrer).toBe(true);
        expect(validateContributorForm({ ...ok, referrer: '김철수' })).toEqual({});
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
        expect(p.sns).toEqual({ telegram: 'hong_eth' });
        expect(p.conflicts.detail).toBe('');
        expect(p.website_hp).toBe('');
        expect(p).not.toHaveProperty('referrer');
        expect(p.agreePublish).toBe(true);
    });
    it('should normalize github to a handle', () => {
        expect(buildPayload({ ...ok, sns: { ...ok.sns, github: ' https://github.com/hong/ ' } }).sns.github).toBe('hong');
    });
    it('should include trimmed linkedin and referrer', () => {
        const p = buildPayload({ ...ok, referrer: ' 김철수 ', sns: { ...ok.sns, linkedin: ' linkedin.com/in/h ' } });
        expect(p.sns.linkedin).toBe('linkedin.com/in/h');
        expect(p.referrer).toBe('김철수');
    });
    it('should normalize handles and include email', () => {
        const p = buildPayload({ ...ok, email: ' a@b.co ', sns: { ...ok.sns, telegram: 'https://t.me/hong_eth', x: '@hong' } });
        expect(p.sns).toEqual({ telegram: 'hong_eth', x: 'hong' });
        expect(p.email).toBe('a@b.co');
    });
});
