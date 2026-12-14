import { describe, expect, it } from 'vitest';
import { extractEipNumbers, extractJson } from '../lib/text-utils';
import { avatarLarge } from '../lib/x-api';

describe('text-utils', () => {
  it('should extract EIP numbers in order without duplicates', () => {
    expect(extractEipNumbers('EIP-8141 vs eip 8130, ERC-4337 and EIP-8141 again')).toEqual([8141, 8130, 4337]);
  });
  it('should extract JSON from a fenced response', () => {
    expect(extractJson('```json\n{"a": []}\n```')).toEqual({ a: [] });
    expect(() => extractJson('no json')).toThrow();
  });
  it('should upgrade twitter avatar size', () => {
    expect(avatarLarge('https://pbs.twimg.com/profile_images/1/a_normal.jpg')).toBe('https://pbs.twimg.com/profile_images/1/a_400x400.jpg');
  });
});
