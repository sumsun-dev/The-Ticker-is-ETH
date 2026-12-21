import { describe, it, expect } from 'vitest'
import { seoDescription, seoTitle } from '../seoText'

describe('seoDescription', () => {
  it('이모지·불릿·공백을 정리한다', () => {
    expect(seoDescription('✔️  첫 줄입니다.\n▪️ 둘째 줄')).toBe('첫 줄입니다. 둘째 줄')
  })
  it('155자 넘으면 문장 경계에서 자른다', () => {
    const s = `${'가'.repeat(100)}. ${'나'.repeat(100)}.`
    const r = seoDescription(s)
    expect(r).toBe(`${'가'.repeat(100)}.`)
  })
  it('경계가 없으면 말줄임', () => {
    const r = seoDescription('가'.repeat(300))
    expect(Array.from(r).length).toBeLessThanOrEqual(155)
    expect(r.endsWith('…')).toBe(true)
  })
  it('80자 미만이면 hint 를 덧붙인다', () => {
    expect(seoDescription('짧은 설명', '더 보기.')).toBe('짧은 설명. 더 보기.')
    expect(seoDescription('', '더 보기.')).toBe('더 보기.')
  })
  it('제목에서 이모지 제거', () => {
    expect(seoTitle('✔️ 제목')).toBe('제목')
  })
})
