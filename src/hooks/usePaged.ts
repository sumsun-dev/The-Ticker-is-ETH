import { useState } from 'react'

/** 처음 size 개만 보여 주고 more() 로 size 개씩 늘린다. resetKey 가 바뀌면(필터·검색) 다시 size 개 */
export function usePaged<T>(items: T[], resetKey: string, size = 50) {
  const [state, setState] = useState({ key: resetKey, count: size })
  const count = state.key === resetKey ? state.count : size
  return {
    shown: items.slice(0, count),
    remaining: Math.max(0, items.length - count),
    more: () => setState({ key: resetKey, count: count + size }),
  }
}
