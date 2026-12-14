// deploy/nginx-ethcollective.conf 의 라우팅 규칙을 JS 로 흉내 내, 로컬 dist/ 에서 주소가 어떻게 풀리는지 검사한다.
// 실행: NODE_OPTIONS=--max-old-space-size=3072 npm run build  (dist 가 없거나 오래됐을 때) → node scripts/check-nginx-routes.mjs
// 검사: (a) sitemap.xml·sitemap-en.xml 의 모든 주소가 파일로 풀린다 (b) SPA 전용 주소는 /index.html 로 폴백
//       (c) 없는 주소는 404 (d) 리다이렉트 라우트는 301 (e) dist/404.html·dist/en/404.html 이 noindex
// conf 를 고치면 아래 resolve() 도 같이 고칠 것 (conf 를 파싱하지 않고 손으로 옮겨 둠: ponytail).
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const isFile = (p) => existsSync(join(DIST, p)) && statSync(join(DIST, p)).isFile();
const isDir = (p) => existsSync(join(DIST, p)) && statSync(join(DIST, p)).isDirectory();

const SPA = /^(\/en)?\/(admin|admin\/stats|admin\/write|admin\/applications|admin\/team|contribute\/apply|profile)\/?$/;
const REDIRECTS = [
    [/^(\/en)?\/contributors\/?$/, (m) => `${m[1] ?? ''}/team`],
    [/^(\/en)?\/research\/?$/, (m) => `${m[1] ?? ''}/contents`],
    [/^(\/en)?\/(research|contents)\/write\/?$/, (m) => `${m[1] ?? ''}/admin/write`],
    [/^(\/en)?\/contents\/videos\/?$/, (m) => `${m[1] ?? ''}/contents?category=Video`],
    [/^(\/en)?\/(research|news)\/([^/]+)\/?$/, (m) => `${m[1] ?? ''}/contents/${m[3]}`],
    [/^(\/en)?\/debates(\/.*)?$/, (m) => `${m[1] ?? ''}/contents`],
];

// try_files $uri $uri/index.html [$1/index.html] 흉내. $uri 가 / 로 끝나면 디렉터리 검사
const tryFiles = (uri, extra = []) => {
    if (uri.endsWith('/') ? isDir(uri) && isFile(`${uri}index.html`) : isFile(uri)) return { status: 200, file: uri };
    if (isFile(`${uri}/index.html`)) return { status: 200, file: `${uri}/index.html` };
    for (const e of extra) if (isFile(e)) return { status: 200, file: e, fallback: true };
    return { status: 404 };
};

export function resolve(rawPath) {
    const uri = decodeURIComponent(rawPath.split(/[?#]/)[0]); // 쿼리는 $uri 에 안 들어간다
    if (uri === '/404.html' || uri === '/en/404.html') return { status: 404 }; // internal
    if (SPA.test(uri)) return isFile('index.html') ? { status: 200, file: '/index.html', spa: true } : { status: 404 };
    for (const [re, to] of REDIRECTS) {
        const m = uri.match(re);
        if (m) return { status: 301, to: to(m) };
    }
    const en = uri.match(/^\/en(\/.*)$/);
    if (en) return tryFiles(uri, [`${en[1]}/index.html`]);
    if (uri.startsWith('/api/')) return { status: 200, proxy: true };
    if (uri.startsWith('/assets/')) return isFile(uri) ? { status: 200, file: uri } : { status: 404 };
    return tryFiles(uri);
}

const fails = [];
const expect = (label, got, want) => {
    const ok = got.status === want.status && (want.to === undefined || got.to === want.to) && (!want.spa || got.spa);
    if (!ok) fails.push(`${label}: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`);
};

if (!isFile('index.html') || !isFile('sitemap.xml')) {
    console.error('dist/ 가 없습니다. NODE_OPTIONS=--max-old-space-size=3072 npm run build 먼저.');
    process.exit(2);
}

// (a) sitemap 전 주소. 영어 sitemap 은 영어 셸 자체로 풀려야 한다(한국어 셸 폴백이면 실패)
let sitemapCount = 0;
for (const f of ['sitemap.xml', 'sitemap-en.xml']) {
    const urls = [...readFileSync(join(DIST, f), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
    for (const p of urls) {
        const r = resolve(p);
        if (r.status !== 200 || r.fallback) fails.push(`${f} ${p}: ${JSON.stringify(r)}`);
    }
    sitemapCount += urls.length;
    console.log(`${f}: ${urls.length} urls`);
}

// (b)(c)(d) 고정 사례
const cases = [
    ['/admin', { status: 200, spa: true }], ['/admin/', { status: 200, spa: true }], ['/admin/stats', { status: 200, spa: true }],
    ['/admin/write', { status: 200, spa: true }], ['/admin/applications', { status: 200, spa: true }], ['/admin/team', { status: 200, spa: true }], ['/profile', { status: 200, spa: true }], ['/en/admin', { status: 200, spa: true }],
    ['/en/profile', { status: 200, spa: true }], ['/admin?x=1', { status: 200, spa: true }],
    ['/admin/zzz', { status: 404 }], ['/zzz-not-found', { status: 404 }], ['/en/zzz-not-found', { status: 404 }],
    ['/about/zzz', { status: 404 }], ['/404.html', { status: 404 }], ['/eips/99999999', { status: 404 }],
    ['/', { status: 200 }], ['/about', { status: 200 }], ['/about/', { status: 200 }], ['/contribute', { status: 200 }], ['/en/contribute', { status: 200 }], ['/contribute/apply', { status: 200 }], ['/en/contribute/apply', { status: 200 }], ['/en', { status: 200 }], ['/en/', { status: 200 }],
    ['/contents?category=Video', { status: 200 }], ['/events?date=2026-01-01', { status: 200 }],
    ['/contributors', { status: 301, to: '/team' }], ['/research', { status: 301, to: '/contents' }],
    ['/research/write', { status: 301, to: '/admin/write' }], ['/contents/write', { status: 301, to: '/admin/write' }],
    ['/contents/videos', { status: 301, to: '/contents?category=Video' }], ['/news/abc', { status: 301, to: '/contents/abc' }],
    ['/research/abc', { status: 301, to: '/contents/abc' }], ['/en/contributors', { status: 301, to: '/en/team' }],
    ['/news', { status: 200 }],
    ['/debates', { status: 301, to: '/contents' }], ['/debates/abc', { status: 301, to: '/contents' }],
    ['/en/debates', { status: 301, to: '/en/contents' }], ['/en/debates/abc', { status: 301, to: '/en/contents' }],
];
for (const [p, want] of cases) expect(p, resolve(p), want);

// (e) 404 셸
for (const f of ['404.html', 'en/404.html']) {
    if (!isFile(f)) fails.push(`dist/${f} 없음`);
    else if (!/<meta name="robots" content="noindex"/.test(readFileSync(join(DIST, f), 'utf8'))) fails.push(`dist/${f} noindex 없음`);
}

console.log(`검사한 주소: sitemap ${sitemapCount} + 고정 사례 ${cases.length} + 404 셸 2`);
if (fails.length) {
    console.error(`실패 ${fails.length}건`);
    for (const x of fails.slice(0, 50)) console.error(' -', x);
    process.exit(1);
}
console.log('실패 0');
