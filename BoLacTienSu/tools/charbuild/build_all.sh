#!/usr/bin/env bash
# Dựng mọi biến thể nhân vật rồi nén ảnh: bản đẹp cho trang xem (nhanvat/models) và bản nhẹ cho game (models).
# Cần: PY (python có bpy), MH_DATA, MH_ASSETS, PH_TEX; WORK là thư mục tạm.
set -e
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd)
WORK=${WORK:-/tmp/charbuild}; JOBS=${JOBS:-3}
VARIANTS=${VARIANTS:-"man woman boy girl warrior cannibal"}
mkdir -p "$WORK/out" "$ROOT/models" "$ROOT/nhanvat/models"
build() {
  v=$1; mkdir -p "$WORK/$v"
  CB_WORK="$WORK/$v" CB_VARIANT=$v "$PY" "$HERE/build.py" "$WORK/out/$v.glb" "$WORK/out/${v}_game.glb" > "$WORK/$v/build.log" 2>&1
  "$PY" "$HERE/repack.py" "$WORK/out/$v.glb" "$ROOT/nhanvat/models/$v.glb"
  "$PY" "$HERE/repack.py" "$WORK/out/${v}_game.glb" "$ROOT/models/$v.glb" --game
  echo "xong $v"
}
n=0
for v in $VARIANTS; do
  build "$v" & n=$((n + 1))
  if [ $n -ge "$JOBS" ]; then wait -n; n=$((n - 1)); fi
done
wait
