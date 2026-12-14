import type { VercelRequest, VercelResponse } from '@vercel/node';
import { readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { applyDir, EXT_TYPE, ID_RE, requireAdmin, STATUSES } from '../_lib/applications.js';

const file = (id: string, ext: string) => path.join(applyDir(), `${id}.${ext}`);
const idOf = (v: unknown): string | null => (typeof v === 'string' && ID_RE.test(v) ? v : null);
const readJson = async (id: string) => JSON.parse(await readFile(file(id, 'json'), 'utf-8')) as Record<string, unknown>;

/** GET 목록: 최신순, 이미지 파일명은 빼고 hasImage만 */
export default async function list(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  let names: string[] = [];
  try {
    names = await readdir(applyDir());
  } catch {
    // 폴더가 아직 없으면 빈 목록
  }
  const ids = names.filter((n) => n.endsWith('.json') && ID_RE.test(n.slice(0, -5))).map((n) => n.slice(0, -5)).sort().reverse();
  const items: unknown[] = [];
  for (const id of ids) {
    try {
      const { image, ...rest } = await readJson(id);
      items.push({ ...rest, hasImage: !!image });
    } catch {
      // 깨진 파일은 건너뜀
    }
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).json({ items });
}

export async function statusHandler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const { id: rawId, status } = (req.body ?? {}) as { id?: unknown; status?: unknown };
  const id = idOf(rawId);
  if (!id || !STATUSES.includes(status as (typeof STATUSES)[number])) return res.status(400).json({ error: 'Invalid id or status' });
  try {
    const rec = await readJson(id);
    await writeFile(file(id, 'json'), JSON.stringify({ ...rec, status }, null, 2), { mode: 0o600 });
    return res.status(200).json({ success: true });
  } catch {
    return res.status(404).json({ error: 'Not found' });
  }
}

export async function deleteHandler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const id = idOf((req.body as { id?: unknown } | undefined)?.id);
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  try {
    await unlink(file(id, 'json'));
  } catch {
    return res.status(404).json({ error: 'Not found' });
  }
  for (const ext of Object.keys(EXT_TYPE)) await unlink(file(id, ext)).catch(() => undefined);
  return res.status(200).json({ success: true });
}

export async function imageHandler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  if (!requireAdmin(req, res)) return;
  const id = idOf(new URL(req.url ?? '', 'http://localhost').searchParams.get('id'));
  if (!id) return res.status(400).json({ error: 'Invalid id' });
  try {
    const ext = String((await readJson(id)).image ?? '').split('.')[1] as keyof typeof EXT_TYPE;
    if (!Object.hasOwn(EXT_TYPE, ext)) return res.status(404).json({ error: 'Not found' });
    const buf = await readFile(file(id, ext));
    res.setHeader('Content-Type', EXT_TYPE[ext]);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).end(buf);
  } catch {
    return res.status(404).json({ error: 'Not found' });
  }
}
