"""Chất liệu PBR cho da, mắt, tóc… Ảnh da gốc của MakeHuman (CC0) được xử lý thêm:
rám nắng, râu lún phún, vết bẩn, bóng đổ hốc (AO nướng bằng Cycles), bản đồ pháp tuyến lỗ chân lông và độ nhám."""
import os
import numpy as np
import bpy
import mh

WORK = os.environ.get('CB_WORK', '/tmp/cb')
TEX = 2048


def face_targets():
    """Nét mặt người tiền sử: gò má cao, chân mày nhô, mũi rộng, hàm vuông."""
    return [
        ('forehead/forehead-nubian-incr.target', 0.35),
        ('forehead/forehead-trans-forward.target', 0.25),
        ('eyebrows/eyebrows-trans-forward.target', 0.45),
        ('eyebrows/eyebrows-angle-down.target', 0.2),
        ('nose/nose-scale-horiz-incr.target', 0.3),
        ('nose/nose-flaring-incr.target', 0.35),
        ('nose/nose-point-width-incr.target', 0.25),
        ('nose/nose-hump-incr.target', 0.15),
        ('chin/chin-width-incr.target', 0.35),
        ('chin/chin-prominent-incr.target', 0.2),
        ('chin/chin-jaw-drop-incr.target', 0.15),
        ('cheek/l-cheek-bones-incr.target', 0.5), ('cheek/r-cheek-bones-incr.target', 0.5),
        ('cheek/l-cheek-volume-decr.target', 0.6), ('cheek/r-cheek-volume-decr.target', 0.6),
        ('cheek/l-cheek-inner-decr.target', 0.4), ('cheek/r-cheek-inner-decr.target', 0.4),
        ('mouth/mouth-scale-horiz-incr.target', 0.15),
        ('mouth/mouth-lowerlip-volume-incr.target', 0.2),
        ('neck/neck-scale-horiz-incr.target', 0.3),
    ]


# ------------------------------------------------------------------ tiện ích ảnh
def load_img(path, size=None):
    from PIL import Image
    im = Image.open(path)
    if size: im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im.convert('RGBA') if im.mode in ('RGBA', 'LA', 'P') else im.convert('RGB'), np.float32) / 255


def save_img(arr, path, quality=90):
    from PIL import Image
    a = np.clip(arr * 255 + 0.5, 0, 255).astype(np.uint8)
    im = Image.fromarray(a)
    if path.endswith('.jpg'): im.convert('RGB').save(path, quality=quality)
    else: im.save(path)
    return path


def blur(a, sigma):
    """Làm mờ Gauss theo FFT (ảnh lặp — đủ dùng cho nhiễu)."""
    if sigma <= 0: return a
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-2 * (np.pi ** 2) * (sigma ** 2) * (fx ** 2 + fy ** 2))
    if a.ndim == 2: return np.real(np.fft.ifft2(np.fft.fft2(a) * g))
    return np.stack([np.real(np.fft.ifft2(np.fft.fft2(a[..., c]) * g)) for c in range(a.shape[2])], -1)


def noise(size, sigma, seed):
    r = np.random.default_rng(seed).standard_normal((size, size))
    n = blur(r, sigma)
    return n / (n.std() + 1e-9)


def height_to_normal(hgt, strength):
    gy, gx = np.gradient(hgt)
    n = np.stack([-gx * strength, gy * strength, np.ones_like(hgt)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def dilate(rgb, mask, it=16):
    """Kéo màu ra ngoài biên đảo UV để tránh viền ở đường nối."""
    out = rgb.copy(); m = mask.copy()
    for _ in range(it):
        acc = np.zeros_like(out); cnt = np.zeros(m.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            sm = np.roll(m, (dy, dx), (0, 1)); so = np.roll(out, (dy, dx), (0, 1))
            acc += so * sm[..., None]; cnt += sm
        grow = (cnt > 0) & (m < 0.5)
        out[grow] = acc[grow] / cnt[grow][:, None]
        m = np.maximum(m, grow.astype(np.float32))
    return out


# ------------------------------------------------------------------ nướng mặt nạ theo đỉnh vào UV
def bake_vertex_masks(ob, channels, name, size=TEX):
    """channels: mảng (N,3) giá trị 0..1 theo đỉnh → ảnh UV (nướng EMIT bằng Cycles)."""
    me = ob.data
    attr = me.color_attributes.new(name='bakemask', type='FLOAT_COLOR', domain='POINT')
    col = np.ones((len(me.vertices), 4), np.float32)
    col[:, :3] = channels
    attr.data.foreach_set('color', col.ravel())
    img = bpy.data.images.new(name, size, size, float_buffer=True)
    mat = bpy.data.materials.new('bake_' + name); mat.use_nodes = True
    nt = mat.node_tree; nt.nodes.clear()
    a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'bakemask'
    em = nt.nodes.new('ShaderNodeEmission'); out = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(a.outputs['Color'], em.inputs['Color']); nt.links.new(em.outputs[0], out.inputs[0])
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img; nt.nodes.active = tn
    old = list(me.materials); me.materials.clear(); me.materials.append(mat)
    _bake(ob, 'EMIT')
    me.materials.clear()
    for m in old: me.materials.append(m)
    me.color_attributes.remove(me.color_attributes['bakemask'])
    arr = np.array(img.pixels[:], np.float32).reshape(size, size, 4)[::-1]
    return arr


def bake_ao(ob, others, name, size=TEX, samples=64):
    img = bpy.data.images.new(name, size, size, float_buffer=False)
    mat = bpy.data.materials.new('bakeao'); mat.use_nodes = True
    nt = mat.node_tree
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = img; nt.nodes.active = tn
    old = list(ob.data.materials); ob.data.materials.clear(); ob.data.materials.append(mat)
    bpy.context.scene.cycles.samples = samples
    _bake(ob, 'AO', others)
    ob.data.materials.clear()
    for m in old: ob.data.materials.append(m)
    return np.array(img.pixels[:], np.float32).reshape(size, size, 4)[::-1][..., 0]


def _bake(ob, kind, others=()):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    if kind == 'EMIT': sc.cycles.samples = 1
    sc.render.bake.margin = 8
    bpy.ops.object.select_all(action='DESELECT')
    for o in others: o.select_set(True)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob
    # bake cần lưới ở tư thế nghỉ, không bị armature biến dạng khác
    bpy.ops.object.bake(type=kind, use_selected_to_active=False, margin=8)


# ------------------------------------------------------------------ da
def _bone(skel, coords, b, end='head'):
    return mh.joint_pos(skel, coords, skel['bones'][b][end])


def _smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def vertex_masks(coords, skel):
    """Mặt nạ theo hình học (hệ MakeHuman, dm): râu, da đầu (chân tóc), bẩn, môi, móng."""
    v = coords[:13380]
    head_h = _bone(skel, coords, 'head'); head_t = _bone(skel, coords, 'head', 'tail')
    jaw_h = _bone(skel, coords, 'jaw'); jaw_t = _bone(skel, coords, 'jaw', 'tail')
    neck = _bone(skel, coords, 'neck01')
    cx = 0.0
    face = (v[:, 1] > neck[1]) & (np.linalg.norm(v - (head_h + head_t) / 2, axis=1) < 2.2)
    fv = v[face]
    nose = fv[np.argmax(fv[:, 2])]
    eye_l = _bone(skel, coords, 'eye.L'); eye_r = _bone(skel, coords, 'eye.R')
    eye_y = (eye_l[1] + eye_r[1]) / 2
    mouth = (_bone(skel, coords, 'oris05', 'tail') + _bone(skel, coords, 'oris01', 'tail')) / 2
    chin_y = jaw_t[1]
    zc = (head_h[2] + head_t[2]) / 2
    rel = v - np.array([cx, 0, 0])
    # --- râu quai nón ngắn: dưới đường nối tai → khoé miệng, ria mép trên môi
    y = v[:, 1]; z = v[:, 2]; x = np.abs(v[:, 0])
    tz = _smooth(z, zc - 0.15, mouth[2] - 0.1)
    upper = (eye_y - 0.32) * (1 - tz) + (mouth[1] + 0.06) * tz
    cheek = _smooth(upper - y, -0.12, 0.3)
    above_neck = _smooth(y, chin_y - 0.5, chin_y - 0.12)
    front = _smooth(z, zc - 0.12, zc + 0.12)
    beard = cheek * above_neck * front
    must = ((1 - _smooth(x, 0.26, 0.38)) * _smooth(y, mouth[1] + 0.03, mouth[1] + 0.07) * (1 - _smooth(y, nose[1] - 0.15, nose[1] - 0.09))
            * (z > mouth[2] - 0.15))
    beard = np.clip(np.maximum(beard, must * 0.85), 0, 1) * face * (1 - _smooth(x, 0.55, 0.68))
    md = np.sqrt(((v[:, 0] - mouth[0]) / 0.25) ** 2 + ((v[:, 1] - mouth[1]) / 0.13) ** 2)
    lips = (1 - _smooth(md, 0.8, 1.0)) * (v[:, 2] > mouth[2] - 0.3) * face
    beard *= 1 - lips
    # --- da đầu: phía trên đường chân tóc
    brow_y = eye_y + 0.32
    hairline = _smooth(y, brow_y + 0.18, brow_y + 0.42) * (1 - _smooth(z, zc + 0.6, zc + 0.95))
    back = _smooth(y, eye_y - 0.55, eye_y - 0.2) * (1 - _smooth(z, zc - 0.25, zc + 0.15)) * (x < 0.75)
    temple = _smooth(y, eye_y + 0.05, eye_y + 0.35) * (x > 0.62) * (1 - _smooth(z, zc + 0.05, zc + 0.35))
    scalp = np.clip(np.maximum(np.maximum(hairline, back), temple), 0, 1) * (y > neck[1] + 0.3)
    # --- bẩn: bàn chân, cẳng chân, đầu gối, tay
    ankle = (_bone(skel, coords, 'foot.L')[1])
    knee = _bone(skel, coords, 'lowerleg01.L')
    dirt = 1 - _smooth(y, ankle + 0.2, ankle + 2.8)
    dirt = np.maximum(dirt, (1 - _smooth(np.abs(y - knee[1]), 0.1, 0.6)) * 0.45 * (z > knee[2] - 0.2))
    wr = _bone(skel, coords, 'wrist.L')
    hand = _smooth(np.abs(v[:, 0]), abs(wr[0]) - 0.6, abs(wr[0]) - 0.1)
    dirt = np.maximum(dirt, hand * 0.55)
    return dict(beard=beard, scalp=scalp, dirt=dirt, lips=lips,
                _geo=dict(eye_y=eye_y, eye_l=eye_l, eye_r=eye_r, mouth=mouth, nose=nose, zc=zc, chin_y=chin_y, neck=neck, face=face))


def paint_masks(coords, skel, kind, geo):
    """Vẽ mình bằng đất son / phấn trắng (hệ MakeHuman, dm; mặt hướng +z).
    Trả về (mặt nạ màu, mặt nạ đen) theo đỉnh."""
    v = coords[:13380]
    x, y, z = v[:, 0], v[:, 1], v[:, 2]; ax = np.abs(x)
    face = geo['face'].astype(np.float32); eye_y = geo['eye_y']; zc = geo['zc']; mouth = geo['mouth']; nose = geo['nose']
    front = _smooth(z, zc - 0.05, zc + 0.25)
    sp1 = _bone(skel, coords, 'spine01'); sp3 = _bone(skel, coords, 'spine03')
    neck = geo['neck']
    torso_front = (y < neck[1] - 0.15) & (y > sp3[1] - 0.3) & (z > sp1[2] - 0.05) & (ax < 1.3)
    col = np.zeros(len(v), np.float32); blk = np.zeros(len(v), np.float32)
    if kind == 'ochre':
        # hai vạch ngang dưới mắt, một vạch trán, ba vạch chéo trên ngực, vòng bắp tay
        band = lambda c, w: 1 - _smooth(np.abs(y - c), w * 0.6, w)
        col += face * front * band(eye_y - 0.2, 0.08) * (ax > 0.12) * (ax < 0.62)
        col += face * front * band(eye_y - 0.38, 0.065) * (ax > 0.16) * (ax < 0.6)
        col += face * front * band(eye_y + 0.55, 0.08) * (ax < 0.45)
        for k in range(3):
            c = sp1[1] - 0.25 - k * 0.42
            col += torso_front * (1 - _smooth(np.abs(y - c + 0.35 * (x / 1.3)), 0.12, 0.18)) * (ax < 1.1)
        ua = _bone(skel, coords, 'upperarm02.L')
        arm = ax > abs(ua[0]) - 0.2
        col += arm * (1 - _smooth(np.abs(y - ua[1] + 0.2), 0.11, 0.17)) * (y > neck[1] - 1.6)
    elif kind == 'skull':
        # mặt phấn trắng, hốc mắt và mũi đen, vạch răng trên môi, xương sườn trắng trên ngực
        col += face * _smooth(z, zc - 0.25, zc + 0.05) * (y > mouth[1] - 0.45) * (1 - _smooth(ax, 0.62, 0.75))
        for e in (geo['eye_l'], geo['eye_r']):
            d = np.sqrt(((x - e[0]) / 0.3) ** 2 + ((y - e[1] + 0.02) / 0.24) ** 2)
            blk = np.maximum(blk, (1 - _smooth(d, 0.75, 1.0)) * (z > e[2] - 0.35))
        dn = np.sqrt((x / 0.17) ** 2 + ((y - nose[1] - 0.02) / 0.12) ** 2)
        blk = np.maximum(blk, (1 - _smooth(dn, 0.7, 1.0)) * (z > nose[2] - 0.25))
        teeth = (np.abs(np.sin(x * 26)) < 0.35) * (1 - _smooth(np.abs(y - mouth[1]), 0.08, 0.14)) * (ax < 0.24) * (z > mouth[2] - 0.2)
        blk = np.maximum(blk, teeth * 0.9)
        for k in range(4):
            c = sp1[1] - 0.3 - k * 0.3
            col += torso_front * (1 - _smooth(np.abs(y - c - 0.12 * (ax / 1.0) ** 2), 0.075, 0.12)) * (ax > 0.12) * (ax < 1.05)
        col += torso_front * (1 - _smooth(ax, 0.08, 0.13))
    return np.clip(col, 0, 1), np.clip(blk, 0, 1)


HAIR_COL = (0.085, 0.062, 0.046)
PAINT_COL = {'ochre': (0.5, 0.13, 0.06), 'skull': (0.86, 0.83, 0.76)}


def skin_material(body, coords, skel, skin_file='young_lightskinned_male_diffuse3.png', tone=(0.60, 0.42, 0.30), has_beard=True, paint=None):
    from PIL import Image
    tex = os.path.join(mh.ASSETS, 'skins', 'textures', skin_file)
    base = load_img(tex, TEX)[..., :3]
    m = vertex_masks(coords, skel)
    mk = bake_vertex_masks(body, np.stack([m['beard'], m['scalp'], m['dirt']], -1), 'masks1')
    mk2 = bake_vertex_masks(body, np.stack([m['lips'], np.zeros_like(m['lips']), np.zeros_like(m['lips'])], -1), 'masks2')
    if paint:
        pc, pb = paint_masks(coords, skel, paint, m['_geo'])
        mk3 = bake_vertex_masks(body, np.stack([pc, pb, np.zeros_like(pc)], -1), 'masks3')
    beard, scalp, dirt, lips = mk[..., 0], mk[..., 1], mk[..., 2], mk2[..., 0]
    if not has_beard: beard = beard * 0
    save_img(np.clip(mk[..., :3], 0, 1), os.path.join(WORK, 'dbg_masks.png'))
    beard = np.clip(blur(beard, 3), 0, 1); scalp = np.clip(blur(scalp, 4), 0, 1)
    dirt = np.clip(blur(dirt, 6), 0, 1); lips = np.clip(blur(lips, 2), 0, 1)
    ao = bake_ao(body, [], 'ao_body')
    ao = np.clip(ao, 0, 1)
    S = TEX
    # rám nắng: giảm độ sáng, đẩy sang nâu ấm, giữ chi tiết ảnh gốc
    lum = base.mean(-1, keepdims=True)
    island0 = (np.abs(base - base[4, 4]).sum(-1) > 0.02)
    m0 = base[island0].mean(0)
    col = base * (np.array(tone) / m0)[None, None, :]
    # da không đều màu nhẹ: vết nắng
    col *= (1 + 0.025 * noise(S, 40, 3)[..., None])
    # môi: hồng nâu
    col = col * (1 - lips[..., None] * 0.25) + np.array([0.5, 0.3, 0.26]) * lips[..., None] * 0.25
    # râu lún phún + chân tóc: chấm sợi tối
    dots = np.random.default_rng(7).random((S, S)) < 0.32
    stub = blur(dots.astype(np.float32), 0.7)
    stub = np.clip(stub / stub.max() * 2.2, 0, 1)
    hair_col = np.array([0.055, 0.04, 0.032])
    bm = np.clip(beard * (0.4 + 0.6 * stub), 0, 1) * 0.55
    col = col * (1 - bm[..., None]) + hair_col * bm[..., None]
    sm = np.clip(scalp * (0.7 + 0.3 * stub), 0, 1)
    col = col * (1 - sm[..., None] * 0.9) + hair_col * sm[..., None] * 0.9
    # bẩn đất
    dn = np.clip(0.5 + 0.5 * noise(S, 10, 9), 0, 1)
    dm = np.clip(dirt * (0.35 + 0.65 * dn), 0, 1) * 0.55
    col = col * (1 - dm[..., None]) + np.array([0.28, 0.2, 0.13]) * dm[..., None] * (0.7 + 0.3 * lum)
    # vẽ mình: lớp màu khô, loang, sát da (giữ nếp da bên dưới)
    paint_m = np.zeros((S, S), np.float32)
    if paint:
        pc = np.clip(blur(mk3[..., 0], 2.5), 0, 1); pb = np.clip(blur(mk3[..., 1], 2), 0, 1)
        # lớp sơn gần như phủ kín, chỉ hơi mỏng ở vài chỗ; không để tàn nhang/lỗ chân lông lộ qua thành đốm
        grain = np.clip(0.93 + 0.07 * noise(S, 6, 31), 0, 1)
        pa = np.clip(pc * 1.3, 0, 1) * grain
        ls = blur(lum[..., 0], 12)
        pcol = np.array(PAINT_COL[paint]) * (0.88 + 0.12 * ls / (ls.mean() + 1e-3))[..., None]
        col = col * (1 - pa[..., None]) + pcol * pa[..., None]
        ba = np.clip(pb * 1.3, 0, 1) * grain
        col = col * (1 - ba[..., None] * 0.92) + np.array([0.025, 0.02, 0.018]) * ba[..., None] * 0.92
        paint_m = np.maximum(pa, ba)
    # bóng hốc
    col *= (0.72 + 0.28 * ao)[..., None]
    col = np.clip(col, 0, 1)
    # ----- pháp tuyến: lỗ chân lông + nếp nhỏ + gốc râu
    pores = noise(S, 0.7, 11) * 0.25 + noise(S, 1.8, 12) * 0.2 + noise(S, 6, 13) * 0.15
    pores -= 0.35 * np.clip(blur((np.random.default_rng(5).random((S, S)) < 0.03).astype(np.float32), 0.7) * 6, 0, 1)
    hgt = pores * (1 - 0.6 * lips) + stub * (beard + scalp) * 0.4
    nrm = height_to_normal(hgt, 0.6)
    # ----- độ nhám: da 0.58, chữ T bóng hơn, môi 0.38, râu/da đầu nhám
    rough = 0.58 + 0.06 * noise(S, 4, 21) - 0.18 * lips + 0.15 * np.maximum(beard, scalp) + 0.1 * dirt + 0.25 * paint_m
    rough = np.clip(rough, 0.25, 0.95)
    # vùng ngoài đảo UV: kéo màu để tránh đường nối
    island = (ao > 0.01).astype(np.float32)
    col = dilate(col, island)
    pd = os.path.join(WORK, 'tex'); os.makedirs(pd, exist_ok=True)
    fc = save_img(col, os.path.join(pd, 'skin_color.jpg'), 92)
    fn = save_img(nrm, os.path.join(pd, 'skin_normal.jpg'), 92)
    orm = np.stack([ao * 0 + 1, rough, np.zeros_like(rough)], -1)   # glTF: G = nhám, B = kim loại
    fr = save_img(orm, os.path.join(pd, 'skin_orm.jpg'), 92)
    make_pbr(body, 'Skin', fc, fn, fr, normal_strength=0.5, sss=True)
    return dict(beard_uv=beard, beard_v=m['beard'], scalp_uv=scalp, scalp_v=m['scalp'])


def make_pbr(ob, name, color, normal=None, orm=None, rough=None, metal=0.0, alpha=None, blend='OPAQUE', normal_strength=1.0, sss=False, tint=None, emissive=None, double=False, cutoff=0.5):
    mat = bpy.data.materials.new(name); mat.use_nodes = True
    nt = mat.node_tree; bsdf = nt.nodes['Principled BSDF']
    if isinstance(color, str):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(color)
        if tint:
            mm = nt.nodes.new('ShaderNodeMix'); mm.data_type = 'RGBA'; mm.blend_type = 'MULTIPLY'; mm.inputs['Factor'].default_value = 1
            nt.links.new(t.outputs['Color'], mm.inputs[6]); mm.inputs[7].default_value = (tint, tint, tint, 1)
            nt.links.new(mm.outputs[2], bsdf.inputs['Base Color'])
        else:
            nt.links.new(t.outputs['Color'], bsdf.inputs['Base Color'])
        if alpha == 'tex':
            if blend == 'CLIP':
                gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = cutoff
                nt.links.new(t.outputs['Alpha'], gt.inputs[0]); nt.links.new(gt.outputs[0], bsdf.inputs['Alpha'])
            else:
                nt.links.new(t.outputs['Alpha'], bsdf.inputs['Alpha'])
    else:
        bsdf.inputs['Base Color'].default_value = (*color, 1)
    if normal:
        tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = bpy.data.images.load(normal); tn.image.colorspace_settings.name = 'Non-Color'
        nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = normal_strength
        nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    if orm:
        tr = nt.nodes.new('ShaderNodeTexImage'); tr.image = bpy.data.images.load(orm); tr.image.colorspace_settings.name = 'Non-Color'
        sp = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tr.outputs['Color'], sp.inputs[0])
        nt.links.new(sp.outputs['Green'], bsdf.inputs['Roughness'])
        nt.links.new(sp.outputs['Blue'], bsdf.inputs['Metallic'])
    else:
        bsdf.inputs['Roughness'].default_value = rough if rough is not None else 0.6
        bsdf.inputs['Metallic'].default_value = metal
    if sss:
        bsdf.inputs['Subsurface Weight'].default_value = 0.15
        bsdf.inputs['Subsurface Radius'].default_value = (1.0, 0.35, 0.2)
        bsdf.inputs['Subsurface Scale'].default_value = 0.01
    bsdf.inputs['Specular IOR Level'].default_value = 0.5
    if blend != 'OPAQUE':
        mat.blend_method = 'HASHED' if blend in ('HASHED', 'CLIP') else 'BLEND'
        try: mat.surface_render_method = 'DITHERED' if blend in ('HASHED', 'CLIP') else 'BLENDED'
        except Exception: pass
    mat.use_backface_culling = not double
    ob.data.materials.clear(); ob.data.materials.append(mat)
    return mat


def recolor_hair(src, dst, col=None):
    col = col or HAIR_COL
    a = load_img(src)
    rgb, al = a[..., :3], a[..., 3] if a.shape[-1] == 4 else np.ones(a.shape[:2])
    lum = rgb.mean(-1, keepdims=True)
    l2 = lum / (lum[al > 0.5].mean() + 1e-3)
    # điểm ảnh trong suốt mang màu trung bình, tránh viền trắng khi lọc ảnh
    l2 = np.where(al[..., None] > 0.05, np.clip(l2, 0, 1.6), 1.0)
    out = np.array(col)[None, None, :] * (0.3 + 1.35 * l2 ** 1.3)
    out = np.concatenate([np.clip(out, 0, 1), al[..., None]], -1)
    save_img(out, dst)
    hgt = blur(lum[..., 0], 0.6)
    return dst, hgt


def asset_material(ob, name, m, d):
    pd = os.path.join(WORK, 'tex'); os.makedirs(pd, exist_ok=True)
    dt = m.get('diffuseTexture')
    path = os.path.join(d, dt) if dt else None
    if path and not os.path.exists(path):
        alt = os.path.join(d, os.path.basename(dt))
        path = alt if os.path.exists(alt) else None
    if name == 'Eyes':
        # mống mắt gốc ngả đỏ → nhuộm nâu sẫm tự nhiên theo độ sáng
        src = load_img(path)[..., :3]
        r, g, b_ = src[..., 0], src[..., 1], src[..., 2]
        iris = np.clip((r - np.maximum(g, b_) * 1.25) / 0.15, 0, 1)[..., None]
        lum = src.mean(-1, keepdims=True)
        brown = np.array([0.36, 0.22, 0.11]) * np.clip(lum / 0.25, 0, 1.6) ** 0.9
        path = save_img(src * (1 - iris) + brown * iris, os.path.join(pd, 'eye_brown.jpg'))
        make_pbr(ob, 'Eyes', path, rough=0.25, sss=False)
        # giác mạc: các mặt dùng vùng UV góc dưới phải → vật liệu trong suốt, bóng
        cm = bpy.data.materials.new('Cornea'); cm.use_nodes = True
        b = cm.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (1, 1, 1, 1); b.inputs['Roughness'].default_value = 0.02
        b.inputs['Alpha'].default_value = 0.06; b.inputs['Specular IOR Level'].default_value = 1.0
        cm.blend_method = 'BLEND'
        try: cm.surface_render_method = 'BLENDED'
        except Exception: pass
        ob.data.materials.append(cm)
        uvl = ob.data.uv_layers[0]
        for poly in ob.data.polygons:
            u = sum(uvl.data[li].uv[0] for li in poly.loop_indices) / poly.loop_total
            v = sum(uvl.data[li].uv[1] for li in poly.loop_indices) / poly.loop_total
            if u > 0.8 and v < 0.2: poly.material_index = 1
    elif name in ('Eyebrows', 'Eyelashes'):
        src = load_img(path)
        al = src[..., 3] if src.shape[-1] == 4 else src.mean(-1)
        out = np.concatenate([np.ones(src.shape[:2] + (3,)) * np.array([0.04, 0.03, 0.025]), al[..., None]], -1)
        p = save_img(out, os.path.join(pd, name.lower() + '.png'))
        make_pbr(ob, name, p, rough=0.7, alpha='tex', blend='BLEND', double=True)
    elif name == 'Hair':
        p, hgt = recolor_hair(path, os.path.join(pd, 'hair_color.png'))
        n = save_img(height_to_normal(hgt, 3.0), os.path.join(pd, 'hair_normal.jpg'))
        make_pbr(ob, 'Hair', p, normal=n, rough=0.36, alpha='tex', blend='HASHED', double=True)
    elif name == 'Teeth':
        make_pbr(ob, 'Teeth', path, rough=0.3, tint=1.35)
    elif name == 'Tongue':
        make_pbr(ob, 'Tongue', path, rough=0.35)
    else:
        # quần áo / giày: màu + pháp tuyến (nếu có)
        nt = m.get('normalmapTexture')
        npath = os.path.join(d, os.path.basename(nt)) if nt else None
        if npath and not os.path.exists(npath): npath = None
        if npath:
            make_pbr(ob, name, path or (0.5, 0.5, 0.5), normal=npath, rough=0.8 if name != 'Shoes' else 0.55)
        else:
            make_pbr(ob, name, path or (0.5, 0.5, 0.5))


def beard_shells(body, beard_v, beard_uv, **kw):
    return hair_shells(body, beard_v, np.clip(blur(beard_uv, 10), 0, 1) ** 1.3, 'Beard', layers=6, length=0.0026, color=(0.2, 0.135, 0.09), density=0.05, gravity=(0, 0, -0.0012), seed=3)


def hair_shells(body, mask_v, mask_uv, name, layers=7, length=0.0034, color=(0.075, 0.052, 0.038), density=0.12, gravity=0.002, seed=3, streak=0):
    """Lông/tóc ngắn kiểu lớp vỏ sợi: các lớp lưới bám da, alpha = chiều cao sợi; lớp ngoài chỉ còn sợi dài."""
    import bmesh
    S = mask_uv.shape[0]
    rng = np.random.default_rng(seed)
    hgt = np.zeros((S, S), np.float32)
    n = int(S * S * density)
    ys = rng.integers(0, S, n); xs = rng.integers(0, S, n)
    hv = rng.random(n) ** 0.6
    taps = [(0, 0, 1.0), (0, 1, 0.7)] + [(k, 0, 1 - k / (streak + 1)) for k in range(1, streak + 1)]
    for dy, dx, f in taps:
        np.maximum.at(hgt, ((ys + dy) % S, (xs + dx) % S), (hv * f).astype(np.float32))
    dens = np.clip(mask_uv * 1.1, 0, 1)
    # mép vùng lông thưa dần về 0 để không lộ đường cắt của lưới
    edge = np.clip((dens - 0.08) / 0.5, 0, 1) ** 1.5
    alpha = hgt * (0.35 + 0.65 * dens) * edge
    alpha *= (rng.random((S, S)) < (0.05 + 0.8 * edge * dens ** 1.2))
    col = np.ones((S, S, 3), np.float32) * np.array(color)
    col *= (0.7 + 0.7 * rng.random((S, S)) ** 2)[..., None]
    img = np.concatenate([col, alpha[..., None]], -1)
    pd = os.path.join(WORK, 'tex'); os.makedirs(pd, exist_ok=True)
    path = save_img(img, os.path.join(pd, name.lower() + '_shell.png'))
    keep = mask_v > 0.04
    shells = []
    me0 = body.data
    nrm = np.array([v.normal for v in me0.vertices])
    co0 = np.array([v.co for v in me0.vertices])
    for k in range(layers):
        t = (k + 1) / layers
        ob = body.copy(); ob.data = me0.copy(); ob.name = f'{name}{k}'
        bpy.context.scene.collection.objects.link(ob)
        for mname in [m.name for m in ob.modifiers if m.type != 'ARMATURE']: ob.modifiers.remove(ob.modifiers[mname])
        co = co0 + nrm * (length * t) * np.clip(mask_v, 0.35, 1)[:, None] + np.array(gravity) * t * t
        ob.data.vertices.foreach_set('co', co.astype(np.float32).ravel())
        bm = bmesh.new(); bm.from_mesh(ob.data)
        bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep[v.index]], context='VERTS')
        bm.to_mesh(ob.data); bm.free()
        make_pbr(ob, f'{name}L{k}', path, rough=0.55, alpha='tex', blend='CLIP', double=True, cutoff=0.06 + 0.8 * t)
        shells.append(ob)
    bpy.ops.object.select_all(action='DESELECT')
    for o in shells: o.select_set(True)
    bpy.context.view_layer.objects.active = shells[0]
    bpy.ops.object.join()
    shells[0].name = name
    return shells[0]
