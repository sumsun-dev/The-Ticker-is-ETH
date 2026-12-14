# 컨트리뷰터 지원서 접수

`POST /api/contributors/apply` 가 지원서를 서버 폴더에 저장하고 코어팀 텔레그램에 알린다. 관리자 화면은 `/admin/applications`. 지원서 화면은 `/contribute/apply`.

추가 항목: `sns.github` 는 핸들(`[A-Za-z0-9-]{1,39}`)이나 `github.com/<핸들>` 주소만 받아 핸들로 저장, `sns.website` 와 `sns.linkedin` 은 https 주소만(http 는 거부), `sns.linkedin` 선택(linkedin.com 주소만, `linkedin.com/...` 은 `https://` 를 붙여 저장), `referrer`(추천인) 선택 한 줄 100자, `agreePublish`(팀 페이지 공개 동의) 필수. 추천인은 관리자 화면과 코어 팀 알림에만 보이고 공개되지 않는다.

연락 항목: `sns.telegram` 필수(`@`·`https://t.me/` 는 떼고 `[A-Za-z0-9_]{5,32}`), `sns.x` 선택(`[A-Za-z0-9_]{1,15}`), `email` 선택, `sns.github`·`sns.website` 선택. 예전 `contact` 필드는 없어졌다(이전 접수 파일에는 남아 있을 수 있음).

## 서버 준비 (wp-vps)

```bash
# 1. 저장 폴더: 서비스 사용자 소유, 0700 (서비스 사용자는 systemctl cat ethcollective-api 의 User= 로 확인)
sudo systemctl cat ethcollective-api | grep -E '^User='
sudo install -d -m 0700 -o <서비스 사용자> -g <서비스 사용자> /var/lib/ethcollective/applications
ls -ld /var/lib/ethcollective/applications   # drwx------ 과 소유자 확인

# 2. /etc/ethcollective/api.env 에 변수 추가 (값은 직접 입력, 따옴표 없이 값만)
#    TELEGRAM_BOT_TOKEN   봇 토큰
#    APPLY_TELEGRAM_CHAT  알림을 받을 채팅 id (그룹은 음수)
#    (권장) APPLICATIONS_PASSWORD  지원서 관리자 API 전용 비밀번호. 있으면 지원서 API 는 이것만 받는다(없으면 PUBLISH_PASSWORD).
#                                  관리자 화면 /admin/applications 도 이 값으로 로그인한다. 개인정보를 보는 화면이라 분리를 권장
#    (선택) APPLY_DIR     저장 폴더. 기본 /var/lib/ethcollective/applications
#    (선택) APPLY_DAILY_MAX  하루 접수 상한(UTC 날짜 기준). 기본 50, 넘으면 503
# 둘 중 하나라도 없으면 알림만 건너뛰고 저장은 계속된다.

# 3. 새 번들 배포 후 재시작
sudo systemctl restart ethcollective-api
sudo systemctl status ethcollective-api --no-pager
```

`deploy/ethcollective-api.service` 는 `ProtectSystem=strict` + `ReadWritePaths=/var/lib/ethcollective` + `ProtectHome=yes` + `PrivateTmp=yes` + `UMask=0077` 로 샌드박스한다. 적용 전에 확인할 것:
- 쓰는 경로가 `/var/lib/ethcollective`(지원서, claude-home) 와 임시 폴더뿐인지. `CLAUDE_HOME`·`APPLY_DIR` 등을 api.env 에서 다른 곳으로 바꿨다면 `ReadWritePaths` 에 추가
- `claude` 실행 파일과 `CHROME_PATH`(썸네일 렌더러)가 `/home`·`/root` 아래에 있지 않은지(ProtectHome=yes 면 못 읽는다). 있으면 그 줄을 `read-only` 로 바꾸거나 경로를 옮긴다
- 반영: `sudo cp deploy/ethcollective-api.service /etc/systemd/system/ && sudo systemctl daemon-reload && sudo systemctl restart ethcollective-api`, 뒤이어 썸네일 생성 1회와 아래 확인 curl

## 확인

```bash
# 잘못된 제출은 400 (한국어 사유)
curl -s -X POST https://ethcollective.xyz/api/contributors/apply -H 'Content-Type: application/json' -d '{}'
# 관리자 목록 (비밀번호는 PUBLISH_PASSWORD)
curl -s https://ethcollective.xyz/api/admin/applications -H "Authorization: Bearer $PUBLISH_PASSWORD"
```

IP 는 nginx 가 `proxy_set_header X-Real-IP $remote_addr` 로 덮어쓴 값만 믿는다(`X-Forwarded-For` 는 위조 가능해 쓰지 않음). 제한은 3겹이다: nginx `limit_req`(분당 3회+버스트 3, `deploy/nginx-ethcollective.conf` 의 `limit_req_zone` 은 http 레벨이라 파일 맨 위), 앱 10분 3회, 하루 상한. 관리자 API 는 실패 15분 10회면 429. nginx 의 `/api/contributors/apply` 와 `/api/admin/` location 은 `client_max_body_size 3m`(앱 상한 3.5MB 보다 작아 nginx 가 먼저 413)이다. conf 를 바꾼 뒤 `sudo nginx -t && sudo systemctl reload nginx`.

## 전용 계정으로 옮기기 (www-data 대신, 권장)

개인정보 파일을 다른 서비스와 같은 계정(www-data)이 갖지 않게 한다.
1. `sudo useradd --system --no-create-home --shell /usr/sbin/nologin ethcollective-api`
2. `sudo chown -R ethcollective-api: /var/lib/ethcollective/applications` (stats·claude-home 은 서비스가 읽고 쓰므로 `sudo chown -R ethcollective-api: /var/lib/ethcollective` 로 같이 옮기고, 매일 cron(tg-subscribers·weekly-stats 업로드)이 쓰는 파일은 그 계정이 읽을 수 있는지 확인)
3. `/etc/ethcollective/api.env` 를 `sudo chown root:ethcollective-api` + `chmod 0640`
4. 유닛의 `User=www-data` 를 `User=ethcollective-api` 로 바꾸고 `daemon-reload` + `restart`
5. 확인: 위 curl 두 개, 썸네일 생성 1회, `ls -l /var/lib/ethcollective/applications`

## 수락·거절 처리

관리자 화면에서 상태를 수락 또는 거절로 바꾸면(같은 상태를 다시 누르면 제외) `decidedAt` 이 기록되고, 코어 팀 텔레그램에 메시지 2통이 간다. 1통째는 상대 대화 링크와 할 일, 2통째는 복사해 보낼 환영(축하) 또는 거절 초안이다. 검토 중·새 지원으로 되돌리면 `decidedAt` 은 지워진다. 전송 실패는 상태 변경에 영향이 없다.

보관 기준: 거절은 `decidedAt` 1년 뒤 json 과 사진을 자동 삭제한다(관리자 목록을 열 때 1시간에 한 번 정리하므로 별도 크론 없음). 수락은 활동 기록으로 보관한다.

## 개인정보

저장 파일은 0600, 폴더는 0700. 삭제 요청은 관리자 화면의 삭제 버튼(json 과 사진 모두 삭제). 로그에는 이름·연락처·토큰을 남기지 않는다.

## 팀 페이지 자동 반영

수락한 지원서 중 공개 동의(`agreePublish`)가 있는 것만 10분 안팎으로 `/team` 에 나타난다.

흐름: 관리자 화면에서 수락 → wp-vps `GET /api/contributors/accepted`(인증 없음, 읽기 전용) → gv-vps 크론이 `scripts/vps/sync-accepted-contributors.sh` 로 받아 `src/data/accepted-contributors.json` 과 `public/assets/contributors/accepted/` 를 커밋·푸시 → wp-vps 10분 배포 크론이 반영.

공개 엔드포인트가 내보내는 필드(이것만): `id`, `name`, `role`, `bio`, `social`(`x`·`github`·`website`·`linkedin`), `acceptedAt`, `image`(불리언). 이미지는 `GET /api/contributors/accepted/image?id=<id>`(수락+동의한 지원서만, 아니면 404). 텔레그램 핸들, 이메일, 관심사, 이해관계, 추천인, 연락처는 내보내지 않는다(테스트로 확인). nginx 는 기존 `location /api/` 가 그대로 프록시하므로 바꿀 것이 없다.

동기화 규칙: 이미 있는 `applicationId` 는 덮어쓰지 않으므로 json 을 사람이 고쳐도 유지된다. 이미지는 2MB 이하만 저장하고, 못 받으면 `avatarUrl` 없이 추가한다. 이름이 텔레그램 서명 집계 컨트리뷰터와 같으면(대소문자 무시) 그 항목에 사진·소개·링크·역할만 보강하고 활동 기록은 그대로 둔다. 코어팀·손으로 넣은 기여자와 이름이 겹치면 무시한다.

gv-vps 최초 준비(1회): 이 크론 전용 clone 을 따로 둔다. 스크립트가 `git reset --hard origin/main` 을 쓸 수 있고, 다른 러너(다이제스트 등)의 작업 트리와 섞이지 않게 하려는 것이다. 경로는 env `ECK_SYNC_REPO`(기본 `/home/gv/projects/eck-accepted-sync`).

```
git clone <저장소 주소> /home/gv/projects/eck-accepted-sync && cd /home/gv/projects/eck-accepted-sync && npm ci
mkdir -p /home/gv/logs
```

gv-vps 크론(1회 등록):

```
*/10 * * * * /home/gv/projects/the-ticker-is-eth/scripts/vps/sync-accepted-contributors.sh >> /home/gv/logs/accepted-contributors.log 2>&1
```

스크립트 파일은 어느 clone 에 있어도 되지만, 일하는 곳은 항상 `ECK_SYNC_REPO` 의 clone 이다(전용 clone 에서 `git pull` 한 최신 스크립트를 크론이 부르도록 경로를 그 clone 안으로 잡아도 된다).

동의 철회·거절 전환 처리: 공개 엔드포인트는 수락+동의 건만 내보내므로, 지원서를 거절·검토 중으로 되돌리거나 삭제하면 다음 동기화에서 그 항목과 사진이 `accepted-contributors.json` 에서 지워진다(엔드포인트에는 최대 60초 캐시가 있다). 응답이 완전히 비어 있는데 기존 항목이 있으면 서버 데이터 유실로 보고 아무것도 지우지 않고 경고만 남긴다. 그 경우 정말 전부 철회된 것이면 json 과 사진을 직접 지운다. 이미 배포된 사이트에서는 다음 10분 배포 때 사라진다.

실패 시 확인: `tail -n 50 /home/gv/logs/accepted-contributors.log`.
- `[WARN] invalid item skipped`: 원격 항목이 검증(id 형식, 길이, https 링크, 핸들 형식)에 어긋나 건너뜀. 지원서 json 을 확인
- `remote list is empty ... not deleting`: 응답이 비었는데 기존 항목이 있음. 서버 폴더 유실이 아닌지 확인
- `list fetch failed: <코드>`: wp-vps API 가 죽었거나 경로가 다름. `curl -s https://ethcollective.xyz/api/contributors/accepted`
- `[SKIP] 다른 실행 중`: 앞 실행이 아직 도는 중(정상)
- `push 실패, 커밋을 버렸습니다`: main 이 그 사이 움직였거나 푸시 권한 문제. 다음 실행이 다시 시도
- rebase 충돌: `git status` 로 gv-vps 저장소의 미커밋·중간 상태 확인

로컬 시험: `ACCEPTED_URL=<주소> ACCEPTED_OUT_DIR=<임시폴더> npx tsx scripts/sync-accepted-contributors.ts` (저장소 파일을 바꾸지 않는다).

## 멤버 관리

관리자 화면 `/admin/team`(왼쪽 메뉴 「멤버 관리」)에서 코어팀과 컨트리뷰터의 소개·역할·사진·링크·주요 활동을 고치고, 멤버를 추가하거나 숨기거나 삭제합니다. 비밀번호는 지원서 화면과 같습니다.

- 저장 방식: 고친 내용은 `src/data/team-overrides.json` 에 원본과 다른 필드만 남깁니다. 저장하면 서버가 GitHub main 에 커밋하고(`GITHUB_PAT`), 올린 사진은 `public/assets/team/custom/` 에 커밋합니다. 원천 데이터(`team-core.json`, 텔레그램 집계, 수락자)는 건드리지 않습니다.
- 가리기와 삭제의 차이: 가리기는 「가린 사람」으로 옮겨 두는 것이라 [보이기]로 바로 되돌립니다. 삭제는 관리자가 추가한 멤버면 완전히 지우고, 그 밖의 멤버(코어·수동·텔레그램·수락자)는 원천 데이터가 다시 만들어 내므로 영구히 가림 처리하며 「삭제됨」에서 복구할 수 있습니다. 둘 다 팀 페이지, 상세 페이지, 홈 아바타, SEO 페이지·사이트맵에서 빠집니다.
- 반영 시간: 저장 직후 관리자 화면에는 바로 보이고, 사이트에는 10분 안팎(배포 주기)에 반영됩니다. 다른 곳에서 먼저 저장했다면 409 로 막히니 새로고침 후 다시 시도합니다.
- 영어판: 관리자에서 고친 문구는 번역되지 않아 `/en` 에서도 한국어로 보입니다.
