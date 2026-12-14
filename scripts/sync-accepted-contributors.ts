/**
 * 수락된 컨트리뷰터 동기화: wp-vps 공개 엔드포인트(/api/contributors/accepted)를 기준으로
 * src/data/accepted-contributors.json 에 아직 없는 applicationId 를 추가하고 프로필 사진을 저장한다.
 * 이미 있는 항목은 덮어쓰지 않는다(사람이 고친 내용 보존). 응답에서 빠진 항목(동의 철회·거절 전환)은 사진과 함께 지운다.
 * 단, 응답이 비어 있는데 기존 항목이 있으면 서버 데이터 유실로 보고 지우지 않는다.
 * 원격 응답은 믿지 않고 항목마다 다시 검증한다. env: ACCEPTED_URL, ACCEPTED_OUT_DIR(테스트용, 기본 cwd)
 */
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

export interface AcceptedItem {
  id: string;
  name: string;
  role: string;
  bio: string;
  social: { x?: string; github?: string; website?: string; linkedin?: string };
  acceptedAt: string;
  image: boolean;
}

export interface AcceptedEntry {
  applicationId: string;
  id: string;
  name: string;
  role: string;
  bio: string;
  social: { twitter?: string; github?: string; website?: string; linkedin?: string };
  avatarUrl?: string;
  acceptedAt: string;
}

const MAX_LIST_BYTES = 1024 * 1024;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const TYPE_EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const AVATAR_DIR = 'public/assets/contributors/accepted';
// api/_lib/applications.ts 의 ID_RE 와 같아야 한다(그 파일을 import 하면 서버 모듈이 딸려 와서 복사)
const ID_RE = /^\d{8}-\d{6}-[0-9a-f]{8}$/;

/** 이름에서 영문·숫자·하이픈 slug. 한글 등으로 비면 applicationId 뒤 8자리 */
export function slugOf(name: string, applicationId: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || applicationId.slice(-8);
}

const url = (v: string, base: string) => (/^https?:\/\//i.test(v) ? v : `${base}${v}`);

/** 지원서 한 건 → 데이터 항목. taken 은 이미 쓰인 id 집합(겹치면 applicationId 뒤 8자리를 붙인다) */
export function toEntry(item: AcceptedItem, taken: Set<string>, avatarUrl?: string): AcceptedEntry {
  let id = `c-${slugOf(item.name, item.id)}`;
  if (taken.has(id)) id = `${id}-${item.id.slice(-8)}`;
  taken.add(id);
  const s = item.social ?? {};
  return {
    applicationId: item.id,
    id,
    name: item.name,
    role: item.role.trim() || 'Contributor',
    bio: item.bio,
    social: {
      ...(s.x && { twitter: `https://x.com/${s.x}` }),
      ...(s.github && { github: url(s.github, 'https://github.com/') }),
      ...(s.website && { website: s.website }),
      ...(s.linkedin && { linkedin: s.linkedin }),
    },
    ...(avatarUrl && { avatarUrl }),
    acceptedAt: item.acceptedAt,
  };
}

const str = (v: unknown, max: number, oneLine = false): v is string =>
  typeof v === 'string' && v.length <= max && (!oneLine || !/[\r\n]/.test(v));

function httpsUrl(v: unknown): URL | null {
  if (!str(v, 200, true)) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' ? u : null;
  } catch {
    return null;
  }
}

/** 원격 항목 한 건 검증(상한은 api/contributors/apply.ts 와 같다). 어긋나면 null */
export function validateItem(raw: unknown): AcceptedItem | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || !ID_RE.test(r.id)) return null;
  if (!str(r.name, 50, true) || !r.name.trim()) return null;
  if (!str(r.role, 200, true) || !str(r.bio, 1000) || !r.bio.trim()) return null;
  if (!str(r.acceptedAt, 40) || !Number.isFinite(Date.parse(r.acceptedAt))) return null;
  const s = typeof r.social === 'object' && r.social !== null ? (r.social as Record<string, unknown>) : {};
  const social: AcceptedItem['social'] = {};
  if (s.x !== undefined) {
    if (typeof s.x !== 'string' || !/^[A-Za-z0-9_]{1,15}$/.test(s.x)) return null;
    social.x = s.x;
  }
  if (s.github !== undefined) {
    const h = typeof s.github === 'string' ? s.github.replace(/^(https:\/\/)?github\.com\//, '') : '';
    if (!/^[A-Za-z0-9-]{1,39}$/.test(h)) return null;
    social.github = h;
  }
  if (s.website !== undefined) {
    const u = httpsUrl(s.website);
    if (!u) return null;
    social.website = u.href;
  }
  if (s.linkedin !== undefined) {
    const u = httpsUrl(s.linkedin);
    if (!u || !/(^|\.)linkedin\.com$/i.test(u.hostname)) return null;
    social.linkedin = u.href;
  }
  return { id: r.id, name: r.name, role: r.role, bio: r.bio, social, acceptedAt: r.acceptedAt, image: r.image === true };
}

export interface Plan {
  add: AcceptedItem[];
  remove: AcceptedEntry[];
  warnings: string[];
}

/**
 * 원격 목록(검증 전)과 기존 데이터를 맞춘다. 검증에 실패한 항목은 버리고 경고(이미 있는 항목이면 지우지도 않는다).
 * 응답에 없는 기존 항목은 remove. 응답이 비었는데 기존 항목이 있으면 아무것도 지우지 않는다.
 */
export function planSync(rawItems: unknown[], existing: AcceptedEntry[]): Plan {
  const warnings: string[] = [];
  const valid: AcceptedItem[] = [];
  const present = new Set<string>();
  for (const raw of rawItems) {
    const id = (raw as { id?: unknown } | null)?.id;
    if (typeof id === 'string') present.add(id);
    const v = validateItem(raw);
    if (v) valid.push(v);
    else warnings.push(`invalid item skipped: ${typeof id === 'string' ? JSON.stringify(id.slice(0, 40)) : 'no id'}`);
  }
  const have = new Set(existing.map((e) => e.applicationId));
  const add = valid.filter((i) => !have.has(i.id));
  let remove = existing.filter((e) => !present.has(e.applicationId));
  if (remove.length && valid.length === 0) {
    warnings.push(`remote list is empty but ${existing.length} entries exist, not deleting`);
    remove = [];
  }
  return { add, remove, warnings };
}

/** 본문을 읽으면서 상한을 넘으면 중단한다(content-length 가 없거나 거짓이어도) */
async function readLimited(r: Response, limit: number): Promise<Buffer> {
  const declared = Number(r.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit) throw new Error('response too large');
  if (!r.body) return Buffer.alloc(0);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of r.body as unknown as AsyncIterable<Uint8Array>) {
    size += c.length;
    if (size > limit) {
      await r.body.cancel().catch(() => undefined);
      throw new Error('response too large');
    }
    chunks.push(Buffer.from(c));
  }
  return Buffer.concat(chunks);
}

export async function fetchList(listUrl: string): Promise<unknown[]> {
  const r = await fetch(listUrl, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`list fetch failed: ${r.status}`);
  const body = JSON.parse((await readLimited(r, MAX_LIST_BYTES)).toString('utf-8')) as { items?: unknown };
  if (!Array.isArray(body.items)) throw new Error('list response has no items array');
  return body.items;
}

/** id 는 검증을 통과한 값만 받는다 */
async function fetchImage(listUrl: string, id: string): Promise<{ buf: Buffer; ext: string } | null> {
  try {
    const r = await fetch(`${listUrl.replace(/\/$/, '')}/image?id=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(20000) });
    const ext = TYPE_EXT[(r.headers.get('content-type') ?? '').split(';')[0].trim()];
    if (!r.ok || !ext) return null;
    return { buf: await readLimited(r, MAX_IMAGE_BYTES), ext };
  } catch {
    return null; // 상한 초과·네트워크 오류는 사진 없이 추가
  }
}

function removeAvatars(out: string, applicationId: string) {
  if (!ID_RE.test(applicationId)) return; // 손으로 고친 id 로 경로를 만들지 않는다
  for (const ext of Object.values(TYPE_EXT)) fs.rmSync(path.join(out, AVATAR_DIR, `${applicationId}.${ext}`), { force: true });
}

async function main() {
  const listUrl = process.env.ACCEPTED_URL ?? 'https://ethcollective.xyz/api/contributors/accepted';
  const out = process.env.ACCEPTED_OUT_DIR ?? process.cwd();
  const file = path.join(out, 'src/data/accepted-contributors.json');
  const existing: AcceptedEntry[] = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf-8')) : [];

  const plan = planSync(await fetchList(listUrl), existing);
  for (const w of plan.warnings) console.warn(`[WARN] ${w}`);

  const gone = new Set(plan.remove.map((e) => e.applicationId));
  const taken = new Set(existing.filter((e) => !gone.has(e.applicationId)).map((e) => e.id));
  const added: AcceptedEntry[] = [];
  for (const item of plan.add) {
    let avatarUrl: string | undefined;
    const img = item.image ? await fetchImage(listUrl, item.id) : null;
    if (img) {
      fs.mkdirSync(path.join(out, AVATAR_DIR), { recursive: true });
      fs.writeFileSync(path.join(out, AVATAR_DIR, `${item.id}.${img.ext}`), img.buf);
      avatarUrl = `/assets/contributors/accepted/${item.id}.${img.ext}`;
    }
    added.push(toEntry(item, taken, avatarUrl));
  }
  for (const e of plan.remove) removeAvatars(out, e.applicationId);
  if (added.length || plan.remove.length) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify([...existing.filter((e) => !gone.has(e.applicationId)), ...added], null, 2) + '\n');
  }
  console.log(`added ${added.length}, removed ${plan.remove.length}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error('[sync-accepted] failed:', e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
