import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { toArchiveRecords, mergeArchive, pruneOld, readArchive, writeArchive, toInboxEntries, type ArchiveRecord } from '../lib/x-archive';

const rec = (id: string, createdAt: string, extra: Partial<ArchiveRecord> = {}): ArchiveRecord => ({
  id,
  author: 'a',
  createdAt,
  text: `t${id}`,
  collectedVia: 'a',
  ...extra,
});

describe('toArchiveRecords', () => {
  const payload = {
    timeline: [
      {
        tweet_id: '100',
        text: 'hello https://t.co/x',
        entities: { urls: [{ url: 'https://t.co/x', expanded_url: 'https://ex.com' }] },
        created_at: 'Mon Dec 07 10:00:00 +0000 2026',
        author: { screen_name: 'real' },
        conversation_id: '99',
        in_reply_to_status_id_str: '99',
        in_reply_to_screen_name: 'other',
        quoted: { tweet_id: '50', text: 'orig', author: { screen_name: 'q' } },
      },
      { tweet_id: '101', text: 'plain', created_at: 'Mon Dec 07 11:00:00 +0000 2026' },
      { text: 'no id' },
    ],
  };

  it('maps fields, expands links and keeps the quote separate from text', () => {
    const [r] = toArchiveRecords(payload, 'acct');
    expect(r).toEqual({
      id: '100',
      author: 'real',
      createdAt: '2026-12-07T10:00:00.000Z',
      text: 'hello https://ex.com',
      conversationId: '99',
      parentId: '99',
      replyTo: 'other',
      quoted: { id: '50', author: 'q', text: 'orig' },
      collectedVia: 'acct',
    });
  });

  it('falls back to the collecting account as author and skips id-less tweets', () => {
    const rs = toArchiveRecords(payload, 'acct');
    expect(rs).toHaveLength(2);
    expect(rs[1].author).toBe('acct');
    expect(rs[1]).not.toHaveProperty('quoted');
  });

  it('returns [] for junk payloads', () => {
    expect(toArchiveRecords(null, 'a')).toEqual([]);
  });
});

describe('mergeArchive', () => {
  it('dedupes by statusId across collecting accounts', () => {
    const out = mergeArchive([rec('1', '2026-12-01T00:00:00Z', { collectedVia: 'x' })], [rec('1', '2026-12-01T00:00:00Z', { collectedVia: 'y' }), rec('2', '2026-12-02T00:00:00Z')]);
    expect(out.map((r) => r.id).sort()).toEqual(['1', '2']);
  });

  it('overwrites an existing id with the incoming value', () => {
    const out = mergeArchive([rec('1', '2026-12-01T00:00:00Z', { text: 'old' })], [rec('1', '2026-12-01T00:00:00Z', { text: 'new' })]);
    expect(out).toHaveLength(1);
    expect(out[0].text).toBe('new');
  });
});

describe('pruneOld', () => {
  it('drops records older than 90 days from today', () => {
    const out = pruneOld([rec('1', '2026-09-14T00:00:00Z'), rec('2', '2026-09-15T00:00:00Z')], '2026-12-14');
    expect(out.map((r) => r.id)).toEqual(['2']);
  });
});

describe('archive files', () => {
  let dir: string;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'xarch-'));
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('splits by month across the 12-31/01-01 boundary and sorts ids ascending inside a file', () => {
    writeArchive(dir, [rec('30', '2027-01-01T00:00:00Z'), rec('20', '2026-12-31T23:59:59Z'), rec('9', '2026-12-31T00:00:00Z'), rec('100', '2026-12-30T00:00:00Z')]);
    expect(fs.readdirSync(dir).sort()).toEqual(['2026-12.jsonl', '2027-01.jsonl']);
    const ids = fs.readFileSync(path.join(dir, '2026-12.jsonl'), 'utf-8').trim().split('\n').map((l) => JSON.parse(l).id);
    // 숫자 크기순(statusId 는 길이가 같지 않을 수 있다)
    expect(ids).toEqual(['9', '20', '100']);
  });

  it('deletes month files that no longer hold records', () => {
    writeArchive(dir, [rec('1', '2026-09-20T00:00:00Z'), rec('2', '2026-12-01T00:00:00Z')]);
    expect(fs.readdirSync(dir)).toHaveLength(2);
    writeArchive(dir, [rec('2', '2026-12-01T00:00:00Z')]);
    expect(fs.readdirSync(dir)).toEqual(['2026-12.jsonl']);
  });

  it('readArchive filters by since and returns [] for a missing dir', () => {
    writeArchive(dir, [rec('1', '2026-11-30T23:00:00Z'), rec('2', '2026-12-08T00:00:00Z')]);
    expect(readArchive(dir, '2026-12-07').map((r) => r.id)).toEqual(['2']);
    expect(readArchive(dir)).toHaveLength(2);
    expect(readArchive(path.join(dir, 'nope'))).toEqual([]);
  });
});

describe('toInboxEntries', () => {
  it('builds url and summary with a quote suffix', () => {
    const [a, b] = toInboxEntries([
      rec('5', '2026-12-01T00:00:00Z', { author: 'vitalik', text: 'hi', conversationId: 'c1', quoted: { id: '4', author: 'x', text: 'orig' } }),
      rec('6', '2026-12-01T00:00:00Z', { author: 'bob', text: 'yo' }),
    ]);
    expect(a).toEqual({ url: 'https://x.com/vitalik/status/5', author: 'vitalik', summary: 'hi\n[인용 @x: orig]', conversationId: 'c1', quotedAuthor: 'x' });
    expect(b).toEqual({ url: 'https://x.com/bob/status/6', author: 'bob', summary: 'yo' });
  });
});
