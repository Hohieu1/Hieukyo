"""Sinh danh sách 200 người Hà Nội (100 nam, 100 nữ), mỗi người một mã riêng.

Mỗi người khác nhau thật sự, không chỉ đổi màu áo:
  - dáng người: giới, tuổi, cơ, cân nặng, chiều cao, tỉ lệ (macro MakeHuman) + bụng, vai, hông, chân tay;
  - khuôn mặt: 14–20 thanh trượt ngẫu nhiên (mũi, miệng, mắt, cằm, má, trán, tai, hình đầu, cổ);
  - da: bộ da theo tuổi/giới + tông da (trắng, ngăm, rám nắng), râu lún phún;
  - tóc: kiểu + màu (đen, nâu, nhuộm, bạc), lông mày;
  - quần áo kiểu Việt: áo phông, sơ mi, polo, áo ba lỗ, áo bà ba, đồ bộ, áo chống nắng, váy chống nắng,
    áo dài, đồng phục học sinh, áo khoác tài xế, quần âu, quần bò, quần đùi, quần ống rộng, váy;
  - giày dép: giày MakeHuman, dép tông, dép quai hậu, dép lê; phụ kiện: nón lá, nón cối, mũ bảo hiểm,
    mũ lưỡi trai, khẩu trang, kính, kính râm, ba lô, túi đeo chéo, đồng hồ, khăn vắt vai.
Tài xế công nghệ dùng nhận diện hư cấu (chỉ màu sắc và bố cục áo, mũ) — không có logo thương hiệu nào.

Chạy: python roster.py  → roster.json (đầu vào cho pbuild.py)."""
import json, os, random, math

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = 20261209

# ------------------------------------------------------------------ màu
C = dict(
    black=(0.035, 0.035, 0.04), charcoal=(0.13, 0.13, 0.14), grey=(0.42, 0.42, 0.43), lgrey=(0.68, 0.68, 0.68),
    white=(0.86, 0.86, 0.84), cream=(0.85, 0.80, 0.68), beige=(0.72, 0.64, 0.5), khaki=(0.52, 0.46, 0.32),
    olive=(0.28, 0.31, 0.18), brown=(0.30, 0.19, 0.12), tan=(0.6, 0.45, 0.3), navy=(0.07, 0.09, 0.2),
    denim=(0.18, 0.26, 0.42), ldenim=(0.38, 0.48, 0.62), sky=(0.55, 0.7, 0.86), blue=(0.12, 0.3, 0.65),
    teal=(0.08, 0.42, 0.42), green=(0.18, 0.45, 0.22), mint=(0.6, 0.82, 0.7), red=(0.68, 0.08, 0.08),
    maroon=(0.38, 0.06, 0.08), pink=(0.9, 0.55, 0.62), hotpink=(0.85, 0.25, 0.45), peach=(0.95, 0.68, 0.55),
    yellow=(0.92, 0.78, 0.28), mustard=(0.72, 0.55, 0.12), orange=(0.9, 0.42, 0.1), purple=(0.38, 0.2, 0.5),
    lilac=(0.7, 0.6, 0.82), coral=(0.92, 0.45, 0.4), forest=(0.1, 0.25, 0.14), wine=(0.45, 0.1, 0.18),
)
DARK = ['black', 'charcoal', 'navy', 'brown', 'olive', 'grey', 'denim']
NEUTRAL = ['white', 'cream', 'beige', 'khaki', 'lgrey', 'grey', 'sky', 'navy', 'black', 'brown']
BRIGHT = ['red', 'maroon', 'pink', 'hotpink', 'yellow', 'mustard', 'orange', 'purple', 'lilac', 'coral', 'teal',
          'green', 'mint', 'blue', 'sky', 'peach', 'wine']
# nhận diện hư cấu cho tài xế công nghệ (chỉ màu)
RIDE_GREEN = (0.0, 0.62, 0.32); RIDE_GREEN2 = (0.02, 0.32, 0.17)
RIDE_YELLOW = (0.98, 0.78, 0.06); RIDE_BLACK = (0.04, 0.04, 0.045)

SURN = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Phan', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Đinh', 'Trịnh',
        'Đào', 'Mai', 'Tạ', 'Lương', 'Cao', 'Chu', 'Kiều', 'Hà']
MID_M = ['Văn', 'Đức', 'Minh', 'Quốc', 'Hữu', 'Thành', 'Công', 'Xuân', 'Mạnh', 'Tiến', 'Anh', 'Quang']
GIV_M = ['Hùng', 'Dũng', 'Tuấn', 'Nam', 'Long', 'Hải', 'Sơn', 'Thắng', 'Phong', 'Khoa', 'Bình', 'Hiếu', 'Trung', 'Tùng',
         'Cường', 'Huy', 'Đạt', 'Kiên', 'Lâm', 'Hưng', 'Toàn', 'Việt', 'Thịnh', 'Phúc', 'Vinh', 'Quân', 'Duy', 'Khánh',
         'Tâm', 'Thái', 'Hoà', 'Chiến', 'Lực', 'Đông', 'Tú', 'Bảo', 'An', 'Lộc', 'Nghĩa', 'Thuận']
MID_F = ['Thị', 'Thu', 'Ngọc', 'Thanh', 'Minh', 'Phương', 'Kim', 'Bích', 'Hồng', 'Mai', 'Diệu', 'Khánh']
GIV_F = ['Lan', 'Hương', 'Mai', 'Hoa', 'Linh', 'Trang', 'Hà', 'Thảo', 'Hằng', 'Nga', 'Yến', 'Vân', 'Loan', 'Hạnh', 'Dung',
         'Huyền', 'Nhung', 'Quỳnh', 'Oanh', 'Chi', 'Ánh', 'Ngân', 'Phượng', 'Thuỷ', 'Tâm', 'Hiền', 'Giang', 'Nhi', 'My',
         'Vy', 'Trinh', 'Liên', 'Thơ', 'Duyên', 'Uyên', 'Châm', 'Tuyết', 'Đào', 'Hậu', 'Xuân']

# nhóm nghề/tuổi: (mã, nhãn, số nam, số nữ, tuổi min, max)
CATS = [
    ('thanh_nien', 'Thanh niên', 12, 12, 18, 25),
    ('nguoi_lon', 'Người trưởng thành', 10, 10, 26, 40),
    ('trung_nien', 'Trung niên', 10, 10, 41, 60),
    ('cao_tuoi', 'Người cao tuổi', 12, 12, 61, 82),
    ('van_phong', 'Nhân viên văn phòng', 10, 10, 23, 50),
    ('lao_dong', 'Lao động phổ thông', 10, 8, 20, 58),
    ('ban_hang', 'Người bán hàng', 10, 14, 25, 66),
    ('tai_xe', 'Tài xế', 10, 6, 24, 62),
    ('hoc_sinh', 'Học sinh, sinh viên', 10, 10, 15, 22),
    ('tu_do', 'Người làm tự do', 6, 8, 22, 42),
]

# ------------------------------------------------------------------ khuôn mặt: thanh trượt đối xứng (incr/decr)
FACE_SLIDERS = [
    ('nose/nose-scale-horiz-{}', 0.6), ('nose/nose-scale-vert-{}', 0.5), ('nose/nose-scale-depth-{}', 0.5),
    ('nose/nose-flaring-{}', 0.6), ('nose/nose-point-width-{}', 0.5), ('nose/nose-hump-{}', 0.35),
    ('nose/nose-nostrils-width-{}', 0.5), ('nose/nose-width1-{}', 0.5), ('nose/nose-volume-{}', 0.5),
    ('nose/nose-trans-{ud}', 0.35), ('nose/nose-point-{ud2}', 0.4),
    ('mouth/mouth-scale-horiz-{}', 0.5), ('mouth/mouth-scale-vert-{}', 0.4), ('mouth/mouth-lowerlip-volume-{}', 0.6),
    ('mouth/mouth-upperlip-volume-{}', 0.6), ('mouth/mouth-angles-{ud2}', 0.4), ('mouth/mouth-trans-{ud}', 0.35),
    ('mouth/mouth-cupidsbow-{}', 0.5), ('mouth/mouth-scale-depth-{}', 0.4),
    ('chin/chin-width-{}', 0.6), ('chin/chin-prominent-{}', 0.5), ('chin/chin-height-{}', 0.5),
    ('chin/chin-jaw-drop-{}', 0.4), ('chin/chin-bones-{}', 0.5),
    ('forehead/forehead-scale-vert-{}', 0.5), ('forehead/forehead-trans-{fb}', 0.35), ('forehead/forehead-temple-{}', 0.5),
    ('head/head-scale-horiz-{}', 0.35), ('head/head-scale-vert-{}', 0.3), ('head/head-scale-depth-{}', 0.35),
    ('head/head-fat-{}', 0.6), ('head/head-age-{}', 0.4), ('head/head-back-scale-depth-{}', 0.4),
    ('neck/neck-scale-horiz-{}', 0.5), ('neck/neck-double-{}', 0.5),
    ('eyebrows/eyebrows-trans-{ud}', 0.4), ('eyebrows/eyebrows-angle-{ud2}', 0.5),
]
FACE_LR = [  # cặp trái/phải
    ('cheek/{s}-cheek-bones-{}', 0.6), ('cheek/{s}-cheek-volume-{}', 0.6), ('cheek/{s}-cheek-inner-{}', 0.5),
    ('eyes/{s}-eye-scale-{}', 0.4), ('eyes/{s}-eye-height2-{}', 0.5), ('eyes/{s}-eye-bag-{}', 0.5),
    ('eyes/{s}-eye-epicanthus-{io}', 0.6), ('eyes/{s}-eye-eyefold-angle-{ud2}', 0.5), ('eyes/{s}-eye-trans-{io2}', 0.35),
    ('eyes/{s}-eye-corner1-{ud2}', 0.4),
    ('ears/{s}-ear-scale-{}', 0.5), ('ears/{s}-ear-flap-{}', 0.5), ('ears/{s}-ear-lobe-{}', 0.5),
    ('ears/{s}-ear-rot-{bf}', 0.4), ('ears/{s}-ear-wing-{}', 0.4),
]
HEAD_SHAPES = ['head-oval', 'head-round', 'head-square', 'head-rectangular', 'head-diamond', 'head-triangular', 'head-invertedtriangular']


def _dir(tpl, v):
    s = 'incr' if v > 0 else 'decr'
    return tpl.replace('{}', s).replace('{ud}', 'up' if v > 0 else 'down').replace('{ud2}', 'up' if v > 0 else 'down') \
        .replace('{fb}', 'forward' if v > 0 else 'backward').replace('{io}', 'in' if v > 0 else 'out') \
        .replace('{io2}', 'in' if v > 0 else 'out').replace('{bf}', 'backward' if v > 0 else 'forward')


def make_face(R, g):
    out = []
    for tpl, mx in R.sample(FACE_SLIDERS, R.randint(12, 17)):
        v = R.uniform(-1, 1) * mx
        if abs(v) < 0.08: continue
        out.append([_dir(tpl, v) + '.target', round(abs(v), 3)])
    for tpl, mx in R.sample(FACE_LR, R.randint(5, 8)):
        v = R.uniform(-1, 1) * mx
        if abs(v) < 0.08: continue
        a = abs(v) * R.uniform(0.9, 1.1)
        for s in 'lr':
            out.append([_dir(tpl.replace('{s}', s), v) + '.target', round(min(a, 1), 3)])
    out.append(['head/' + R.choice(HEAD_SHAPES) + '.target', round(R.uniform(0.15, 0.55), 3)])
    # nét Á Đông: mí mắt, gò má
    for s in 'lr':
        out.append([f'eyes/{s}-eye-epicanthus-in.target', round(R.uniform(0.05, 0.3), 3)])
    if g == 'M':
        out.append(['chin/chin-width-incr.target', round(R.uniform(0.05, 0.3), 3)])
    return out


def body_extra(R, g, years, cat):
    """Bụng, vai, hông, chân tay — chi tiết dáng ngoài macro."""
    out = []
    def add(t, a):
        if abs(a) > 0.05: out.append([t + ('-incr' if a > 0 else '-decr') + '.target', round(abs(a), 3)])
    belly = R.uniform(-0.3, 0.3) + (0.35 if g == 'M' and years > 38 and R.random() < 0.55 else 0) + (0.2 if years > 55 else 0)
    add('stomach/stomach-pregnant', belly * (0.8 if g == 'M' else 0.5))
    add('torso/torso-scale-horiz', R.uniform(-0.35, 0.35))
    add('torso/torso-vshape', R.uniform(-0.3, 0.5) if g == 'M' else R.uniform(-0.4, 0.1))
    add('hip/hip-scale-horiz', R.uniform(-0.3, 0.35) + (0.15 if g == 'F' else 0))
    add('buttocks/buttocks-volume', R.uniform(-0.3, 0.4))
    add('armslegs/upperlegs-height', R.uniform(-0.3, 0.3))
    add('armslegs/lowerlegs-height', R.uniform(-0.3, 0.3))
    add('neck/neck-scale-vert', R.uniform(-0.3, 0.3))
    for part in ('upperarm-fat', 'upperleg-fat', 'lowerleg-fat'):
        a = R.uniform(-0.3, 0.4)
        for s in 'lr': add(f'armslegs/{s}-{part}', a)
    if cat in ('lao_dong', 'tai_xe') or (g == 'M' and R.random() < 0.3):
        a = R.uniform(0.1, 0.5)
        for s in 'lr': add(f'armslegs/{s}-upperarm-muscle', a)
    return out


def macro_age(y):
    return 0.1875 + (y - 11) / 14 * 0.3125 if y < 25 else 0.5 + (y - 25) / 65 * 0.5


def skin_for(R, g, y):
    band = 'young' if y < 34 else 'middleage' if y < 58 else 'old'
    sex = 'male' if g == 'M' else 'female'
    n = {('young', 'male'): ['', '2', '3'], ('young', 'female'): ['', '2', '3'], ('middleage', 'male'): ['', '2'],
         ('middleage', 'female'): ['', '2'], ('old', 'male'): ['', '2'], ('old', 'female'): ['', '2']}[(band, sex)]
    v = R.choice(n)
    return f'{band}_lightskinned_{sex}_diffuse{v}.png'


def tone_for(R, cat, g):
    base = [0.63, 0.46, 0.35]
    if cat in ('lao_dong', 'tai_xe', 'ban_hang'): k = R.uniform(0.80, 0.94)      # rám nắng
    elif cat in ('van_phong',) or (g == 'F' and R.random() < 0.5): k = R.uniform(0.98, 1.1)
    else: k = R.uniform(0.86, 1.04)
    warm = R.uniform(-0.03, 0.04)
    return [round(min(0.95, base[0] * k + warm), 3), round(base[1] * k, 3), round(base[2] * k - warm * 0.5, 3)]


HAIR_M = ['short01', 'short02', 'short03', 'short04']
HAIR_F = ['long01', 'bob01', 'bob02', 'ponytail01', 'braid01', 'short03']
BROW_M = ['eyebrow009', 'eyebrow010', 'eyebrow011', 'eyebrow012', 'eyebrow003', 'eyebrow007']
BROW_F = ['eyebrow001', 'eyebrow002', 'eyebrow004', 'eyebrow005', 'eyebrow006', 'eyebrow008']


def hair_color(R, y, g):
    if y > 66: return R.choice([(0.55, 0.54, 0.52), (0.42, 0.41, 0.4), (0.68, 0.67, 0.65), (0.3, 0.29, 0.28)])
    if y > 50: return R.choice([(0.18, 0.17, 0.16), (0.3, 0.29, 0.28), (0.07, 0.06, 0.055)])
    if y < 35 and R.random() < (0.35 if g == 'F' else 0.15):
        return R.choice([(0.25, 0.14, 0.07), (0.35, 0.2, 0.1), (0.3, 0.08, 0.06), (0.5, 0.36, 0.2), (0.2, 0.12, 0.08)])
    return R.choice([(0.035, 0.03, 0.028), (0.05, 0.04, 0.034), (0.07, 0.05, 0.04), (0.1, 0.07, 0.05)])


def col(R, pool):
    k = R.choice(pool); c = C[k]
    j = R.uniform(-0.04, 0.04)
    return [round(max(0, min(1, v + j)), 3) for v in c]


# ------------------------------------------------------------------ quần áo
def top(kind, R, **kw):
    """Áo dạng lớp vỏ theo cơ thể. sleeve: 0 = không tay, 1 = tới khuỷu, 2 = tới cổ tay. hem: waist|hip|low."""
    d = dict(k='top', kind=kind, sleeve=0.9, hem='hip', neck='crew', loose=0.0, tuck=False, pat='plain',
             col=col(R, NEUTRAL + BRIGHT), col2=None, accent=[], layer=0, placket=False)
    d.update(kw)
    return d


def bottom(kind, R, **kw):
    d = dict(k='bottom', kind=kind, leg=1.9, loose=0.0, pat='plain', col=col(R, DARK))
    d.update(kw)
    return d


def skirt(kind, R, **kw):
    d = dict(k='skirt', kind=kind, len=0.3, flare=0.3, pat='plain', col=col(R, NEUTRAL + BRIGHT), panels=False)
    d.update(kw)
    return d


def outfit_for(R, g, y, cat, role):
    """Trả về (danh sách quần áo, giày dép, phụ kiện)."""
    O, acc = [], []
    shoes = None
    if role == 'driver_green':
        O.append(bottom('trousers', R, col=col(R, ['black', 'charcoal', 'navy', 'denim']), pat=R.choice(['plain', 'denim'])))
        O.append(top('tee', R, sleeve=0.85, col=col(R, ['white', 'grey', 'black', 'navy']), layer=0))
        O.append(top('jacket', R, sleeve=2.0, hem='hip', neck='high', loose=0.25, col=list(RIDE_GREEN), col2=list(RIDE_GREEN2),
                     accent=['sides', 'yoke', 'cuffs'], layer=1, placket=True, pat='knit'))
        acc.append(dict(k='helmet', col=list(RIDE_GREEN), col2=[0.9, 0.9, 0.88], visor=True))
        if R.random() < 0.6: acc.append(dict(k='mask', col=col(R, ['black', 'sky', 'white', 'charcoal'])))
        shoes = dict(k=R.choice(['shoes01', 'shoes02', 'sandal']), col=col(R, ['black', 'grey', 'brown']))
        acc.append(dict(k='phone_mount'))
        return O, shoes, acc
    if role == 'driver_yellow':
        O.append(bottom('trousers', R, col=col(R, ['black', 'charcoal', 'navy']), pat=R.choice(['plain', 'denim'])))
        O.append(top('tee', R, sleeve=0.85, col=col(R, ['black', 'white', 'grey']), layer=0))
        O.append(top('jacket', R, sleeve=2.0, hem='hip', neck='high', loose=0.25, col=list(RIDE_YELLOW), col2=list(RIDE_BLACK),
                     accent=['sides', 'sleeves_low', 'collar'], layer=1, placket=True, pat='knit'))
        acc.append(dict(k='helmet', col=list(RIDE_YELLOW), col2=list(RIDE_BLACK), visor=True))
        if R.random() < 0.6: acc.append(dict(k='mask', col=col(R, ['black', 'charcoal', 'white'])))
        shoes = dict(k=R.choice(['shoes01', 'shoes02', 'sandal']), col=col(R, ['black', 'grey']))
        acc.append(dict(k='phone_mount'))
        return O, shoes, acc
    if role == 'xe_om':
        O.append(bottom(R.choice(['trousers', 'trousers', 'wide']), R, col=col(R, ['khaki', 'olive', 'brown', 'charcoal', 'grey', 'navy']),
                        loose=R.uniform(0.1, 0.4)))
        if R.random() < 0.45:
            O.append(top('sunjacket', R, sleeve=2.05, hem='low', neck='hood', loose=0.3, col=col(R, ['khaki', 'grey', 'olive', 'navy', 'sky', 'beige']),
                         layer=1, placket=True))
            O.insert(1, top('tee', R, sleeve=0.85, col=col(R, NEUTRAL)))
        else:
            O.append(top('shirt', R, sleeve=R.choice([0.85, 2.0]), neck='collar', loose=0.2, placket=True,
                         col=col(R, ['sky', 'white', 'beige', 'khaki', 'lgrey', 'olive', 'maroon']), pat=R.choice(['plain', 'stripe', 'check', 'plaid'])))
        acc.append(R.choice([dict(k='non_coi', col=col(R, ['olive', 'khaki'])), dict(k='cap', col=col(R, ['navy', 'black', 'khaki', 'red', 'white'])),
                             dict(k='helmet', col=col(R, ['white', 'brown', 'black', 'grey', 'maroon']), col2=None, visor=False)]))
        if R.random() < 0.3: acc.append(dict(k='towel', col=col(R, ['white', 'sky', 'cream'])))
        shoes = dict(k=R.choice(['sandal', 'flipflop', 'sandal']), col=col(R, ['brown', 'black', 'tan']))
        return O, shoes, acc

    M = g == 'M'
    if cat == 'van_phong':
        if M:
            O.append(bottom('trousers', R, col=col(R, ['black', 'charcoal', 'navy', 'grey', 'khaki'])))
            O.append(top('shirt', R, sleeve=R.choice([0.85, 2.0, 2.0]), hem='waist', tuck=True, neck='collar', placket=True,
                         col=col(R, ['white', 'white', 'sky', 'lgrey', 'cream', 'lilac']), pat=R.choice(['plain', 'plain', 'stripe', 'check'])))
            shoes = dict(k=R.choice(['shoes03', 'shoes05', 'shoes06']), col=col(R, ['black', 'brown']))
            if R.random() < 0.6: acc.append(dict(k='watch', col=col(R, ['black', 'lgrey', 'brown'])))
        else:
            if R.random() < 0.5:
                O.append(skirt('pencil', R, len=R.uniform(0.15, 0.4), flare=0.05, col=col(R, ['black', 'navy', 'charcoal', 'beige', 'grey'])))
            else:
                O.append(bottom('trousers', R, col=col(R, ['black', 'navy', 'beige', 'white', 'grey'])))
            O.append(top('blouse', R, sleeve=R.choice([0.5, 0.85, 2.0]), hem='waist', tuck=True, neck=R.choice(['collar', 'crew', 'v']),
                         loose=0.15, col=col(R, ['white', 'cream', 'pink', 'sky', 'lilac', 'peach', 'mint']), placket=R.random() < 0.5))
            shoes = dict(k=R.choice(['shoes04', 'shoes05', 'sandal']), col=col(R, ['black', 'beige', 'brown', 'white']))
            if R.random() < 0.7: acc.append(dict(k='handbag', col=col(R, ['black', 'brown', 'beige', 'maroon', 'white'])))
        if R.random() < 0.35: acc.append(dict(k='glasses', col=col(R, ['black', 'brown', 'lgrey'])))
        return O, shoes, acc
    if cat == 'hoc_sinh':
        uniform = y < 18 or R.random() < 0.25
        if uniform:
            if M or R.random() < 0.6:
                O.append(bottom('trousers', R, col=list(C['navy'])))
            else:
                O.append(skirt('school', R, len=0.25, flare=0.25, col=list(C['navy'])))
            O.append(top('shirt', R, sleeve=0.85, hem='waist', tuck=True, neck='collar', placket=True, col=list(C['white'])))
        else:
            O.append(bottom(R.choice(['jeans', 'trousers', 'shorts']), R, leg=R.choice([1.9, 1.9, 0.75]),
                            pat='denim', col=col(R, ['denim', 'ldenim', 'black', 'khaki'])))
            O.append(top(R.choice(['tee', 'hoodie', 'polo']), R, sleeve=R.choice([0.85, 2.0]), col=col(R, NEUTRAL + BRIGHT),
                         neck=R.choice(['crew', 'crew', 'hood']), loose=R.uniform(0, 0.3), pat=R.choice(['plain', 'plain', 'stripe'])))
        shoes = dict(k=R.choice(['shoes01', 'shoes02', 'sandal']), col=col(R, ['white', 'black', 'grey', 'navy']))
        acc.append(dict(k='backpack', col=col(R, ['black', 'navy', 'grey', 'pink', 'red', 'teal', 'mustard'])))
        if R.random() < 0.3: acc.append(dict(k='glasses', col=col(R, ['black', 'brown', 'lgrey'])))
        return O, shoes, acc
    if cat == 'lao_dong':
        O.append(bottom(R.choice(['trousers', 'jeans', 'wide']), R, leg=R.choice([1.9, 1.9, 1.3]), loose=R.uniform(0.05, 0.35),
                        col=col(R, ['khaki', 'olive', 'brown', 'grey', 'denim', 'charcoal']), pat=R.choice(['plain', 'denim', 'linen'])))
        if M and R.random() < 0.35:
            O.append(top('tank', R, sleeve=0.0, col=col(R, ['white', 'grey', 'black', 'navy', 'olive'])))
        else:
            O.append(top(R.choice(['shirt', 'tee', 'sunjacket']), R, sleeve=2.0, neck=R.choice(['collar', 'crew', 'hood']), loose=0.2,
                         col=col(R, ['khaki', 'grey', 'navy', 'olive', 'sky', 'brown', 'beige', 'orange']), pat=R.choice(['plain', 'linen', 'plaid'])))
        acc.append(R.choice([dict(k='non_coi', col=col(R, ['olive', 'khaki'])), dict(k='cap', col=col(R, ['navy', 'black', 'khaki', 'red'])),
                             dict(k='non_la', col=list(C['cream']))] if not M else
                            [dict(k='non_coi', col=col(R, ['olive', 'khaki'])), dict(k='cap', col=col(R, ['navy', 'black', 'khaki', 'red', 'white']))]))
        if R.random() < 0.5: acc.append(dict(k='mask', col=col(R, ['sky', 'white', 'black', 'grey'])))
        if R.random() < 0.35: acc.append(dict(k='towel', col=col(R, ['white', 'sky', 'cream', 'pink'])))
        shoes = dict(k=R.choice(['sandal', 'flipflop', 'shoes02', 'slipper']), col=col(R, ['brown', 'black', 'grey', 'olive']))
        return O, shoes, acc
    if cat == 'ban_hang':
        if not M and R.random() < 0.55:
            pat = R.choice(['floral', 'floral', 'dot', 'check', 'plaid', 'plain'])
            c = col(R, BRIGHT + ['cream', 'sky'])
            O.append(bottom('wide', R, leg=R.choice([1.9, 1.5]), loose=0.4, col=c, pat=pat))
            O.append(top('blouse', R, sleeve=R.choice([0.5, 0.85, 2.0]), hem='low', loose=0.35, col=c, pat=pat, neck='crew'))   # đồ bộ
        elif not M:
            O.append(bottom('wide', R, loose=0.35, col=col(R, ['black', 'brown', 'navy', 'charcoal'])))
            O.append(top('baba', R, sleeve=2.0, hem='low', loose=0.35, neck='crew', placket=True,
                         col=col(R, ['white', 'cream', 'sky', 'brown', 'maroon', 'purple', 'beige'])))
        else:
            O.append(bottom(R.choice(['trousers', 'shorts', 'wide']), R, leg=R.choice([1.9, 0.8]), loose=0.2, col=col(R, ['khaki', 'grey', 'navy', 'black', 'brown'])))
            O.append(top(R.choice(['tee', 'polo', 'shirt', 'tank']), R, sleeve=R.choice([0.0, 0.85, 0.85]), loose=0.15, col=col(R, NEUTRAL + BRIGHT),
                         neck='crew', pat=R.choice(['plain', 'stripe', 'plain'])))
            O[-1]['sleeve'] = 0.0 if O[-1]['kind'] == 'tank' else max(O[-1]['sleeve'], 0.6)
        if not M and R.random() < 0.5: acc.append(dict(k='non_la', col=list(C['cream'])))
        elif R.random() < 0.3: acc.append(dict(k='cap', col=col(R, BRIGHT + ['navy', 'black'])))
        if R.random() < 0.3: acc.append(dict(k='mask', col=col(R, ['sky', 'white', 'pink', 'black'])))
        shoes = dict(k=R.choice(['flipflop', 'sandal', 'slipper']), col=col(R, BRIGHT + ['black', 'brown']))
        return O, shoes, acc
    if cat == 'cao_tuoi':
        if M:
            O.append(bottom(R.choice(['trousers', 'wide']), R, loose=R.uniform(0.15, 0.4), col=col(R, ['khaki', 'grey', 'navy', 'brown', 'black', 'beige'])))
            O.append(top(R.choice(['shirt', 'shirt', 'baba', 'tee']), R, sleeve=R.choice([0.85, 2.0]), neck='collar', loose=0.25, placket=True,
                         col=col(R, ['white', 'cream', 'sky', 'lgrey', 'beige', 'khaki']), pat=R.choice(['plain', 'plain', 'stripe', 'check'])))
            acc.append(R.choice([dict(k='non_coi', col=col(R, ['olive', 'khaki'])), dict(k='cap', col=col(R, ['navy', 'khaki', 'white'])), None, None]))
        else:
            c = col(R, ['brown', 'maroon', 'purple', 'navy', 'black', 'sky', 'cream', 'wine'])
            pat = R.choice(['plain', 'floral', 'dot', 'plain'])
            O.append(bottom('wide', R, loose=0.4, col=col(R, ['black', 'brown', 'navy']) if R.random() < 0.6 else c, pat='plain'))
            O.append(top(R.choice(['baba', 'blouse']), R, sleeve=2.0, hem='low', loose=0.35, neck='crew', placket=True, col=c, pat=pat))
            acc.append(R.choice([dict(k='non_la', col=list(C['cream'])), None, None]))
        if R.random() < 0.45: acc.append(dict(k='glasses', col=col(R, ['brown', 'black', 'lgrey'])))
        shoes = dict(k=R.choice(['sandal', 'slipper', 'shoes06', 'flipflop']), col=col(R, ['brown', 'black', 'tan']))
        return [o for o in O if o], shoes, [a for a in acc if a]
    if cat == 'tai_xe':      # tài xế xe tải, giao hàng, taxi (không phải xe ôm/công nghệ)
        O.append(bottom(R.choice(['trousers', 'jeans']), R, col=col(R, ['black', 'navy', 'denim', 'khaki']), pat=R.choice(['plain', 'denim'])))
        O.append(top(R.choice(['polo', 'shirt', 'jacket']), R, sleeve=R.choice([0.85, 2.0]), neck='collar', placket=True,
                     col=col(R, ['white', 'sky', 'navy', 'grey', 'blue', 'orange']), loose=0.15))
        acc.append(R.choice([dict(k='cap', col=col(R, ['navy', 'black', 'white', 'red'])), dict(k='sunglasses', col=list(C['black']))]))
        shoes = dict(k=R.choice(['shoes01', 'shoes02', 'sandal']), col=col(R, ['black', 'brown', 'grey']))
        return O, shoes, acc
    # thanh niên, người lớn, trung niên, làm tự do
    if M:
        b = R.choice(['jeans', 'trousers', 'shorts', 'jeans', 'shorts'])
        O.append(bottom(b, R, leg=0.75 if b == 'shorts' else 1.9, pat='denim' if b == 'jeans' else R.choice(['plain', 'linen']),
                        col=col(R, ['denim', 'ldenim', 'black'] if b == 'jeans' else ['khaki', 'navy', 'black', 'grey', 'olive', 'beige'])))
        t = R.choice(['tee', 'tee', 'polo', 'shirt', 'hoodie', 'tank'] if y < 41 else ['polo', 'shirt', 'tee', 'shirt'])
        O.append(top(t, R, sleeve=0.0 if t == 'tank' else R.choice([0.85, 0.85, 2.0]), neck='collar' if t in ('polo', 'shirt') else 'hood' if t == 'hoodie' else 'crew',
                     loose=R.uniform(0.0, 0.3), placket=t in ('polo', 'shirt'), col=col(R, NEUTRAL + BRIGHT),
                     pat=R.choice(['plain', 'plain', 'stripe', 'plaid', 'check']) if t in ('shirt', 'tee') else 'plain'))
        if R.random() < 0.25 and t != 'hoodie':
            O.append(top('jacket', R, sleeve=2.0, neck='high', loose=0.3, layer=1, placket=True, col=col(R, DARK + ['khaki']), pat='knit'))
        shoes = dict(k=R.choice(['shoes01', 'shoes02', 'shoes03', 'sandal', 'flipflop']), col=col(R, ['white', 'black', 'grey', 'brown', 'navy']))
        if R.random() < 0.3: acc.append(R.choice([dict(k='cap', col=col(R, NEUTRAL + BRIGHT)), dict(k='sunglasses', col=list(C['black']))]))
        if R.random() < 0.3: acc.append(dict(k='crossbag', col=col(R, ['black', 'brown', 'navy', 'grey'])))
        if R.random() < 0.25: acc.append(dict(k='mask', col=col(R, ['black', 'white', 'sky'])))
        if R.random() < 0.25: acc.append(dict(k='watch', col=col(R, ['black', 'lgrey'])))
        if R.random() < 0.15: acc.append(dict(k='glasses', col=col(R, ['black', 'brown'])))
    else:
        r = R.random()
        if r < 0.12 and cat != 'tu_do':
            # áo dài
            c = col(R, ['white', 'red', 'pink', 'sky', 'purple', 'yellow', 'mint', 'cream', 'blue', 'coral'])
            O.append(bottom('wide', R, loose=0.35, col=list(C['white']) if R.random() < 0.7 else c))
            O.append(top('aodai', R, sleeve=2.0, hem='hip', neck='high', loose=0.0, col=c, pat=R.choice(['plain', 'plain', 'floral'])))
            O.append(skirt('aodai', R, len=R.uniform(0.65, 0.85), flare=0.12, col=c, panels=True, pat=O[-1]['pat']))
            shoes = dict(k=R.choice(['shoes04', 'sandal']), col=col(R, ['white', 'beige', 'black']))
        else:
            kind = R.choice(['jeans', 'skirt', 'trousers', 'shorts', 'jeans', 'sunskirt'])
            if kind == 'skirt':
                O.append(skirt('flare', R, len=R.uniform(0.1, 0.6), flare=R.uniform(0.2, 0.6), col=col(R, NEUTRAL + BRIGHT), pat=R.choice(['plain', 'floral', 'dot', 'plaid'])))
            elif kind == 'sunskirt':
                O.append(bottom('jeans', R, pat='denim', col=col(R, ['denim', 'black'])))
                O.append(skirt('sun', R, len=0.95, flare=0.25, col=col(R, ['beige', 'grey', 'navy', 'pink', 'khaki', 'sky']), pat=R.choice(['plain', 'check'])))
            else:
                O.append(bottom(kind, R, leg=0.6 if kind == 'shorts' else 1.9, pat='denim' if kind == 'jeans' else 'plain',
                                col=col(R, ['denim', 'ldenim', 'black'] if kind == 'jeans' else ['beige', 'white', 'black', 'khaki', 'navy', 'pink'])))
            t = R.choice(['tee', 'blouse', 'blouse', 'polo', 'tank'])
            O.append(top(t, R, sleeve=0.0 if t == 'tank' else R.choice([0.5, 0.85, 2.0]), hem=R.choice(['waist', 'hip']), loose=R.uniform(0, 0.3),
                         neck=R.choice(['crew', 'v', 'collar']), col=col(R, NEUTRAL + BRIGHT), pat=R.choice(['plain', 'plain', 'stripe', 'floral', 'dot'])))
            if kind == 'sunskirt' or R.random() < 0.2:
                O.append(top('sunjacket', R, sleeve=2.05, hem='low', neck='hood', loose=0.3, layer=1, placket=True,
                             col=col(R, ['pink', 'sky', 'beige', 'white', 'grey', 'lilac', 'mint', 'navy']), pat='knit'))
            shoes = dict(k=R.choice(['shoes04', 'shoes01', 'sandal', 'flipflop', 'shoes02']), col=col(R, ['white', 'black', 'beige', 'pink', 'brown']))
        if R.random() < 0.45: acc.append(dict(k=R.choice(['handbag', 'crossbag', 'backpack']), col=col(R, NEUTRAL + BRIGHT)))
        if R.random() < 0.3: acc.append(dict(k='mask', col=col(R, ['white', 'pink', 'sky', 'black'])))
        if R.random() < 0.2: acc.append(dict(k='sunglasses', col=list(C['black'])))
        elif R.random() < 0.15: acc.append(dict(k='glasses', col=col(R, ['black', 'pink', 'brown'])))
        if R.random() < 0.15: acc.append(dict(k='cap', col=col(R, NEUTRAL + BRIGHT)))
    return O, shoes, acc


def signature(p):
    """Chữ ký cấu trúc (không tính màu) — dùng để bảo đảm không có hai người chỉ khác màu áo."""
    o = tuple((x['k'], x['kind'], round(x.get('sleeve', x.get('leg', x.get('len', 0))), 1), x.get('pat')) for x in p['outfit'])
    a = tuple(sorted(x['k'] for x in p['acc']))
    return (p['gender'], p['hair'], o, p['shoes']['k'], a)


def build():
    R = random.Random(SEED)
    used_names, people, sigs = set(), [], set()
    for g in 'MF':
        n = 0
        for cat, label, nm, nf, y0, y1 in CATS:
            count = nm if g == 'M' else nf
            roles = []
            if cat == 'tai_xe':
                roles = (['driver_green'] * 3 + ['driver_yellow'] * 3 + ['xe_om'] * 4) if g == 'M' else (['driver_green'] * 3 + ['driver_yellow'] * 3)
            for i in range(count):
                for attempt in range(60):
                    role = roles[i] if i < len(roles) else None
                    y = R.randint(y0, y1)
                    if role == 'xe_om': y = R.randint(38, 66)
                    p = dict(id=f'{g}{n + 1:03d}', gender=g, cat=cat, cat_label=label, role=role, years=y)
                    while True:
                        nm_ = f"{R.choice(SURN)} {R.choice(MID_M if g == 'M' else MID_F)} {R.choice(GIV_M if g == 'M' else GIV_F)}"
                        if nm_ not in used_names: break
                    p['name'] = nm_
                    hgt = R.gauss(0.5, 0.17)
                    if y > 65: hgt -= 0.08
                    if y < 17: hgt -= 0.08
                    wt = R.gauss(0.5, 0.14) + (0.06 if 38 < y < 66 else 0) - (0.05 if cat in ('hoc_sinh', 'lao_dong') else 0)
                    mus = R.gauss(0.5, 0.12) + (0.15 if cat in ('lao_dong', 'tai_xe') and g == 'M' else 0) - (0.1 if y > 65 else 0)
                    p['macro'] = dict(gender=1.0 if g == 'M' else 0.0, age=round(macro_age(y), 4),
                                      muscle=round(min(max(mus, 0.2), 0.95), 3), weight=round(min(max(wt, 0.2), 0.9), 3),
                                      height=round(min(max(hgt, 0.08), 0.92), 3), proportions=round(R.uniform(0.45, 0.85), 3))
                    st = R.gauss(1.685, 0.06) if g == 'M' else R.gauss(1.565, 0.055)
                    if y > 65: st -= 0.035
                    if y < 18: st -= 0.03
                    p['stature'] = round(min(max(st, 1.45 if g == 'M' else 1.40), 1.84 if g == 'M' else 1.72), 3)
                    p['face'] = make_face(R, g)
                    p['shape'] = body_extra(R, g, y, cat)
                    p['skin'] = skin_for(R, g, y)
                    p['tone'] = tone_for(R, cat, g)
                    p['stubble'] = g == 'M' and (y > 30 or R.random() < 0.4)
                    if g == 'M':
                        p['hair'] = None if (y > 60 and R.random() < 0.35) or R.random() < 0.06 else R.choice(HAIR_M)
                    else:
                        p['hair'] = R.choice(HAIR_F if y < 55 else ['bob01', 'bob02', 'ponytail01', 'short03'])
                    p['hair_col'] = [round(v, 3) for v in hair_color(R, y, g)]
                    p['brows'] = R.choice(BROW_M if g == 'M' else BROW_F)
                    O, shoes, acc = outfit_for(R, g, y, cat, role)
                    if any(a['k'] in ('helmet', 'non_coi', 'cap') for a in acc) and p['hair'] in ('long01', 'braid01'):
                        p['hair'] = R.choice(['ponytail01', 'bob02'])
                    p['outfit'] = O; p['shoes'] = shoes; p['acc'] = acc
                    sg = signature(p)
                    if sg not in sigs: break
                sigs.add(sg); used_names.add(p['name'])
                people.append(p); n += 1
    return people


if __name__ == '__main__':
    P = build()
    json.dump(P, open(os.path.join(HERE, 'roster.json'), 'w'), ensure_ascii=False, indent=1)
    from collections import Counter
    print(len(P), Counter(p['gender'] for p in P), Counter(p['role'] for p in P if p['role']))
    print(Counter(p['cat'] for p in P))
    print('chữ ký cấu trúc khác nhau:', len({signature(p) for p in P}))
    print(Counter(o['kind'] for p in P for o in p['outfit']))
    print(Counter(a['k'] for p in P for a in p['acc']))
    print(Counter(p['hair'] for p in P))
