/**
 * 이더리움 다이제스트 생성기 — Claude Code 헤드리스 모드. 크론은 매일 돌지만 DIGEST_INTERVAL_DAYS 주기로만 발행.
 * eth-news-inbox.json의 신규 수집분을 `claude -p`(구독 인증, API 키 불필요)로
 * 한국어 편집 콘텐츠로 재작성해 src/data/eth-digests.json에 프리펜드한다.
 *
 * 실행 환경: claude CLI가 로그인된 곳(VPS 크론 또는 로컬). GH Actions에서는 돌지 않는다.
 * 편집 원칙: 원문 문장 복사 금지(재작성 요약 + 원문 링크), 사실 전달, 과장 금지.
 *
 * 2단계 생성 (2026-09-08, 오너 지시): 인박스를 통째로 넣지 않고
 *   1) 브리핑: 수집 항목을 주제별로 정리·요약한 편집자용 브리핑을 먼저 만들고 (긴 글 전문까지 읽는다)
 *   2) 집필: 그 브리핑으로 다이제스트를 쓴다.
 * env: DIGEST_MODEL(기본 sonnet) · DIGEST_BRIEF_MODEL(기본 sonnet) · DIGEST_DRY_RUN=1(브리핑만 만들어 출력하고 저장하지 않음)
 */
import { runClaude } from './lib/claude';
import { humanizeTexts, normalizeTerms } from './lib/humanize';
import { factcheckDigest } from './lib/digest-factcheck';
import { readArchive, toInboxEntries } from './lib/x-archive';
import { z } from 'zod';
import * as fs from 'fs';
import * as path from 'path';
import { briefBlock, detectDebates, findMultiVoiceItems, isDigestDue, type NewsItem } from './lib/eth-news';

const INBOX = path.resolve(process.cwd(), 'src/data/eth-news-inbox.json');
const OUTPUT = path.resolve(process.cwd(), 'src/data/eth-digests.json');
// 발행 주기(일). 구독자 피로감 때문에 3일로 조정(2026-09-06). 수동 강제 실행은 DIGEST_INTERVAL_DAYS=0.
const DIGEST_INTERVAL_DAYS = Number(process.env.DIGEST_INTERVAL_DAYS ?? 3);
// 하루 약 400건 × 주기 (2026-12 실측). 예전 120건 기준이면 인박스 최신순 앞 360건만 남아 3일 창 중 앞쪽 하루 남짓이 빠졌다.
// 브리핑은 BRIEF_CHUNK_CHARS 로 나눠 부르므로 늘어나는 건 호출 수(1 → 2~3회)다
const MAX_INPUT_ITEMS = 400 * Math.max(1, DIGEST_INTERVAL_DAYS);
const KEEP_DIGESTS = 30;
const DIGEST_MODEL = process.env.DIGEST_MODEL ?? 'sonnet';
const BRIEF_MODEL = process.env.DIGEST_BRIEF_MODEL ?? DIGEST_MODEL;
/** 브리핑 입력에서 항목당 본문 상한과 한 번의 호출에 넣는 총량 (넘으면 나눠서 호출) */
const BRIEF_ITEM_CHARS = 3000; // 긴 글(note tweet)이 잘리지 않게. 총량이 커지면 청크로 나뉜다
const BRIEF_CHUNK_CHARS = 140_000;

const BRIEF_PROMPT = `당신은 ECK(Ethereum Collective Korea) 리서치 데스크의 정리 담당입니다.
아래는 최근 며칠간 수집된 이더리움 관련 원자료(트위터, 리서치 포럼, 공식 블로그, 커뮤니티)입니다. 편집자가 다이제스트를 쓰기 전에 읽을 브리핑을 만드세요. 편집자는 이 브리핑만 보고 글을 쓰므로, 판단에 필요한 사실과 발언을 빠뜨리지 않는 것이 가장 중요합니다.

정리 규칙:
- 같은 사건·같은 주제의 항목은 하나로 묶습니다. 단순 리트윗, 홍보, 인사, 잡담, 가격·시세만 다루는 항목은 뺍니다. 코인니스(tg:) 항목은 뺍니다.
- 묶음마다: 제목 한 줄, 무슨 일이 있었는지 사실 위주 요약 2~4문장, 누가 어떤 입장을 냈는지(핸들과 소속이 보이면 함께), 핵심 발언은 원문 문장을 그대로 인용, 날짜, 관련 URL 전부.
- 서로 다른 인물이 같은 쟁점에 상반된 입장을 낸 경우는 "논쟁 후보"로 따로 표시하고 각 인물의 논거를 정리합니다. 스레드 설전(같은 대화에서 오간 것)은 시간순으로 적습니다.
- 긴 글은 앞부분만이 아니라 끝까지 읽고 결론과 조건까지 요약합니다. 숫자, EIP 번호, 고유명사는 원문 그대로 둡니다.
- 해석이나 전망을 보태지 않습니다. 사실과 발언만 정리합니다.
- source가 forkcast인 항목은 코어 개발자 콜(ACDE, ACDC, ACDT, 브레이크아웃)의 공식 기록입니다. "## 코어 개발자 콜" 섹션에 콜별로 핵심 결정(EIP 번호와 포크, 상태 변경을 원문 그대로), 일정, 액션 아이템, 영상 URL을 정리합니다. 요약하면서 결정을 빼먹지 않습니다.

출력은 마크다운. 구조:
## 코어 개발자 콜
### (콜 이름과 날짜)
- 결정: ...
- 일정·진행: ...
- URL: ...
## 논쟁 후보
### (쟁점)
- 참여: ...
- 전개: ...
- URL: ...
## 주제별 정리
### (주제 제목)
- 요약: ...
- 발언: @핸들(소속): "원문 인용" (날짜, URL)
- URL: ...`;

const DigestSchema = z.object({
  title: z.string(),
  shortTitle: z.string(),
  subTitle: z.string(),
  intro: z.string(),
  sections: z.array(
    z.object({
      heading: z.string(),
      items: z.array(
        z.object({
          title: z.string(),
          summary: z.string(),
          why: z.string(),
          url: z.string(),
          // 인용·근거로 쓴 원문 URL 전부 (첫째는 url). 모델이 6개를 넘기면 검사 단계에서 자른다
          sources: z.array(z.string()).optional(),
          source: z.string(),
          date: z.string(),
        }),
      ),
    }),
  ),
});

export type Digest = z.infer<typeof DigestSchema> & {
  date: string;
  telegramMessageId?: number;
  coverImage?: string;
  coverWebp?: string;
  /** DM 검수 미리보기 발송 시각 — 중복 발송 방지 */
  previewedAt?: string;
};

const EDITOR_PROMPT = `당신은 ECK(Ethereum Collective Korea)의 시니어 리서치 에디터입니다.
독자는 이더리움 생태계를 진지하게 따라가는 한국어 사용자(리서처·빌더·투자자)입니다.
당신의 일은 뉴스 나열이 아니라 **의미 파악과 인사이트 도출**입니다 — 개별 소식들을 연결해
"이 기간 무엇이 달라졌고, 어디로 향하는가"를 독자가 스스로 조사하지 않아도 알게 만드세요.
아래 정리된 브리핑으로 한국어 다이제스트를 작성하세요. 이 다이제스트는 ${DIGEST_INTERVAL_DAYS}일 주기로 발행되며, 지난 ${DIGEST_INTERVAL_DAYS}일간의 소식을 한 호에 다룹니다.

이더리움 관련성 (최우선 게이트):
- 이더리움 생태계와 직접 관련된 것만 싣습니다: L1 프로토콜·리서치, L2, EF, 클라이언트, 스테이킹,
  이더리움 위의 디파이·RWA·표준(EIP/ERC), ETH 시장.
- 제외: 비트코인 전용(하드웨어 지갑 펌웨어 포함), 타 체인 전용(솔라나·NEAR 등), 일반 거래소 사건,
  AI·매크로 등 비이더리움 주제. 수집 계정이 다뤘더라도 이더리움과 무관하면 버립니다.
- 예외: 비이더리움 사건이라도 이더리움에 실질 영향이 있으면, 그 영향을 중심으로만 서술합니다.

편집 원칙:
- 모든 요약은 한국어로 재작성합니다. 원문 문장을 그대로 복사하지 않습니다.
- 사실만 전달하고 과장·투자 조언을 하지 않습니다. 수치·발언은 출처를 명시합니다.
- 전문 용어는 정확하게: 통용되는 한국어 표기를 쓰고, 처음 등장하는 핵심 용어는 원어를 병기합니다.
- 인명은 통용되는 한글 표기가 확실할 때만 한글로 쓰고, 조금이라도 불확실하면 영문 그대로 씁니다.
  어색한 음차(예: 잘못된 철자 조합)를 만들어내지 않습니다.
- 대시(—) 구두점과 이모지는 쓰지 않습니다. 한국어에서 잘 쓰지 않는 표기이므로 쉼표나
  완결된 문장으로 자연스럽게 풀어 씁니다 (타이틀 포함).
- 기술 맥락을 붙입니다: 관련 EIP·업그레이드·선행 논의와 연결해 "무엇이 어디서 이어지는 이야기인지"를 보여줍니다.
- 트윗은 해당 인물의 발언·발표로 처리하고, 확인되지 않은 주장은 "~라는 제보/주장" 형태로 씁니다.
- 항목 머리의 @작성자가 그 글의 작성자입니다. 다른 사람 글로 바꿔 쓰지 않고, url은 항목에 적힌 URL을 그대로 씁니다.
  답글의 conversation(원글) id로 원글 주소를 만들지 않습니다. 원글 내용이 브리핑에 없으면 답글 단 사람의 의견으로만 서술합니다.
- 한 항목에 여러 사람의 발언을 인용하지 마세요. 항목에는 url이 하나뿐이고 이후 처리는 그 url만 따라가므로,
  한 항목에 3인 설전을 담고 url을 발제자 것만 달면 나머지 두 사람의 발언은 통째로 사라집니다.
  설전은 쟁점 항목 하나로 요약하되, 그중 독립적으로 주목할 발언은 "주요 발언" 섹션에
  그 발언 자체의 url을 단 항목으로 따로 싣습니다.
- 소스 우선순위: 트위터(X)와 포럼(ethresear.ch, Ethereum Magicians, EF Blog)을 우선합니다.
  코인니스(tg:) 항목은 싣지 않습니다.
- 가격·시세 내용은 최대한 자제합니다: 등락률·가격 전망·단순 시세 뉴스는 싣지 않습니다.
  시장 소식은 구조적 사건(ETF·기관·규제·대형 프로토콜 자금 흐름)만 다루고, 그때도 가격 수치
  나열이 아니라 생태계 함의 중심으로 서술합니다.
- r/ethereum의 Daily General Discussion 같은 정기 스레드는 제외합니다.

설전·담론 다루기:
- 입력에 "감지된 대화 클러스터"가 있으면 같은 스레드에서 여러 인물이 직접 주고받은 설전입니다.
  클러스터가 없어도, 서로 다른 인물들이 같은 쟁점에 각자 입장을 낸 경우는 "주요 발언" 섹션에서 같은 주제로 이웃하게 싣습니다.
- 항목마다 누가 어떤 논거로 어떤 입장인지를 전개 순서대로 압축하고, why에 그 쟁점이 생태계에 갖는 함의를 적습니다.
- 단순 홍보·잡담·인사 교환은 싣지 않습니다. 쟁점이 분명한 것만.

인사이트 도출 (이 다이제스트의 존재 이유):
- 첫 섹션은 반드시 "이번 호 인사이트" — 개별 소식이 아니라 **여러 소식과 최근 흐름을 연결해
  도출한 해석** 2~3개를 담습니다. 각 인사이트:
  - title: 여러 소식에서 읽히는 변화를 주어와 서술어가 분명한 평이한 문장 하나로 (예: "가스리밋은 단계적으로 꾸준히 올리는 방식으로 자리 잡았다")
  - summary: 그 해석의 근거와 논리 3~5문장 — 어떤 소식들이 어떻게 연결되는지, 무엇이 달라지는지,
    앞으로 무엇을 지켜봐야 하는지
  - why: 이 해석이 틀렸다면/맞았다면 무엇이 걸려 있는지 한 문장
  - url: 가장 대표적인 근거 소식 링크
- "최근 다이제스트가 다룬 소식" 목록은 중복 방지용이자 **흐름 연결 재료**입니다 — 이전 호의 논의가
  이번 호에서 어떻게 이어지고 있는지 추적하세요.
- 항목 요약도 마찬가지: "무엇이 일어났나"에서 멈추지 말고 "그래서 무엇이 달라지나"까지 씁니다.

제목 문체 (title·shortTitle·subTitle과 모든 항목 title에 적용):
- 사실을 평이하게 씁니다. 누가 무엇을 했는지, 무엇이 바뀌었는지가 바로 읽혀야 합니다.
- 은유·의인화를 쓰지 않습니다 (예: "달리는", "전진하는", "궤도에 오른", "재점화된", "승격되다", "공방").
- 번역투를 피합니다. 사물 주어 + "더 이상 ~않는다" 구조, "~발(發)" 같은 신문 약어를 쓰지 않습니다.
- "A가 아니라 B", "A와 B 사이", "~인가?" 수사 질문, 쉼표로 두 토막을 이어 붙인 제목을 쓰지 않습니다.
- 약어는 처음 나올 때 풀어 씁니다 (예: CFI는 "포함 검토", DFI는 "포함 제외").
- 끝맺음을 섹션 안에서 통일합니다. 항목 title은 명사형 또는 "~다" 중 하나로 맞추고, "~들어오다" 같은 사전형 어미는 쓰지 않습니다.

구성:
- title: 그날의 핵심 의미를 담은 한국어 헤드라인 (한 문장, 낚시성 금지)
- shortTitle: 커버 이미지용 짧은 헤드라인, 공백 포함 16자 이내, 한 줄, 핵심 사실을 평이하게 (예: "실행 증명 개발은 계속된다")
- subTitle: 커버용 한 줄 부제 — 타이틀을 보완하는 30자 이내 문장 (그날의 의미를 담담하게)
- intro: 3~5문장 — 그날의 소식들을 관통하는 흐름과 의미를 세우는 에디터 칼럼
- sections는 독자가 구분별로 골라 보는 탭입니다. 아래 순서·이름을 그대로 쓰고, 해당 항목이 없으면 생략:
  1. "이번 호 인사이트" (필수)
  2. "코어 개발자 콜" — 브리핑에 코어 개발자 콜 기록이 있을 때만. 콜마다 항목 하나: title은 콜 이름과 날짜, summary는 핵심 결정(EIP 번호·포크·상태 변경 그대로)과 일정, why는 그 결정이 로드맵에 갖는 의미, url은 Forkcast 콜 페이지, source는 Forkcast
  3. "프로토콜 업데이트" — 스펙·하드포크·클라이언트·EF 공지 등 프로토콜 레벨 변화 (콜 결정과 중복되는 내용은 콜 섹션에만)
  4. "포럼 제안" — 새 EIP/ERC/리서치 제안 (Ethereum Magicians, ethresear.ch)
  5. "주요 발언" — 핵심 인사의 주목할 발언·글, 설전·상반된 입장의 담론 포함
  6. "생태계 · 보안"
  7. "시장 브리핑" — 구조적 시장 이벤트만 (가격 시황·등락 중심 항목 금지, 없는 날은 생략)
  8. "그 밖의 소식"
- 뉴스 항목은 인사이트를 뒷받침하는 근거 자료입니다. 의미 있는 소식은 빠짐없이 담되(짧은 항목 적극
  활용), 개수를 채우기 위한 나열은 하지 않습니다.
- 각 뉴스 항목:
  - title: 한국어 헤드라인
  - summary: 주요 항목은 3~4문장(사실 + 기술 맥락 + 구체적 수치 + 달라지는 것), "그 밖의 소식"은 1~2문장
  - why: "왜 중요한가" 한 문장 — 이더리움 생태계 관점의 함의 (투자 조언 금지)
  - url, source 라벨(예: ethresear.ch, EF Blog, @handle), date(YYYY-MM-DD)
  - sources: 항목에 인용·근거로 쓴 원문 URL 을 모두 담은 배열(1~6개, 첫째는 url 과 같음). 브리핑에 없는 URL 은 쓰지 않습니다
- 중요도 순으로 배치: 프로토콜 변화 > 보안 > 생태계 > 시장.

응답은 아래 형태의 JSON 하나만 출력하세요. 코드펜스·설명 없이 JSON만:
{"title": "...", "shortTitle": "...", "subTitle": "...", "intro": "...", "sections": [{"heading": "...", "items": [{"title": "...", "summary": "...", "why": "...", "url": "...", "sources": ["..."], "source": "...", "date": "YYYY-MM-DD"}]}]}`;

function todayKst(): string {
  return process.env.DIGEST_DATE ?? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
}


/** 헤드리스 응답에서 JSON만 추출 (혹시 붙은 코드펜스 제거) */
/** im-not-ai 룰북으로 문장만 윤문한다. url·출처·날짜·섹션 구조는 그대로. shortTitle은 커버 한도(16자)를 넘으면 원문을 쓴다 */
const SHORT_TITLE_MAX = 16;
function humanizeDigest(d: z.infer<typeof DigestSchema>): z.infer<typeof DigestSchema> {
  const items = d.sections.flatMap((s) => s.items);
  const texts = [d.title, d.subTitle, d.intro, d.shortTitle, ...items.flatMap((i) => [i.title, i.summary, i.why])];
  const out = humanizeTexts(texts, '이더리움 뉴스 다이제스트(에디터 칼럼과 항목 요약)', (p) => runClaude(p, DIGEST_MODEL));
  let k = 4;
  return {
    ...d,
    title: out[0],
    subTitle: out[1],
    intro: out[2],
    shortTitle: out[3].length <= SHORT_TITLE_MAX ? out[3] : d.shortTitle,
    sections: d.sections.map((s) => ({ ...s, items: s.items.map((i) => ({ ...i, title: out[k++], summary: out[k++], why: out[k++] })) })),
  };
}

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('no JSON object in response');
  return JSON.parse(trimmed.slice(start, end + 1));
}

async function main() {
  const inbox = JSON.parse(fs.readFileSync(INBOX, 'utf-8')) as { items: NewsItem[] };
  const existing = fs.existsSync(OUTPUT)
    ? (JSON.parse(fs.readFileSync(OUTPUT, 'utf-8')) as { digests: Digest[] })
    : { digests: [] };

  const today = todayKst();
  if (existing.digests.some((d) => d.date === today)) {
    console.log(`[SKIP] digest for ${today} already exists`);
    return;
  }
  const lastDate = existing.digests[0]?.date;
  if (!isDigestDue(lastDate, today, DIGEST_INTERVAL_DAYS)) {
    console.log(`[SKIP] last digest ${lastDate} — next one is due ${DIGEST_INTERVAL_DAYS} days after it`);
    return;
  }

  // 마지막 다이제스트 이후(없으면 36시간) 신규 아이템만, RT·정기 스레드 제외
  const cutoff = lastDate
    ? new Date(`${lastDate}T00:00:00+09:00`).getTime()
    : Date.now() - 36 * 3_600_000;
  // 코어 개발자 콜 기록(forkcast)은 수집이 한 회차 늦어도 다음 호에 실리도록 최근 7일까지 허용 (2026-09-09 ACDT #95 누락). 재탕은 아래 coveredUrls가 막는다
  const callCutoff = Math.min(cutoff, Date.now() - 7 * 86_400_000);
  // 최근 3개 호가 이미 다룬 URL은 후보에서 제외 (재탕 방지 1차 — 기계적)
  const recentDigests = existing.digests.slice(0, 3);
  const coveredUrls = new Set(recentDigests.flatMap((d) => d.sections.flatMap((s) => s.items.map((it) => it.url))));
  const candidates = inbox.items
    .filter((item) => new Date(item.publishedAt).getTime() >= (item.source === 'forkcast' ? callCutoff : cutoff))
    .filter((item) => !coveredUrls.has(item.url))
    .filter((item) => !item.summary.startsWith('RT @'))
    .filter((item) => !item.title.startsWith('Daily General Discussion'))
    .slice(0, MAX_INPUT_ITEMS);

  if (candidates.length < 3) {
    console.log(`[SKIP] only ${candidates.length} new items — not enough for a digest`);
    return;
  }

  // 스레드 설전 클러스터는 별도 블록으로, 나머지는 평면 목록으로 전달
  const debates = detectDebates(candidates);
  const debateItemIds = new Set(debates.flatMap((d) => d.items.map((item) => item.id)));
  const flatItems = candidates.filter((item) => !debateItemIds.has(item.id));

  // 1단계: 브리핑. 항목 본문을 넉넉히(1,500자) 넣고, 총량이 크면 나눠서 호출한다.
  const itemBlock = (item: NewsItem) => briefBlock(item, BRIEF_ITEM_CHARS);
  const debateBlocks = debates
    .slice(0, 12)
    .map((d, i) => `### 스레드 설전 ${i + 1} — 참여: ${d.participants.map((p) => `@${p}`).join(', ')}\n${d.items.map(itemBlock).join('\n\n')}`);
  const flatBlocks = flatItems.map(itemBlock);
  const chunks: string[] = [];
  let buf = debateBlocks.length ? `## 스레드 설전 클러스터\n\n${debateBlocks.join('\n\n')}\n\n## 개별 항목\n\n` : '## 개별 항목\n\n';
  for (const block of flatBlocks) {
    if (buf.length + block.length > BRIEF_CHUNK_CHARS) {
      chunks.push(buf);
      buf = '## 개별 항목 (이어서)\n\n';
    }
    buf += block + '\n\n';
  }
  chunks.push(buf);

  console.log(`Briefing ${candidates.length} items in ${chunks.length} chunk(s) (${BRIEF_MODEL})...`);
  const briefs = chunks.map((chunk, i) => runClaude(`${BRIEF_PROMPT}\n\n오늘 날짜: ${today}\n\n수집 원자료 (${i + 1}/${chunks.length}):\n\n${chunk}`, BRIEF_MODEL));
  const brief = briefs.join('\n\n---\n\n');
  if (process.env.DIGEST_DRY_RUN) {
    console.log(brief);
    return;
  }

  // 재탕 방지 2차 — 최근 호가 다룬 제목을 알려주고 같은 사건 반복 금지 (새 전개는 '업데이트'로)
  const coveredLines = recentDigests
    .flatMap((d) => d.sections.flatMap((s) => s.items.map((it) => `- [${d.date}] ${it.title}`)))
    .join('\n');

  // 2단계: 집필. 편집자는 브리핑만 본다.
  const prompt =
    `${EDITOR_PROMPT}\n\n오늘 날짜: ${today}${lastDate ? ` (이번 호 범위: ${lastDate} 이후 ~ ${today})` : ''}\n\n` +
    (coveredLines
      ? `최근 다이제스트가 이미 다룬 소식 (같은 사건은 다시 싣지 마세요. 의미 있는 새 전개가 있을 때만 '업데이트' 성격으로 짧게):\n${coveredLines}\n\n`
      : '') +
    `정리된 브리핑 (원자료를 주제별로 정리한 것입니다. 인용과 URL은 여기 있는 것만 쓰세요):\n\n${brief}`;

  console.log(`Generating digest for ${today} from ${candidates.length} items (${DIGEST_MODEL})...`);
  const result = runClaude(prompt, DIGEST_MODEL);

  let parsed = normalizeTerms(humanizeDigest(DigestSchema.parse(extractJson(result))));
  // 생성 모델과 별개인 사실 검사: 문장을 인용 원문과 대조해 오귀속·입장 뒤집힘을 고치거나 뺀다 (DIGEST_CHECK=0 이면 건너뜀)
  if (process.env.DIGEST_CHECK !== '0') {
    const checkModel = process.env.DIGEST_CHECK_MODEL ?? 'sonnet';
    console.log(`Fact-checking digest (${checkModel})...`);
    // 콜 일정: "목요일 콜"을 "12월 11일 ACDE"로 지어 쓴 것을 잡는 근거 (2026-12-13 호, 실제는 12-10 ACDC #193)
    const callsFile = path.resolve(process.cwd(), 'src/data/eth-calls.json');
    const calls = fs.existsSync(callsFile) ? ((JSON.parse(fs.readFileSync(callsFile, 'utf-8')) as { calls?: { date: string; title: string; series?: string; number?: number }[] }).calls ?? []) : [];
    // 트윗 저장소의 답글 상대·인용 정보까지 보태 sources 의 핸들 귀속을 대조한다. 이번 호 브리핑 입력(후보+저장소)에 없는 sources URL 은 빠진다
    const archived = toInboxEntries(readArchive(path.resolve(process.cwd(), 'data/x'), new Date(cutoff - 86_400_000).toISOString()));
    const checked = factcheckDigest(parsed, [...inbox.items, ...archived], (p) => runClaude(p, checkModel), calls, {
      known: [...candidates.map((c) => c.url), ...archived.map((a) => a.url)],
      today,
    });
    parsed = checked.digest;
    const reportFile = path.resolve(process.cwd(), '.cache/digest-factcheck.txt');
    if (checked.report.length > 0) {
      fs.mkdirSync(path.dirname(reportFile), { recursive: true });
      fs.writeFileSync(reportFile, `${today}\n${checked.report.join('\n')}\n`, 'utf-8');
      console.log(`[FACTCHECK]\n${checked.report.join('\n')}`);
    } else {
      fs.rmSync(reportFile, { force: true });
    }
  }
  const digest: Digest = { date: today, ...parsed };
  // 한 항목이 여러 사람을 인용하면 url은 하나뿐이라 나머지 발언이 이후 처리에 도달하지 못한다.
  // 자동으로 쪼개지 않고 경고만 남겨, 프롬프트 규칙이 지켜지는지 로그로 본다
  for (const { where, title, url, quotes } of findMultiVoiceItems(digest)) {
    console.warn(`[WARN] 다화자 항목 (${where}) "${title}" — 인용 ${quotes.length}건에 url 1개 (${url})`);
    for (const quote of quotes) console.warn(`         · ${quote}`);
  }
  const digests = [digest, ...existing.digests].slice(0, KEEP_DIGESTS);
  fs.writeFileSync(OUTPUT, JSON.stringify({ digests }, null, 2), 'utf-8');
  console.log(`Written digest "${digest.title}" (${digest.sections.length} sections) to ${OUTPUT}`);
}

main().catch((error) => {
  console.warn('[WARN] generate-eth-digest failed:', error instanceof Error ? error.message : error);
  process.exit(0);
});
