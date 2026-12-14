#!/usr/bin/env bash
# gv-vps 크론: 수락된 컨트리뷰터를 wp-vps API 에서 받아 저장소에 커밋·푸시한다. wp-vps 의 10분 배포 크론이 사이트에 반영.
#   crontab: */10 * * * * /home/gv/projects/the-ticker-is-eth/scripts/vps/sync-accepted-contributors.sh >> /home/gv/logs/accepted-contributors.log 2>&1
# 이 스크립트는 전용 clone(ECK_SYNC_REPO, 기본 /home/gv/projects/eck-accepted-sync)에서만 일한다. 다른 러너가 쓰는 작업 트리를
# 건드리지 않게 하려는 것이므로 reset --hard 도 이 clone 안에서만 일어난다. 스크립트 파일 자체는 어느 clone 에 있어도 된다.
# 실패해도 다른 크론에는 영향이 없다(자기 락만 쓰고, 로그에 남기고 끝낸다).
set -euo pipefail

REPO="${ECK_SYNC_REPO:-/home/gv/projects/eck-accepted-sync}"
PATHS=(src/data/accepted-contributors.json public/assets/contributors/accepted/)

# 이 실행의 산출물만 정리한다(accepted 경로 두 곳). 다른 파일은 건드리지 않는다
cleanup_outputs() {
  git checkout -- src/data/accepted-contributors.json 2>/dev/null || true
  git clean -fdq -- public/assets/contributors/accepted/ 2>/dev/null || true
  git checkout -- public/assets/contributors/accepted/ 2>/dev/null || true
}

main() {
  cd "$REPO"
  # pull --rebase 는 FETCH_HEAD 에 여러 브랜치가 있으면 실패한 적이 있어 fetch + rebase 로 쓴다
  git fetch -q origin main
  if ! git rebase --autostash origin/main; then
    git rebase --abort 2>/dev/null || true
    echo "[ERROR] 시작 rebase 실패, 중단합니다."
    return 1
  fi

  if ! npx tsx scripts/sync-accepted-contributors.ts; then
    cleanup_outputs
    echo "[ERROR] 동기화 실패, 산출물을 정리했습니다."
    return 1
  fi

  git add -A -- "${PATHS[@]}"
  git diff --cached --quiet && return 0
  if ! (git commit -q -m "chore: sync accepted contributors [automated]" && git fetch -q origin main && git rebase --autostash origin/main && git push -q origin HEAD:main); then
    # 올리지 못하면 이 커밋만 버린다. 다음 실행이 다시 받아 온다(rebase 중간 상태로 남기지 않는다)
    git rebase --abort 2>/dev/null || true
    git reset -q --hard origin/main
    cleanup_outputs
    echo "[WARN] push 실패, 커밋을 버렸습니다. 다음 실행에서 다시 시도합니다."
    return 1
  fi
}

echo "--- $(date -u +%FT%TZ) sync-accepted-contributors"
exec 9>/tmp/eck-accepted.lock
flock -n 9 || { echo "[SKIP] 다른 실행 중"; exit 0; }
main "$@"
