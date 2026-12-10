#!/usr/bin/env bash
# Dựng toàn bộ thư viện người: ảnh dùng chung, hoạt ảnh, 200 GLB (3 tiến trình Blender song song), nén meshopt, chỉ mục.
# Cần: PY (python có bpy), CB_DIR (BoLacTienSu/tools/charbuild), MH_DATA, MH_ASSETS, PH_TEX, GLTFPACK (đường dẫn gltfpack), WORK.
set -e
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(cd "$HERE/../.." && pwd)
WORK=${WORK:-/tmp/people}; mkdir -p "$WORK/raw" "$ROOT/models/people" "$ROOT/textures/people"
python3 "$HERE/roster.py"
[ -n "$SKIP_TEX" ] || { CB_WORK="$WORK/tex" "$PY" "$HERE/ptex.py" "$HERE/roster.json" "$ROOT/textures/people"; python3 "$HERE/skin_vn.py" "$ROOT" people && python3 "$HERE/face_fix.py" "$ROOT"; }   # da người Việt
[ -n "$SKIP_ANIM" ] || { CB_WORK="$WORK/anim" "$PY" "$HERE/panims.py" "$HERE/roster.json" "$WORK/raw"
  for g in m f; do "$GLTFPACK" -i "$WORK/raw/people_anims_$g.glb" -o "$ROOT/models/people/people_anims_$g.glb" -kn -cc -af 30; done; }
IDS=$(python3 -c "import json;print(' '.join(p['id'] for p in json.load(open('$HERE/roster.json'))))")
set -- $IDS; N=$#; per=$(( (N + 2) / 3 ))
i=0; for part in 0 1 2; do
  L=$(echo $IDS | tr ' ' '\n' | sed -n "$((part * per + 1)),$((part * per + per))p" | paste -sd,)
  [ -n "$L" ] && "$PY" "$HERE/pbuild.py" "$HERE/roster.json" "$WORK/raw" "$L" > "$WORK/build_$part.log" 2>&1 &
done
wait
for f in "$WORK"/raw/[MF][0-9]*.glb; do
  id=$(basename "$f" .glb)
  "$GLTFPACK" -i "$f" -o "$ROOT/models/people/$id.glb" -kn -km -kv -vtf -cc > /dev/null
  python3 - "$WORK/raw/$id.json" "$ROOT/models/people/$id.glb" <<'EOF'
import json, os, sys
m = json.load(open(sys.argv[1])); m['kb_packed'] = os.path.getsize(sys.argv[2]) // 1024; json.dump(m, open(sys.argv[1], 'w'))
EOF
done
python3 "$HERE/pindex.py" "$HERE/roster.json" "$WORK/raw" "$ROOT/data/people.json"
