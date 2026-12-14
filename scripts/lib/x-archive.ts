/**
 * 트윗 90일 보관소. data/x/YYYY-MM.jsonl, 한 줄에 트윗 하나, 파일 안은 id(statusId) 오름차순.
 * 인박스(900건 상한)는 이틀이면 밀려나므로, 주간 사실 점검은 여기서 원문을 읽는다.
 */
import * as fs from 'fs';
import * as path from 'path';
import { asArray, fullText, toIso, type Tw } from './eth-news';

export interface ArchiveRecord {
  id: string;
  author: string;
  createdAt: string;
  text: string;
  conversationId?: string;
  parentId?: string;
  replyTo?: string;
  quoted?: { id: string; author: string; text: string };
  collectedVia: string;
}

export const ARCHIVE_DAYS = 90;

/** 원본 응답(tweetsToItems 와 같은 해석)을 보관 레코드로. 답글 필터 없이 전부. */
export function toArchiveRecords(payload: unknown, screenname: string): ArchiveRecord[] {
  const p = payload as Tw | null;
  const out: ArchiveRecord[] = [];
  for (const tw of asArray<Tw>(p?.timeline ?? p?.tweets ?? p?.results)) {
    const id = String(tw.tweet_id ?? tw.id_str ?? tw.id ?? '');
    const text = fullText(tw);
    if (!id || !text) continue;
    const realAuthor = String(tw.author?.screen_name ?? tw.screen_name ?? '').trim();
    const q = tw.quoted as Tw | undefined;
    const qText = q ? fullText(q) : '';
    out.push({
      id,
      author: realAuthor && !text.startsWith('RT @') ? realAuthor : screenname,
      createdAt: toIso(tw.created_at),
      text,
      ...(tw.conversation_id ? { conversationId: String(tw.conversation_id) } : {}),
      ...(tw.in_reply_to_status_id_str ? { parentId: String(tw.in_reply_to_status_id_str) } : {}),
      ...(tw.in_reply_to_screen_name ? { replyTo: String(tw.in_reply_to_screen_name) } : {}),
      ...(q && qText ? { quoted: { id: String(q.tweet_id ?? q.id_str ?? q.id ?? ''), author: String(q.author?.screen_name ?? ''), text: qText } } : {}),
      collectedVia: screenname,
    });
  }
  return out;
}

/** statusId 로 중복 제거. 같은 id 는 incoming 이 덮어쓴다. */
export function mergeArchive(existing: ArchiveRecord[], incoming: ArchiveRecord[]): ArchiveRecord[] {
  const byId = new Map<string, ArchiveRecord>();
  for (const r of [...existing, ...incoming]) byId.set(r.id, r);
  return [...byId.values()];
}

/** today(YYYY-MM-DD) 기준 days 일보다 오래된 레코드를 버린다. */
export function pruneOld(records: ArchiveRecord[], today: string, days = ARCHIVE_DAYS): ArchiveRecord[] {
  const cutoff = Date.parse(`${today}T00:00:00Z`) - days * 86_400_000;
  return records.filter((r) => Date.parse(r.createdAt) >= cutoff);
}

const idCmp = (a: string, b: string): number => {
  try {
    const d = BigInt(a) - BigInt(b);
    return d < 0n ? -1 : d > 0n ? 1 : 0;
  } catch {
    return a < b ? -1 : a > b ? 1 : 0;
  }
};

/** sinceIso(날짜 또는 ISO) 이후 레코드. 폴더가 없으면 []. */
export function readArchive(dir: string, sinceIso?: string): ArchiveRecord[] {
  if (!fs.existsSync(dir)) return [];
  const since = sinceIso ? Date.parse(sinceIso) : -Infinity;
  const out: ArchiveRecord[] = [];
  for (const f of fs.readdirSync(dir).filter((n) => /^\d{4}-\d{2}\.jsonl$/.test(n)).sort()) {
    for (const line of fs.readFileSync(path.join(dir, f), 'utf-8').split('\n')) {
      if (!line.trim()) continue;
      try {
        const r = JSON.parse(line) as ArchiveRecord;
        if (Date.parse(r.createdAt) >= since) out.push(r);
      } catch {
        // 깨진 줄은 건너뜀
      }
    }
  }
  return out;
}

/** 월별로 나눠 id 오름차순으로 쓴다. 레코드가 없어진 월 파일은 지운다. */
export function writeArchive(dir: string, records: ArchiveRecord[]): void {
  fs.mkdirSync(dir, { recursive: true });
  const months = new Map<string, ArchiveRecord[]>();
  for (const r of records) {
    const m = r.createdAt.slice(0, 7);
    months.set(m, [...(months.get(m) ?? []), r]);
  }
  for (const [m, rs] of months) {
    const body = rs.sort((a, b) => idCmp(a.id, b.id)).map((r) => JSON.stringify(r)).join('\n');
    fs.writeFileSync(path.join(dir, `${m}.jsonl`), `${body}\n`, 'utf-8');
  }
  for (const f of fs.readdirSync(dir)) {
    const m = /^(\d{4}-\d{2})\.jsonl$/.exec(f)?.[1];
    if (m && !months.has(m)) fs.rmSync(path.join(dir, f));
  }
}

/** 수집 한 번의 결과를 보관소에 합친다(읽기 → 병합 → 정리 → 쓰기). */
export function updateArchive(dir: string, incoming: ArchiveRecord[], today: string): number {
  const merged = pruneOld(mergeArchive(readArchive(dir), incoming), today);
  writeArchive(dir, merged);
  return merged.length;
}

/** 사실 점검용 InboxEntry 형태. */
export function toInboxEntries(
  records: ArchiveRecord[],
): { url: string; author: string; summary: string; conversationId?: string; replyTo?: string; quotedAuthor?: string }[] {
  return records.map((r) => ({
    url: `https://x.com/${r.author}/status/${r.id}`,
    author: r.author,
    summary: r.quoted ? `${r.text}\n[인용 @${r.quoted.author}: ${r.quoted.text}]` : r.text,
    ...(r.conversationId ? { conversationId: r.conversationId } : {}),
    ...(r.replyTo ? { replyTo: r.replyTo } : {}),
    ...(r.quoted?.author ? { quotedAuthor: r.quoted.author } : {}),
  }));
}
