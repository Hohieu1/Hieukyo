"""Gom thông tin loài (species.py) + kết quả dựng (<id>.json: tỉ lệ, chiều cao hông, các clip) thành js/dinodata.js cho game.
Dùng: python3 gamedata.py <thư mục chứa các thư mục loài> <tệp js ra>"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from species import SPECIES  # noqa: E402

# raptor dựng tay riêng (tools/dinobuild/raptor) — kích thước thật trong GLB
RAPTOR = dict(name='Raptor', family='theropod', diet='thịt', plan='biped', length=3.1, scale=1.0, hip=0.9,
              clips=['idle', 'walk', 'run', 'bite', 'pounce', 'eat', 'roar', 'hurt', 'sleep', 'dead'])


def main(src, out):
    data = {'raptor': RAPTOR}
    for id_, s in SPECIES.items():
        mp = os.path.join(src, id_, id_ + '.json')
        if not os.path.exists(mp):
            print('thiếu', id_)
            continue
        m = json.load(open(mp))
        d = dict(name=s['name'], family=s['family'], diet=s['diet'], plan=s['plan'], length=s['length'],
                 scale=round(m['scale'], 4), hip=round(m.get('hip', 1.0), 3), clips=sorted(m['clips']))
        if s.get('span_m'):
            d['span'] = s['span_m']
        if s.get('attack'):
            d['attack'] = s['attack']
        data[id_] = d
    with open(out, 'w') as f:
        f.write('// Tự sinh bởi tools/dinobuild/gamedata.py — không sửa tay.\n')
        f.write('// length: chiều dài thật (m); scale: nhân vào mô hình GLB để ra kích thước thật; hip: chiều cao hông ở cỡ dựng.\n')
        f.write('export const DINOS = {\n')
        for k, v in data.items():
            f.write(f'  {k}: {json.dumps(v, ensure_ascii=False)},\n')
        f.write('};\n')
    print(len(data), 'loài →', out)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
