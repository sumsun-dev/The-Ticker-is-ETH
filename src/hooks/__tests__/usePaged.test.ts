import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { usePaged } from '../usePaged'

const items = Array.from({ length: 120 }, (_, i) => i)

describe('usePaged', () => {
  it('처음 50개, 더 보기로 50개씩, 남은 개수를 준다', () => {
    const { result } = renderHook(() => usePaged(items, 'a'))
    expect(result.current.shown).toHaveLength(50)
    expect(result.current.remaining).toBe(70)
    act(() => result.current.more())
    expect(result.current.shown).toHaveLength(100)
    act(() => result.current.more())
    expect(result.current.shown).toHaveLength(120)
    expect(result.current.remaining).toBe(0)
  })

  it('필터 키가 바뀌면 다시 50개', () => {
    const { result, rerender } = renderHook(({ k }) => usePaged(items, k), { initialProps: { k: 'a' } })
    act(() => result.current.more())
    expect(result.current.shown).toHaveLength(100)
    rerender({ k: 'b' })
    expect(result.current.shown).toHaveLength(50)
  })
})
