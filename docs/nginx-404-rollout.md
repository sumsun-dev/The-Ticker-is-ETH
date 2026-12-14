# nginx 404 처리 + HSTS 서버 적용 절차

대상: wp-vps. 저장소 원본 `deploy/nginx-ethcollective.conf`, `deploy/ethcollective-headers.conf`.
순서가 중요하다: **새 빌드(dist/404.html 포함)가 /var/www/ethcollective 에 먼저 배포된 뒤** conf 를 적용한다. 404.html 이 없으면 404 본문이 nginx 기본 페이지로 나간다.

## 0. 사전 확인 (로컬)
```
NODE_OPTIONS=--max-old-space-size=3072 npm run build && node scripts/check-nginx-routes.mjs   # 실패 0 이어야 함
ssh wp-vps 'ls /var/www/ethcollective/404.html /var/www/ethcollective/en/404.html'            # 둘 다 있어야 함
```

## 1. 백업 + 복사
```
ssh wp-vps 'cp /etc/nginx/sites-available/ethcollective.xyz /root/ethcollective.xyz.bak-$(date +%Y%m%d) && cp /etc/nginx/snippets/ethcollective-headers.conf /root/ethcollective-headers.conf.bak-$(date +%Y%m%d)'
scp deploy/nginx-ethcollective.conf wp-vps:/etc/nginx/sites-available/ethcollective.xyz
scp deploy/ethcollective-headers.conf wp-vps:/etc/nginx/snippets/ethcollective-headers.conf
```

## 2. 검사 + 적용
```
ssh wp-vps 'nginx -t && systemctl reload nginx'
```
`nginx -t` 실패 시 reload 하지 말고 아래 되돌리기.

## 3. 확인
| 요청 | 기대 |
|---|---|
| `curl -sI https://ethcollective.xyz/` | 200, `strict-transport-security` 헤더 있음 |
| `curl -sI https://ethcollective.xyz/contents/<실제 id>` | 200 |
| `curl -sI https://ethcollective.xyz/en/eips/<번역된 번호>` | 200 |
| `curl -sI https://ethcollective.xyz/admin` , `/profile` | 200 (SPA 폴백) |
| `curl -sI https://ethcollective.xyz/zzz-not-found` | 404 (+ 본문에 noindex, 제목 「페이지를 찾을 수 없습니다」) |
| `curl -sI https://ethcollective.xyz/en/zzz-not-found` | 404 (영문 404.html) |
| `curl -sI https://ethcollective.xyz/contributors` | 301 → /team |
| `curl -sI https://ethcollective.xyz/news/abc` | 301 → /contents/abc |
| `curl -sI https://ethcollective.xyz/debates/abc` , `/en/debates` | 301 → /contents , /en/contents |
| `curl -sI 'https://ethcollective.xyz/events?date=2026-01-01'` | 200 |
| `curl -sI https://ethcollective.xyz/404.html` | 404 (internal) |

404 응답에도 보안 헤더가 붙는지 `curl -sI .../zzz-not-found` 로 본다.

## 주의
- 글 발행 직후~다음 배포(cron 10분) 사이에는 새 글의 셸이 없어 `/contents/<새 id>` 가 404 로 나온다. 예전엔 홈 셸 + SPA 로 열렸다. 발행 흐름이 즉시 그 주소로 보내면 이 구간에 404 가 보일 수 있다.
- 영어판 주소 중 영어 셸이 없고 한국어 셸이 있는 것은 한국어 셸로 나간다(200).
- `/assets/*` 의 없는 파일은 기존대로 nginx 기본 404.

## 되돌리기
```
ssh wp-vps 'cp /root/ethcollective.xyz.bak-<날짜> /etc/nginx/sites-available/ethcollective.xyz && cp /root/ethcollective-headers.conf.bak-<날짜> /etc/nginx/snippets/ethcollective-headers.conf && nginx -t && systemctl reload nginx'
```
HSTS 는 브라우저가 max-age(1년) 동안 기억하므로 헤더를 빼도 이미 방문한 브라우저에는 남는다. 적용 전 서브도메인에 http 전용 서비스가 없는지 확인할 것(includeSubDomains).
