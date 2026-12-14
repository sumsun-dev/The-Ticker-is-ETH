// VPS용 단일 API 서버 — api/ 아래 핸들러들(Vercel 함수 형식의 (req, res) 시그니처)를 node:http로 그대로 서빙.
// Vercel 배포는 2026-09-09 폐기. @vercel/node는 타입(VercelRequest/Response)만 쓰는 devDependency로 남겨 둔다.
// 빌드: npx esbuild server/index.ts --bundle --platform=node --target=node20 --format=esm --outfile=dist-server/api.mjs
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import verifyHandler from '../api/auth/verify.js';
import publishHandler from '../api/research/publish.js';
import deleteHandler from '../api/research/delete.js';
import statsHandler from '../api/admin/stats.js';
import thumbnailHandler from '../api/research/thumbnail.js';
import applyHandler from '../api/contributors/apply.js';
import acceptedHandler from '../api/contributors/accepted.js';
import applicationsList, { statusHandler, deleteHandler as applicationDeleteHandler, imageHandler } from '../api/admin/applications.js';
import teamHandler, { avatarHandler as teamAvatar } from '../api/admin/team.js';

const PORT = Number(process.env.PORT) || 3001;
const MAX_BODY_BYTES = 2 * 1024 * 1024; // publish content 최대 200k자 + JSON 오버헤드 여유
const BODY_LIMITS: Record<string, number> = { '/api/contributors/apply': 3.5 * 1024 * 1024, '/api/admin/team/avatar': 3.5 * 1024 * 1024 }; // 사진 2MB 의 base64 + 여유

type Handler = (req: VercelRequest, res: VercelResponse) => unknown;

const routes: Record<string, Handler> = {
  '/api/auth/verify': verifyHandler as Handler,
  '/api/research/publish': publishHandler as Handler,
  '/api/research/delete': deleteHandler as Handler,
  '/api/admin/stats': statsHandler as Handler,
  '/api/research/thumbnail': thumbnailHandler as Handler,
  '/api/contributors/apply': applyHandler as Handler,
  '/api/contributors/accepted': acceptedHandler as Handler,
  '/api/contributors/accepted/image': acceptedHandler as Handler,
  '/api/admin/applications': applicationsList as Handler,
  '/api/admin/applications/status': statusHandler as Handler,
  '/api/admin/applications/delete': applicationDeleteHandler as Handler,
  '/api/admin/applications/image': imageHandler as Handler,
  '/api/admin/team': teamHandler as Handler,
  '/api/admin/team/avatar': teamAvatar as Handler,
};

function readBody(req: IncomingMessage, limit: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= limit) chunks.push(chunk); // 넘으면 버리고 끝까지 읽어 413 응답이 전달되게 한다(destroy 하면 연결이 끊겨 응답이 안 감)
    });
    req.on('end', () => {
      if (size > limit) return reject(new Error('Payload too large'));
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf-8')));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

// Vercel 핸들러가 기대하는 req.body / res.status().json() 만 얹어주는 최소 shim
function toVercelRes(res: ServerResponse): VercelResponse {
  const v = res as VercelResponse;
  v.status = (code: number) => {
    res.statusCode = code;
    return v;
  };
  v.json = (obj: unknown) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(obj));
    return v;
  };
  return v;
}

const server = createServer(async (req, res) => {
  const url = (req.url ?? '').split('?')[0];
  const handler = routes[url];
  const vres = toVercelRes(res);

  if (!handler) {
    return vres.status(404).json({ error: 'Not found' });
  }

  try {
    const vreq = req as VercelRequest;
    vreq.body = await readBody(req, BODY_LIMITS[url] ?? MAX_BODY_BYTES);
    await handler(vreq, vres);
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Bad request';
    if (msg === 'Payload too large') return vres.status(413).json({ success: false, error: msg });
    if (msg === 'Invalid JSON') return vres.status(400).json({ success: false, error: msg });
    console.error('[SERVER ERROR]', error);
    if (!res.headersSent) vres.status(500).json({ error: 'Internal server error' });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.error(`[ethcollective-api] listening on 127.0.0.1:${PORT}`);
});
