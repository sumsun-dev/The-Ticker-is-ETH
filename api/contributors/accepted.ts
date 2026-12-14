import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { applyDir, EXT_TYPE, ID_RE } from '../_lib/applications.js';

interface Rec {
  id?: string;
  name?: string;
  role?: string;
  bio?: string;
  status?: string;
  agreePublish?: unknown;
  decidedAt?: string;
  createdAt?: string;
  image?: string | null;
  sns?: { x?: string; github?: string; website?: string; linkedin?: string };
}

const isPublic = (r: Rec) => r.status === 'accepted' && r.agreePublish === true;

async function readRec(dir: string, id: string): Promise<Rec | null> {
  try {
    const r = JSON.parse(await readFile(path.join(dir, `${id}.json`), 'utf-8')) as Rec;
    return isPublic(r) ? r : null;
  } catch {
    return null; // 깨진 파일은 건너뜀
  }
}

// ponytail: 60초 메모리 캐시(재시작 시 초기화). 공개 엔드포인트라 요청마다 폴더를 훑지 않게 한다. 철회·거절은 최대 60초 늦게 반영
const TTL_MS = 60_000;
let cache: { dir: string; at: number; items: unknown[] } | null = null;
/** 테스트용: 캐시 비우기 */
export const resetAcceptedCache = () => {
  cache = null;
};

/** 공개 동의한 수락자만, 공개 항목만 내보낸다(텔레그램·이메일·관심사·이해관계·추천인 등은 꺼내지 않는다) */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const dir = applyDir();
  const url = new URL(req.url ?? '/', 'http://x');

  if (url.pathname.endsWith('/image')) {
    const id = url.searchParams.get('id') ?? '';
    const rec = ID_RE.test(id) ? await readRec(dir, id) : null;
    const ext = String(rec?.image ?? '').split('.')[1] as keyof typeof EXT_TYPE;
    if (!rec || !(ext in EXT_TYPE) || rec.image !== `${id}.${ext}`) return res.status(404).json({ error: 'Not found' });
    try {
      const buf = await readFile(path.join(dir, rec.image));
      res.setHeader('Content-Type', EXT_TYPE[ext]);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=300');
      res.end(buf);
      return;
    } catch {
      return res.status(404).json({ error: 'Not found' });
    }
  }

  if (cache && cache.dir === dir && Date.now() - cache.at < TTL_MS) return res.status(200).json({ items: cache.items });
  const items = [];
  for (const f of (await readdir(dir).catch(() => [] as string[])).sort()) {
    const id = f.slice(0, -5);
    if (!f.endsWith('.json') || !ID_RE.test(id)) continue;
    const r = await readRec(dir, id);
    if (!r || typeof r.name !== 'string') continue;
    const s = r.sns ?? {};
    items.push({
      id,
      name: r.name,
      role: r.role ?? '',
      bio: r.bio ?? '',
      social: { ...(s.x && { x: s.x }), ...(s.github && { github: s.github }), ...(s.website && { website: s.website }), ...(s.linkedin && { linkedin: s.linkedin }) },
      acceptedAt: r.decidedAt ?? r.createdAt ?? '',
      image: !!r.image,
    });
  }
  cache = { dir, at: Date.now(), items };
  return res.status(200).json({ items });
}
