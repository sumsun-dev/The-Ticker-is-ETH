# 컨트리뷰터 지원서 접수

`POST /api/contributors/apply` 가 지원서를 서버 폴더에 저장하고 코어팀 텔레그램에 알린다. 관리자 화면은 `/admin/applications`. 지원서 화면은 `/contribute/apply`.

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
