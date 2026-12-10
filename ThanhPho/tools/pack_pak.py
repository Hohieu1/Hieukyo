#!/usr/bin/env python3
"""Đóng gói game để đăng lên trang Claude (giới hạn 512 tệp mỗi trang).
Gộp ô bản đồ (theo vùng 4x4 km), mô hình người, xe, nhà, đồ vật vào build/pak/*.pak; js/core/pak.js đọc lại.
Ghi build/publish.json: danh sách {as, path} cần đăng (tệp lẻ + gói)."""
import base64, json, os, re, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'build', 'pak')
os.chdir(ROOT)
files = subprocess.check_output(['git', 'ls-files', 'index.html', 'css', 'js', 'lib', 'data', 'models', 'textures'], text=True).split()
files += [f for f in subprocess.check_output(['git', 'ls-files', '-o', '--exclude-standard', 'js'], text=True).split()]
MIME = {'json': 'application/json', 'glb': 'model/gltf-binary', 'gltf': 'model/gltf+json', 'bin': 'application/octet-stream'}

def group(p):
    # gói văn bản (.txt) cho JSON bản đồ; gói nhị phân mã base64 (.b64.txt) cho mô hình — trang chỉ phục vụ một số đuôi tệp
    m = re.match(r'data/hanoi/[cg]_(-?\d+)_(-?\d+)\.json$', p)
    if m: return 'd_%d_%d.txt' % (int(m[1]) // 4, int(m[2]) // 4)
    m = re.match(r'models/people/([MF])(\d+)\.glb$', p)
    if m: return 'p_%s%d.b64.txt' % (m[1], (int(m[2]) - 1) // 20)
    if re.match(r'models/people/people_anims_\w+\.glb$', p) or p == 'models/hero.glb': return 'p_anims.b64.txt'
    for k in ('vehicles', 'env', 'animals'):
        if p.startswith('models/%s/' % k): return k + '.b64.txt'
    if p.startswith('models/houses/') and not p.startswith('models/houses/tex/'): return 'houses.b64.txt'
    return None

os.makedirs(OUT, exist_ok=True)
for f in os.listdir(OUT): os.remove(os.path.join(OUT, f))
idx, buf, loose = {}, {}, []
for p in sorted(files):
    g = group(p)
    if not g: loose.append(p); continue
    data = open(p, 'rb').read()
    b = buf.setdefault(g, bytearray())
    idx[p] = [g, len(b), len(data), MIME.get(p.rsplit('.', 1)[-1], 'application/octet-stream')]
    b += data
for g, b in buf.items():
    assert len(b) < 30 * 2**20, (g, len(b))
    open(os.path.join(OUT, g), 'wb').write(base64.b64encode(b) if g.endswith('.b64.txt') else b)
json.dump({'files': idx}, open(os.path.join(OUT, 'index.json'), 'w'), separators=(',', ':'))
pub = [{'as': p + ('.txt' if p.endswith('LICENSE') else ''), 'path': os.path.join(ROOT, p)} for p in loose]
pub += [{'as': 'pak/' + f, 'path': os.path.join(OUT, f)} for f in sorted(os.listdir(OUT))]
json.dump(pub, open(os.path.join(ROOT, 'build', 'publish.json'), 'w'), ensure_ascii=False)
tot = sum(os.path.getsize(x['path']) for x in pub)
print('tệp lẻ', len(loose), '· gói', len(buf), '· tổng tệp đăng', len(pub), '· %.1f MB' % (tot / 2**20))
print('gói lớn nhất %.1f MB' % (max(len(b) for b in buf.values()) / 2**20))
OK = {'html','css','js','json','jpg','jpeg','png','webp','txt','svg','wav','mp3','ogg','woff2','ttf'}
bad = [x['as'] for x in pub if x['as'].rsplit('.',1)[-1].lower() not in OK]
print('đuôi không phục vụ được:', bad)
