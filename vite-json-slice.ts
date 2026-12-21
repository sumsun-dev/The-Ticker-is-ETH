import { readFile } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { localize, type Dict } from './src/utils/localize'
import type { Plugin } from 'vite'

/**
 * 큰 JSON 을 빌드할 때 줄여서 내보낸다. 원본 파일은 그대로(자동 수집기가 계속 씀).
 * - `x.json?head=N`  : 배열 앞 N개 (홈의 최신 목록용)
 * - `eth-calls.json?lite` : 콜 기록에서 발언(topics[].positions·quote)·채팅·용어·안건·액션·타깃·발언자 상세를 뺀 판. 목록·EIP·포크 화면용, 상세는 원본
 * - `eth-calls.json?home` : 홈 카드용. 정리된 주요 시리즈 최신 3건의 카드 필드만 (latestFullCalls 와 같은 기준)
 * - `news-feed.json?feed` : 본문(content) 뺀 목록용. 상세는 원본
 * - `team-enrichment.json?avatars` : 기여자 이름만 (홈 아바타)
 * - `team-enrichment.json?members` : 기여자 활동 기록(recentActivity)을 뺀 판. 목록·소개 화면용, 상세는 원본
 * - `roadmap-explainers.json?keys` : 해설이 있는 주제 slug 목록만 (로드맵 목록의 링크 표시용)
 * - `research-index.json?count` : 글 개수만 (소개 화면 숫자용)
 * - `eth-digests.json?digests` : 뉴스 목록용 (상세는 원본)
 * - `eips.json?list`·`ercs.json?list` : 해설 본문을 빼고 목록·검색에 쓰는 필드만 (상세 화면은 원본)
 * - 뒤에 `&en` : 영어판. 같은 조각에 `src/data/en/<파일>` 사전을 입힌다 (`?full&en` 은 줄이지 않은 원본의 영어판)
 */
export function sliceCalls(data: { calls: Array<Record<string, unknown> & { speakers?: unknown; topics: Array<Record<string, unknown>> }> }) {
  return {
    ...data,
    calls: data.calls.map((c) => ({
      ...c,
      chat: [],
      // 목록·EIP·포크 화면이 안 쓰는 상세용 필드 (상세는 원본). speakers 는 참석 인원수 계산에 share 만 쓴다
      glossary: [],
      agenda: [],
      actions: [],
      targets: [],
      whyItMatters: undefined,
      intro: undefined,
      speakers: Array.isArray(c.speakers) ? c.speakers.map((s: { label: string; share: number }) => ({ label: s.label, share: s.share })) : c.speakers,
      topics: c.topics.map((t) => ({ title: t.title, intro: t.intro, decision: t.decision, positions: [] })),
    })),
  }
}

// ponytail: MAIN_SERIES(src/utils/calls.ts)와 같은 값을 복제. 바꾸면 같이 고칠 것
const HOME_SERIES = ['acde', 'acdc', 'acdt']
const HOME_KEYS = ['id', 'series', 'number', 'date', 'title', 'headline', 'lead', 'summary', 'kind']

export function sliceHome(data: { calls: Array<Record<string, unknown> & { topics: unknown[]; decisions: Array<Record<string, unknown>> }> }) {
  const calls = data.calls
    .filter((c) => c.kind === 'full' && HOME_SERIES.includes(c.series as string))
    .sort((a, b) => (b.date as string).localeCompare(a.date as string))
    .slice(0, 3)
    .map((c) => ({
      ...Object.fromEntries(HOME_KEYS.filter((k) => k in c).map((k) => [k, c[k]])),
      decisions: c.decisions.map((d) => ({ label: d.label, status: d.status })),
      topics: c.topics.map(() => ({})), // 개수만 쓴다
    }))
  return { updatedAt: (data as { updatedAt?: string }).updatedAt, calls }
}

// 콘텐츠 목록용: 주간 리포트 본문(content)·updated 제외 (상세는 원본)
export function sliceFeed(data: { items: Array<Record<string, unknown>> }) {
  return { ...data, items: data.items.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'content' && k !== 'updated'))) }
}

const LIST_KEYS = ['number', 'titleKo', 'topic', 'summary', 'meta']

export function sliceList(data: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(data).map(([k, v]) => [
      k,
      Array.isArray(v) ? v.map((r: Record<string, unknown>) => Object.fromEntries(LIST_KEYS.map((key) => [key, r[key]]))) : v,
    ]),
  )
}

// 홈의 팀 아바타용: 기여자 이름만 (활동 기록 제외)
export function sliceAvatars(data: { contributors: Array<{ name: string }> }) {
  return { ...data, contributors: data.contributors.map((c) => ({ name: c.name })) }
}

// 기여자 목록용: 활동 기록(0.4MB)을 뺀다. 상세 화면은 원본을 따로 받는다
export function sliceMembers(data: { contributors: Array<Record<string, unknown>> }) {
  return { ...data, contributors: data.contributors.map((c) => Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'recentActivity'))) }
}

// 로드맵 목록용: 해설이 있는 주제 slug 만
export function sliceKeys(data: { topics: Record<string, unknown> }) {
  return { topics: Object.keys(data.topics) }
}

// 글 개수만
export function sliceCount(data: unknown[]) {
  return { count: data.length }
}

// 뉴스 첫 화면용: 최신호만 본문(sections), 지난 호는 표지 정보만. 지난 호를 고르면 원본을 받는다
export function sliceDigests(data: { digests: Array<Record<string, unknown>> }) {
  return { ...data, digests: data.digests.map((d, i) => (i === 0 ? d : { ...d, sections: [] })) }
}

// 영어 사전. 아직 없으면 빈 사전(한국어 그대로)
async function readDict(file: string, watch: (f: string) => void): Promise<Dict> {
  const dictFile = join(dirname(file), 'en', basename(file))
  watch(dictFile)
  return readFile(dictFile, 'utf8').then((s) => JSON.parse(s) as Dict, () => ({}))
}

export default function jsonSlice(): Plugin {
  const PREFIX = '\0json-slice:'
  return {
    name: 'json-slice',
    enforce: 'pre',
    async resolveId(source, importer) {
      const m = source.match(/^(.*\.json)\?((?:lite|home|feed|list|avatars|members|count|keys|digests|full|head=\d+)(?:&en)?)$/)
      if (!m) return null
      const r = await this.resolve(m[1], importer, { skipSelf: true })
      // id 에 `.json?` 이 남으면 Vite 기본 JSON 플러그인이 결과를 다시 JSON 으로 읽으려 한다
      // `#` 는 개발 서버에서 주소(/@id/...)의 조각으로 잘려 404 가 나므로 `~` 로 잇고, `&en` 도 `.en` 으로 바꾼다
      return r && `${PREFIX}${r.id.split('?')[0]}~${m[2].replace('&en', '.en')}.js`
    },
    async load(id) {
      const m = id.match(/^\0json-slice:(.*?\.json)[^~]*~(lite|home|feed|list|avatars|members|count|keys|digests|full|head=\d+)(\.en)?\.js/)
      if (!m) return null
      const [, file, q, en] = m
      this.addWatchFile(file)
      const data = JSON.parse(await readFile(file, 'utf8'))
      const sliced = q === 'lite' ? sliceCalls(data) : q === 'home' ? sliceHome(data) : q === 'feed' ? sliceFeed(data) : q === 'list' ? sliceList(data) : q === 'avatars' ? sliceAvatars(data) : q === 'members' ? sliceMembers(data) : q === 'count' ? sliceCount(data) : q === 'keys' ? sliceKeys(data) : q === 'digests' ? sliceDigests(data) : q === 'full' ? data : data.slice(0, Number(q.slice(5)))
      const out = en ? localize(sliced, await readDict(file, (f) => this.addWatchFile(f))) : sliced
      return `export default JSON.parse(${JSON.stringify(JSON.stringify(out))})`
    },
  }
}
