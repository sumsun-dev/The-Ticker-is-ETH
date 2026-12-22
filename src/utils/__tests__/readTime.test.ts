import { describe, it, expect } from 'vitest'
import { parseReadMinutes } from '../readTime'

describe('parseReadMinutes', () => {
  it('문자열에서 숫자만 뽑는다', () => {
    expect(parseReadMinutes('15 min')).toBe(15)
    expect(parseReadMinutes('3분')).toBe(3)
    expect(parseReadMinutes(7)).toBe(7)
  })
  it('없거나 0이면 1', () => {
    expect(parseReadMinutes('')).toBe(1)
    expect(parseReadMinutes(undefined)).toBe(1)
    expect(parseReadMinutes('0 min')).toBe(1)
  })
})
