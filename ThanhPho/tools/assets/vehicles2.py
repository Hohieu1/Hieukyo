"""Phương tiện giao thông Hà Nội — bộ đầy đủ (Blender, mặt cong subdivision).

Xe máy (hình dáng gần các dòng phổ biến ở Việt Nam, KHÔNG gắn tên/logo hãng):
  moto_wave     xe số phổ thông (bánh 17", yếm hẹp, máy lộ, gác chân, giảm xóc đôi)
  moto_sirius   xe số dáng thể thao (đầu đèn trên yếm, đuôi vuốt)
  moto_exciter  xe côn tay (bình xăng gồ giữa, đầu nhọn, đuôi vểnh, bánh to, phuộc đơn sau)
  moto_vision   tay ga nhỏ gọn (bánh 14", thân mảnh)
  moto_airblade tay ga thể thao (thân góc cạnh, ốp đen, đuôi cao)
  moto_lead     tay ga cỡ lớn (thân bầu rộng, sàn dài, bánh 12")
  moto_escooter xe máy điện (thân tròn, không ống xả, mô-tơ trong bánh sau, pin dưới sàn)
Ô tô: car_taxi (sedan + hộp đèn TAXI trên nóc), car_family (xe gia đình 7 chỗ), car_ride (hatchback xe công nghệ),
      truck (xe tải nhẹ thùng kín giao hàng), bus (xe buýt thành phố ~10,5 m, biển LED tuyến, 2 cửa).
Mỗi tệp: nút 'body' (gộp) + bánh xe tách riêng ('wheel_*', gốc ở trục để quay) + cửa xe buýt ('door_*') để mở/đóng.
Vật liệu chứa 'paint' nhuộm theo từng xe; 'led_sign' là bảng LED (trò chơi vẽ số tuyến lên đó).
Quy ước: đầu xe hướng -Y (Blender) = +Z (glTF); gốc ở mặt đất giữa xe; bên phải xe là -X.

python vehicles2.py -- <thư mục ra>   (ONLY=moto_wave,bus,... để chọn)"""
import bpy, bmesh, sys, os, math, json
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vehicles as V
from vehicles import mat, cage, section, prim, tube, rrect, apply_mods, cut_arches, common_mats

OUT = sys.argv[-1]
os.makedirs(OUT, exist_ok=True)
META = {}


def wheel_obj(name, y, r, tire_r, width, M, x=0.0, style='cast', spokes=5):
    """Một bánh xe (lốp + vành + đùm [+ nan/căm]) gộp thành một vật, gốc ở trục."""
    parts = []
    t = prim('torus', M['tire'], major_radius=r - tire_r, minor_radius=tire_r, major_segments=30, minor_segments=10, location=(0, 0, 0))
    t.rotation_euler = (0, math.pi / 2, 0); t.scale = (1, 1, width / (2 * tire_r)); parts.append(t)
    rr = r - tire_r * 1.7
    rim = prim('torus', M['rim'], major_radius=rr, minor_radius=0.012, major_segments=28, minor_segments=6, location=(0, 0, 0))
    rim.rotation_euler = (0, math.pi / 2, 0); rim.scale = (1, 1, width * 0.45 / 0.024); parts.append(rim)
    hub = prim('cylinder', M['chrome'], vertices=14, radius=0.045 if style != 'hubmotor' else rr * 0.8, depth=width * 1.05, location=(0, 0, 0))
    hub.rotation_euler = (0, math.pi / 2, 0); parts.append(hub)
    if style == 'cast':
        for k in range(spokes):
            a = 2 * math.pi * k / spokes
            p0 = Vector((0, math.cos(a) * 0.04, math.sin(a) * 0.04)); p1 = Vector((0, math.cos(a + 0.25) * rr, math.sin(a + 0.25) * rr))
            parts.append(tube(p0, p1, 0.011, M['rim'], 6))
    elif style == 'spoke':
        for k in range(18):
            a = 2 * math.pi * k / 18; sx = 0.018 if k % 2 else -0.018
            parts.append(tube((sx, math.cos(a) * 0.04, math.sin(a) * 0.04), (0, math.cos(a + 0.5) * rr, math.sin(a + 0.5) * rr), 0.0025, M['chrome'], 4))
    elif style == 'disc':      # vành ô tô
        d = prim('cylinder', M['rim'], vertices=24, radius=rr, depth=width * 0.6, location=(0, 0, 0))
        d.rotation_euler = (0, math.pi / 2, 0); parts.append(d)
    for o in parts:
        bpy.context.view_layer.objects.active = o
        for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts: o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    w = bpy.context.active_object; w.name = name
    w.location = (x, y, r)
    return w


def export(name, body_objs, extras, decimate_to=12000, meta=None):
    """Gộp thân, giữ bánh/cửa riêng (gốc tại chỗ), xuất GLB."""
    for o in body_objs:
        bpy.context.view_layer.objects.active = o
        for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
    bpy.ops.object.select_all(action='DESELECT')
    for o in body_objs: o.select_set(True)
    bpy.context.view_layer.objects.active = body_objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join()
    body = bpy.context.active_object; body.name = 'body'
    n = sum(len(p.vertices) - 2 for p in body.data.polygons)
    if decimate_to and n > decimate_to:
        d = body.modifiers.new('dec', 'DECIMATE'); d.ratio = decimate_to / n
        bpy.ops.object.modifier_apply(modifier='dec')
    bpy.ops.object.shade_auto_smooth(angle=math.radians(40))
    tris = sum(len(p.vertices) - 2 for p in body.data.polygons)
    for e in extras:
        bpy.context.view_layer.objects.active = e
        for md in list(e.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
        tris += sum(len(p.vertices) - 2 for p in e.data.polygons)
    bpy.ops.object.select_all(action='DESELECT')
    body.select_set(True)
    for e in extras: e.select_set(True)
    path = f'{OUT}/{name}.glb'
    bpy.ops.export_scene.gltf(filepath=path, use_selection=True, export_format='GLB', export_yup=True, export_apply=True,
                              export_materials='EXPORT', export_animations=False)
    META[name] = dict(meta or {}, tris=tris)
    print('->', name, tris, 'tam giác', os.path.getsize(path) // 1024, 'KB', flush=True)


def mats():
    M = common_mats()
    M['metal'] = mat('engine_metal', (0.35, 0.35, 0.37), 0.8, 0.4)
    M['dark'] = mat('plastic_dark', (0.08, 0.08, 0.09), 0.0, 0.5)
    M['led'] = mat('led_sign', (0.05, 0.03, 0.0), 0.0, 0.4, emit=(1.0, 0.55, 0.05))
    M['white'] = mat('body_white', (0.9, 0.9, 0.88), 0.1, 0.35)
    M['trim'] = mat('paint2_trim', (0.75, 0.1, 0.08), 0.2, 0.35)
    M['glass'] = mat('glass_dark', (0.03, 0.04, 0.05), 0.6, 0.05)
    return M


def handlebar(M, y, z, half=0.36, mirrors=True, cover=None):
    objs = []
    for sx in (-1, 1):
        objs.append(tube((0.12 * sx, y, z), (half * sx, y + 0.02, z - 0.01), 0.016, M['black']))
        objs.append(tube((half * 0.82 * sx, y + 0.02, z - 0.01), (half * 1.02 * sx, y + 0.02, z - 0.01), 0.022, M['black']))
        objs.append(tube((half * 0.7 * sx, y + 0.0, z + 0.0), (half * 0.95 * sx, y - 0.06, z + 0.0), 0.006, M['chrome']))   # tay phanh
        if mirrors:
            objs.append(tube((0.2 * sx, y, z + 0.03), (0.26 * sx, y + 0.04, z + 0.26), 0.007, M['chrome']))
            mr = prim('uv_sphere', M['chrome'], segments=12, ring_count=8, radius=0.05, location=(0.27 * sx, y + 0.04, z + 0.28))
            mr.scale = (1.1, 0.35, 0.7); objs.append(mr)
    return objs


def plate_tail(M, y, z, tail_w=1.6):
    tl = prim('uv_sphere', M['tail'], segments=12, ring_count=6, radius=0.05, location=(0, y, z))
    tl.scale = (tail_w, 0.4, 0.6)
    pl = prim('cube', M['plate'], size=1, location=(0, y + 0.03, z - 0.14)); pl.scale = (0.19, 0.01, 0.14)
    return [tl, pl]


# ------------------------------------------------------------------ xe số / côn tay
def underbone(name, sport=False, exciter=False):
    V.reset(); M = mats(); objs = []
    yf, yr = (-0.66, 0.62) if not exciter else (-0.7, 0.64)
    r = 0.30 if not exciter else 0.31
    # phuộc trước + đầu
    head_y, head_z = yf + 0.16, 0.98
    for sx in (-1, 1):
        objs.append(tube((0.07 * sx, yf, r), (0.06 * sx, head_y, head_z - 0.05), 0.022, M['chrome'] if not exciter else M['dark']))
    # chắn bùn trước
    objs.append(cage('fender', lambda: [section(yf - 0.2, r + 0.1, r + 0.14, 0.12), section(yf, r + 0.17, r + 0.21, 0.13),
                                        section(yf + 0.2, r + 0.1, r + 0.14, 0.12)], M['paint'] if not exciter else M['dark'], level=1))
    if exciter:
        # đầu đèn nhọn kiểu chữ V + kính chắn gió nhỏ
        objs.append(cage('cowl', lambda: [section(head_y - 0.14, 0.86, 0.98, 0.12, 0.08), section(head_y - 0.02, 0.8, 1.08, 0.34, 0.2, 0.15),
                                          section(head_y + 0.12, 0.78, 1.06, 0.36, 0.24)], M['paint']))
        hl = prim('uv_sphere', M['light'], segments=12, ring_count=6, radius=0.05, location=(0, head_y - 0.12, 0.93)); hl.scale = (2.2, 0.6, 0.5); objs.append(hl)
        objs.append(cage('screen', lambda: [section(head_y - 0.02, 1.06, 1.16, 0.2, 0.12), section(head_y + 0.06, 1.1, 1.18, 0.18, 0.1)], M['glass'], level=1))
        # bình xăng gồ giữa
        objs.append(cage('tank', lambda: [section(head_y + 0.14, 0.62, 0.94, 0.30, 0.18, 0.2), section(-0.1, 0.58, 0.92, 0.34, 0.24, 0.25),
                                          section(0.08, 0.6, 0.84, 0.26, 0.2)], M['paint']))
        # đuôi vểnh
        objs.append(cage('tail', lambda: [section(0.08, 0.5, 0.82, 0.26, 0.22), section(0.45, 0.62, 0.9, 0.24, 0.18), section(0.82, 0.84, 0.96, 0.12, 0.08)], M['paint']))
        objs.append(cage('seat', lambda: [section(0.02, 0.83, 0.9, 0.26, 0.22), section(0.3, 0.85, 0.93, 0.26, 0.2), section(0.6, 0.9, 0.97, 0.18, 0.14)], M['seat']))
        objs += plate_tail(M, 0.84, 0.92, 1.3)
        # phuộc đơn sau
        objs.append(tube((0, 0.15, 0.38), (0, 0.3, 0.72), 0.03, M['trim']))
    else:
        # ốp đầu tay lái (xe số) + đèn
        objs.append(cage('head', lambda: [section(head_y - 0.08, 0.96, 1.08, 0.26, 0.2), section(head_y + 0.04, 0.95, 1.12, 0.42, 0.32, 0.2),
                                          section(head_y + 0.12, 0.97, 1.06, 0.26, 0.2)], M['paint']))
        if sport:
            hl = prim('uv_sphere', M['light'], segments=14, ring_count=6, radius=0.06, location=(0, head_y - 0.08, 0.74)); hl.scale = (1.6, 0.5, 0.6); objs.append(hl)
        else:
            hl = prim('uv_sphere', M['light'], segments=14, ring_count=6, radius=0.065, location=(0, head_y - 0.08, 1.02)); hl.scale = (1.5, 0.5, 0.6); objs.append(hl)
        # yếm hẹp
        objs.append(cage('shield', lambda: [section(head_y - 0.04, 0.42, 0.94, 0.26, 0.2, 0.15), section(head_y + 0.08, 0.40, 0.92, 0.34, 0.22, 0.2),
                                            section(head_y + 0.18, 0.44, 0.86, 0.2, 0.14)], M['paint']))
        # dầm dưới (xương sống) nối yếm → thân sau
        objs.append(cage('spine', lambda: [section(head_y + 0.16, 0.42, 0.56, 0.14), section(-0.15, 0.40, 0.52, 0.16), section(0.05, 0.46, 0.6, 0.18)], M['paint'], level=1))
        # thân sau dưới yên
        rear_top = 0.8 if sport else 0.78
        objs.append(cage('rear', lambda: [section(0.0, 0.46, 0.74, 0.24, 0.22), section(0.3, 0.5, rear_top, 0.30, 0.26, 0.1),
                                          section(0.62, 0.56, rear_top, 0.24, 0.2), section(0.86 if sport else 0.8, 0.66, rear_top - 0.02, 0.12, 0.08)], M['paint']))
        objs.append(cage('seat', lambda: [section(-0.08, 0.74, 0.83, 0.24, 0.2), section(0.3, 0.77, 0.87, 0.28, 0.24, 0.1), section(0.7, 0.77, 0.84, 0.2, 0.16)], M['seat']))
        objs += plate_tail(M, 0.84 if sport else 0.8, 0.72, 1.5 if sport else 1.8)
        for sx in (-1, 1):   # giảm xóc đôi
            objs.append(tube((0.12 * sx, yr, r + 0.02), (0.13 * sx, 0.5, 0.68), 0.022, M['chrome']))
    # động cơ + xi lanh + ốp xích + càng sau
    eng = prim('cube', M['metal'], size=1, location=(0, -0.08, 0.32)); eng.scale = (0.24, 0.32, 0.22); objs.append(eng)
    bev = eng.modifiers.new('b', 'BEVEL'); bev.width = 0.04; bev.segments = 3
    cyl = prim('cylinder', M['metal'], vertices=14, radius=0.07, depth=0.2, location=(0, -0.26, 0.42)); cyl.rotation_euler = (math.radians(70), 0, 0); objs.append(cyl)
    objs.append(cage('chain', lambda: [section(-0.02, 0.26, 0.36, 0.06), section(yr, 0.26, 0.34, 0.05)], M['dark'], level=1))
    for sx in (-1, 1):
        objs.append(tube((0.1 * sx, 0.05, 0.3), (0.1 * sx, yr, r), 0.02, M['dark']))
        objs.append(tube((0.2 * sx, 0.0, 0.3), (0.3 * sx, 0.0, 0.3), 0.012, M['black']))           # gác chân
        objs.append(tube((0.18 * sx, 0.42, 0.42), (0.27 * sx, 0.45, 0.42), 0.012, M['black']))      # gác chân sau
    # ống xả bên phải (-X)
    objs.append(tube((-0.06, -0.2, 0.26), (-0.14, 0.15, 0.24), 0.025, M['chrome']))
    objs.append(tube((-0.14, 0.1, 0.27 if not exciter else 0.32), (-0.16, 0.72, 0.34 if not exciter else 0.5), 0.045 if not exciter else 0.055,
                     M['chrome'] if not exciter else M['dark'], 14))
    # chắn bùn sau
    objs.append(cage('rfender', lambda: [section(yr - 0.1, r + 0.08, r + 0.12, 0.1), section(yr + 0.12, r + 0.12, r + 0.16, 0.11)], M['dark'], level=1))
    objs += handlebar(M, head_y + 0.06, 1.06 if not exciter else 1.02, 0.34 if not exciter else 0.36)
    objs.append(tube((0.06, 0.05, 0.22), (0.1, 0.12, 0.0), 0.013, M['black']))
    style = 'spoke' if (not sport and not exciter) else 'cast'
    wf = wheel_obj('wheel_f', yf, r, 0.045 if not exciter else 0.055, 0.075 if not exciter else 0.1, M, style=style, spokes=5 if not exciter else 6)
    wr = wheel_obj('wheel_r', yr, r, 0.05 if not exciter else 0.07, 0.085 if not exciter else 0.13, M, style=style, spokes=5 if not exciter else 6)
    export(name, objs, [wf, wr], 9000, dict(kind='moto', seat=[0, 0.84 if exciter else 0.8, 0.25], seat2=[0, 0.86, 0.5], bar=[0, 1.05, head_y + 0.06],
                                        wheels=dict(wheel_f=[0, r, yf], wheel_r=[0, r, yr]), r=r, length=1.9))


# ------------------------------------------------------------------ xe tay ga (tham số)
def scooter_v(name, rf=0.25, rr=0.25, L=1.0, W=1.0, H=1.0, boxy=0.0, sharp=0.0, rear_hi=0.0, electric=False, black_panels=False):
    V.reset(); M = mats(); objs = []
    yf, yr = -0.72 * L, 0.6 * L
    P = M['paint']; D = M['dark'] if black_panels else M['paint']
    bulge = 0.12 * (1 - sharp) + 0.15 * boxy
    objs.append(cage('rear', lambda: [
        section(0.02 * L, 0.28, 0.62 * H, 0.30 * W, 0.30 * W, bulge),
        section(0.25 * L, 0.30, (0.76 + rear_hi * 0.5) * H, (0.36 + 0.06 * boxy) * W, (0.34 + 0.06 * boxy) * W, bulge),
        section(0.55 * L, 0.36, (0.8 + rear_hi) * H, (0.34 + 0.08 * boxy) * W, (0.3 + 0.06 * boxy) * W, bulge),
        section(0.82 * L, 0.5 + rear_hi * 0.5, (0.78 + rear_hi * 1.4) * H, (0.2 + 0.1 * boxy - 0.06 * sharp) * W, (0.16 + 0.08 * boxy - 0.06 * sharp) * W),
    ], P))
    if black_panels:
        objs.append(cage('side', lambda: [section(0.1 * L, 0.3, 0.5, 0.37 * W, 0.37 * W), section(0.5 * L, 0.36, 0.56, 0.36 * W, 0.36 * W)], D, level=1))
    objs.append(cage('floor', lambda: [section(-0.42 * L, 0.22, 0.33, (0.30 + 0.06 * boxy) * W), section(-0.1 * L, 0.22, 0.32, (0.34 + 0.06 * boxy) * W),
                                       section(0.08 * L, 0.24, 0.40, (0.30 + 0.04 * boxy) * W)], M['black'], level=1))
    if electric:   # pin dưới sàn
        objs.append(cage('battery', lambda: [section(-0.35 * L, 0.16, 0.24, 0.26 * W), section(0.05 * L, 0.16, 0.25, 0.28 * W)], D, level=1))
    objs.append(cage('shield', lambda: [
        section(-0.40 * L, 0.28, 0.96 * H, (0.40 + 0.08 * boxy) * W, (0.30 + 0.06 * boxy) * W, 0.15 + 0.1 * boxy),
        section(-0.52 * L, 0.30, 0.98 * H, (0.44 + 0.08 * boxy) * W, (0.28 + 0.06 * boxy) * W, 0.25 - 0.15 * sharp),
        section(-0.62 * L, 0.42, (0.92 - 0.06 * sharp) * H, (0.30 - 0.1 * sharp) * W, (0.18 - 0.08 * sharp) * W, 0.2),
    ], P))
    objs.append(cage('head', lambda: [section(-0.40 * L, 0.98 * H, 1.10 * H, 0.30 * W, 0.22 * W),
                                      section(-0.52 * L, 0.96 * H, 1.12 * H, (0.52 + 0.06 * boxy) * W, (0.40 - 0.1 * sharp) * W, 0.2 - 0.15 * sharp),
                                      section(-0.62 * L - 0.04 * sharp, 0.97 * H, 1.06 * H, (0.30 - 0.12 * sharp) * W, (0.20 - 0.1 * sharp) * W)], P))
    objs.append(cage('seat', lambda: [section(-0.02 * L, 0.76 * H, 0.86 * H, 0.30 * W, 0.26 * W), section(0.30 * L, (0.78 + rear_hi * 0.3) * H, (0.90 + rear_hi * 0.3) * H, (0.34 + 0.04 * boxy) * W, (0.30 + 0.04 * boxy) * W, 0.1),
                                      section(0.68 * L, (0.8 + rear_hi * 0.8) * H, (0.88 + rear_hi * 0.8) * H, 0.24 * W, 0.20 * W)], M['seat']))
    objs.append(cage('fender', lambda: [section(yf - 0.15, rf + 0.17, rf + 0.22, 0.14), section(yf + 0.0, rf + 0.25, rf + 0.3, 0.16), section(yf + 0.16, rf + 0.21, rf + 0.26, 0.15)], D, level=1))
    objs.append(tube((0, yf, rf), (0, -0.56 * L, 0.98 * H), 0.03, M['chrome']))
    objs += handlebar(M, -0.5 * L, 1.04 * H)
    if sharp > 0.3:
        for sx in (-1, 1):
            hl = prim('uv_sphere', M['light'], segments=12, ring_count=6, radius=0.05, location=(0.09 * sx, -0.64 * L, 0.98 * H)); hl.scale = (1.6, 0.5, 0.45); objs.append(hl)
    else:
        hl = prim('uv_sphere', M['light'], segments=16, ring_count=8, radius=0.07, location=(0, -0.66 * L, 1.03 * H)); hl.scale = (1.4, 0.5, 0.7); objs.append(hl)
    objs += plate_tail(M, 0.82 * L + 0.02, (0.66 + rear_hi) * H, 1.6 + boxy)
    if not electric:
        objs.append(tube((-0.17, 0.1 * L, 0.24), (-0.19, 0.72 * L, 0.34), 0.045, M['chrome'], 14))
        objs.append(tube((0.12, 0.1 * L, 0.3), (0.13, 0.4 * L, 0.6), 0.025, M['chrome']))       # giảm xóc
    objs.append(tube((0.05, 0.05, 0.22), (0.05, 0.12, 0.0), 0.015, M['black']))
    wf = wheel_obj('wheel_f', yf, rf, 0.055, 0.1, M, style='cast', spokes=5)
    wr = wheel_obj('wheel_r', yr, rr, 0.06, 0.11, M, style='hubmotor' if electric else 'cast', spokes=5)
    export(name, objs, [wf, wr], 9000, dict(kind='moto', seat=[0, 0.8 * H + rear_hi * 0.1, 0.2 * L], seat2=[0, (0.85 + rear_hi * 0.5) * H, 0.5 * L], bar=[0, 1.04 * H, -0.5 * L],
                                        wheels=dict(wheel_f=[0, rf, yf], wheel_r=[0, rr, yr]), r=rf, length=1.85 * L, electric=electric))


# ------------------------------------------------------------------ ô tô
def car_body(M, L=4.5, Wd=1.78, Hb=0.9, roof=1.46, cabin=(-1.05, 1.8), hatch=False, tall=0.0):
    objs = []
    h = L / 2
    body = cage('body', lambda: [
        rrect(-h, 0.34, 0.64 + tall * 0.2, Wd - 0.32, Wd - 0.38, 0.1),
        rrect(-h + 0.08, 0.27, 0.74 + tall * 0.2, Wd - 0.1, Wd - 0.18, 0.12),
        rrect(-h + 0.34, 0.25, 0.82 + tall * 0.25, Wd - 0.02, Wd - 0.1, 0.12),
        rrect(-h + 1.04, 0.24, Hb + tall * 0.3, Wd, Wd - 0.08, 0.12),
        rrect(0.2, 0.24, Hb + 0.02 + tall * 0.3, Wd, Wd - 0.08, 0.12),
        rrect(h - 0.85, 0.24, Hb + 0.04 + tall * 0.3, Wd, Wd - 0.08, 0.12),
        rrect(h - 0.3, 0.27, Hb + 0.05 + tall * 0.3 if not hatch else roof - 0.1, Wd - 0.04, Wd - 0.12, 0.12),
        rrect(h - 0.04, 0.33, Hb + tall * 0.3 if not hatch else roof - 0.2, Wd - 0.16, Wd - 0.26, 0.1),
        rrect(h, 0.40, Hb - 0.1 + tall * 0.3 if not hatch else roof - 0.3, Wd - 0.28, Wd - 0.38, 0.08),
    ], M['paint'], level=1)
    apply_mods(body)
    ax = (-h + 0.86, h - 0.9)
    cut_arches(body, [(sx * (Wd / 2 - 0.09), y) for sx in (-1, 1) for y in ax], 0.37)
    objs.append(body)
    c0, c1 = cabin
    zb = Hb - 0.04 + tall * 0.3
    objs.append(cage('cabin', lambda: [
        rrect(c0, zb, zb + 0.07, Wd - 0.16, Wd - 0.2, 0.03),
        rrect(c0 + 0.65, zb, roof - 0.04, Wd - 0.16, Wd - 0.56, 0.1),
        rrect(c1 - 0.9 if not hatch else c1 - 0.25, zb, roof - 0.02, Wd - 0.16, Wd - 0.56, 0.1),
        rrect(c1 - 0.25 if not hatch else c1, zb, roof - 0.4 if not hatch else roof - 0.06, Wd - 0.18, Wd - 0.34 if not hatch else Wd - 0.58, 0.06),
        rrect(c1, zb, zb + 0.08, Wd - 0.2, Wd - 0.24, 0.03),
    ] if not hatch else [
        rrect(c0, zb, zb + 0.07, Wd - 0.16, Wd - 0.2, 0.03),
        rrect(c0 + 0.65, zb, roof - 0.04, Wd - 0.16, Wd - 0.56, 0.1),
        rrect(c1 - 0.2, zb, roof - 0.02, Wd - 0.16, Wd - 0.56, 0.1),
        rrect(c1, zb, roof - 0.08, Wd - 0.18, Wd - 0.6, 0.08),
    ], M['glass'], level=1))
    objs.append(cage('roof', lambda: [rrect(c0 + 0.7, roof - 0.06, roof, Wd - 0.6, Wd - 0.66, 0.03),
                                      rrect((c1 - 0.95) if not hatch else c1 - 0.25, roof - 0.04, roof + 0.01, Wd - 0.6, Wd - 0.66, 0.03)], M['paint'], level=1))
    for sx in (-1, 1):
        hl = prim('uv_sphere', M['light'], segments=16, ring_count=8, radius=0.13, location=((Wd / 2 - 0.33) * sx, -h + 0.08, 0.68 + tall * 0.2))
        hl.scale = (1.6, 0.3, 0.42); objs.append(hl)
        tl = prim('uv_sphere', M['tail'], segments=12, ring_count=6, radius=0.12, location=((Wd / 2 - 0.29) * sx, h - 0.03, 0.8 + tall * 0.3))
        tl.scale = (1.5, 0.25, 0.42); objs.append(tl)
        mr = prim('uv_sphere', M['paint'], segments=12, ring_count=8, radius=0.08, location=((Wd / 2 + 0.04) * sx, c0 + 0.2, zb + 0.1))
        mr.scale = (1.1, 0.6, 0.6); objs.append(mr)
        for y in ax:
            ar = prim('torus', M['black'], major_radius=0.36, minor_radius=0.025, major_segments=24, minor_segments=6, location=((Wd / 2 - 0.03) * sx, y, 0.32))
            ar.rotation_euler = (0, math.pi / 2, 0); objs.append(ar)
        for y in (c0 + 0.7, c0 + 1.7):
            hd = prim('cube', M['chrome'], size=1, location=((Wd / 2 + 0.005) * sx, y, zb - 0.06)); hd.scale = (0.02, 0.14, 0.03); objs.append(hd)
    gr = prim('cube', M['black'], size=1, location=(0, -h + 0.02, 0.52)); gr.scale = (0.8, 0.04, 0.14); objs.append(gr)
    for y in (-h - 0.02, h + 0.02):
        pl = prim('cube', M['plate'], size=1, location=(0, y, 0.46)); pl.scale = (0.52, 0.015, 0.11); objs.append(pl)
    wheels = []
    for sx, nx in ((1, 'l'), (-1, 'r')):
        for y, ny in ((ax[0], 'f'), (ax[1], 'b')):
            wheels.append(wheel_obj(f'wheel_{ny}{nx}', y, 0.31, 0.085, 0.21, M, x=(Wd / 2 - 0.12) * sx, style='disc'))
    return objs, wheels, ax


def car_taxi():
    V.reset(); M = mats()
    objs, wheels, ax = car_body(M, L=4.45)
    # hộp đèn TAXI trên nóc (chữ chung, không tên hãng)
    box = prim('cube', M['light'], size=1, location=(0, 0.25, 1.53)); box.scale = (0.42, 0.14, 0.12)
    bev = box.modifiers.new('b', 'BEVEL'); bev.width = 0.03; bev.segments = 2
    objs.append(box)
    export('car_taxi', objs, wheels, 10000, dict(kind='car', axles=ax, length=4.45, sign='TAXI'))


def car_family():
    V.reset(); M = mats()
    objs, wheels, ax = car_body(M, L=4.7, Wd=1.84, Hb=0.98, roof=1.78, cabin=(-1.2, 2.2), hatch=True, tall=0.35)
    rr = prim('cube', M['black'], size=1, location=(0, 0.3, 1.8)); rr.scale = (0.03, 1.6, 0.03)
    for sx in (-1, 1):
        b = prim('cube', M['black'], size=1, location=(0.62 * sx, 0.3, 1.81)); b.scale = (0.03, 1.7, 0.03); objs.append(b)
    export('car_family', objs, wheels, 10000, dict(kind='car', axles=ax, length=4.7))


def car_ride():
    V.reset(); M = mats()
    objs, wheels, ax = car_body(M, L=4.05, Wd=1.72, Hb=0.88, roof=1.52, cabin=(-0.95, 1.75), hatch=True, tall=0.1)
    export('car_ride', objs, wheels, 10000, dict(kind='car', axles=ax, length=4.05))


def truck():
    """Xe tải nhẹ ~1,5 tấn: cabin + thùng kín (giao hàng)."""
    V.reset(); M = mats(); objs = []
    cab = cage('cab', lambda: [
        rrect(-2.6, 0.45, 1.0, 1.66, 1.6, 0.08), rrect(-2.52, 0.42, 1.9, 1.74, 1.6, 0.12),
        rrect(-2.2, 0.42, 2.08, 1.78, 1.68, 0.12), rrect(-1.2, 0.42, 2.1, 1.78, 1.7, 0.1)], M['white'], level=1)
    objs.append(cab)
    objs.append(cage('wind', lambda: [rrect(-2.58, 1.32, 1.86, 1.62, 1.52, 0.06), rrect(-2.46, 1.36, 1.98, 1.66, 1.56, 0.06)], M['glass'], level=1))
    for sx in (-1, 1):
        win = prim('cube', M['glass'], size=1, location=(0.89 * sx, -1.85, 1.62)); win.scale = (0.02, 0.7, 0.46); objs.append(win)
        hl = prim('uv_sphere', M['light'], segments=12, ring_count=6, radius=0.1, location=(0.6 * sx, -2.6, 0.85)); hl.scale = (1.5, 0.3, 0.6); objs.append(hl)
        mr = tube((0.9 * sx, -2.3, 1.7), (1.1 * sx, -2.35, 1.75), 0.015, M['black']); objs.append(mr)
        m2 = prim('cube', M['black'], size=1, location=(1.12 * sx, -2.35, 1.6)); m2.scale = (0.03, 0.12, 0.22); objs.append(m2)
    # khung gầm + thùng kín
    ch = prim('cube', M['dark'], size=1, location=(0, 0.6, 0.55)); ch.scale = (0.9, 4.2, 0.18); objs.append(ch)
    box = prim('cube', M['paint'], size=1, location=(0, 1.05, 1.55)); box.scale = (1.9, 3.5, 1.9)
    bev = box.modifiers.new('b', 'BEVEL'); bev.width = 0.04; bev.segments = 2; objs.append(box)
    rf = prim('cube', M['paint'], size=1, location=(0, -1.2, 2.12)); rf.scale = (1.7, 0.9, 0.1); objs.append(rf)
    for sx in (-1, 1):
        tl = prim('cube', M['tail'], size=1, location=(0.8 * sx, 2.82, 0.75)); tl.scale = (0.18, 0.04, 0.12); objs.append(tl)
    pl = prim('cube', M['plate'], size=1, location=(0, 2.82, 0.55)); pl.scale = (0.5, 0.02, 0.12); objs.append(pl)
    wheels = []
    for sx, nx in ((1, 'l'), (-1, 'r')):
        wheels.append(wheel_obj(f'wheel_f{nx}', -1.75, 0.38, 0.1, 0.22, M, x=0.78 * sx, style='disc'))
        wheels.append(wheel_obj(f'wheel_b{nx}', 1.6, 0.38, 0.1, 0.36, M, x=0.72 * sx, style='disc'))
    export('truck', objs, wheels, 12000, dict(kind='truck', axles=[-1.75, 1.6], length=5.4))


def bus():
    """Xe buýt thành phố ~10,5 m: kính lớn hai bên, kính lái hai mảnh, biển LED tuyến trước/sau/hông, 2 cửa bên phải."""
    V.reset(); M = mats(); objs = []
    L, Wd, H = 10.5, 2.5, 3.1
    h = L / 2
    body = cage('body', lambda: [
        rrect(-h, 0.35, H - 0.15, Wd - 0.14, Wd - 0.24, 0.14),
        rrect(-h + 0.12, 0.3, H, Wd, Wd - 0.06, 0.16),
        rrect(h - 0.12, 0.3, H, Wd, Wd - 0.06, 0.16),
        rrect(h, 0.36, H - 0.12, Wd - 0.16, Wd - 0.24, 0.14),
    ], M['paint'], level=1)
    apply_mods(body)
    cut_arches(body, [(sx * (Wd / 2 - 0.1), y) for sx in (-1, 1) for y in (-h + 2.3, h - 2.6)], 0.56)
    objs.append(body)
    # dải trang trí màu thứ hai (hư cấu, không logo)
    for sx in (-1, 1):
        st = prim('cube', M['trim'], size=1, location=((Wd / 2 + 0.004) * sx, 0, 0.95)); st.scale = (0.01, L - 0.6, 0.28); objs.append(st)
    # kính hông: dải kính lớn (chừa cửa)
    for sx in (-1, 1):
        for (y0, y1) in ((-h + 0.4, -h + 1.15), (-h + 2.4, -0.2), (1.25, h - 0.4)) if sx < 0 else ((-h + 0.4, h - 0.4),):
            g = prim('cube', M['glass'], size=1, location=((Wd / 2 + 0.006) * sx, (y0 + y1) / 2, 2.05)); g.scale = (0.012, y1 - y0, 1.05); objs.append(g)
            # trụ kính
            n = max(1, int((y1 - y0) / 1.3))
            for k in range(1, n):
                yy = y0 + (y1 - y0) * k / n
                p = prim('cube', M['black'], size=1, location=((Wd / 2 + 0.012) * sx, yy, 2.05)); p.scale = (0.012, 0.06, 1.05); objs.append(p)
    # kính lái hai mảnh + kính sau
    wf = prim('cube', M['glass'], size=1, location=(0, -h - 0.005, 1.95)); wf.scale = (Wd - 0.2, 0.02, 1.5); objs.append(wf)
    md = prim('cube', M['black'], size=1, location=(0, -h - 0.015, 1.95)); md.scale = (0.05, 0.02, 1.5); objs.append(md)
    wb = prim('cube', M['glass'], size=1, location=(0, h + 0.005, 2.2)); wb.scale = (Wd - 0.5, 0.02, 0.8); objs.append(wb)
    # biển LED tuyến: trước (to), sau, hông phải
    led_f = prim('cube', M['led'], size=1, location=(0, -h - 0.02, H - 0.25)); led_f.scale = (Wd - 0.4, 0.02, 0.3); objs.append(led_f)
    led_b = prim('cube', M['led'], size=1, location=(0, h + 0.02, H - 0.25)); led_b.scale = (0.8, 0.02, 0.26); objs.append(led_b)
    led_s = prim('cube', M['led'], size=1, location=(-(Wd / 2 + 0.014), -h + 1.6, H - 0.3)); led_s.scale = (0.01, 1.0, 0.22); objs.append(led_s)
    for sx in (-1, 1):
        hl = prim('uv_sphere', M['light'], segments=12, ring_count=6, radius=0.12, location=((Wd / 2 - 0.3) * sx, -h - 0.01, 0.75)); hl.scale = (1.5, 0.25, 0.6); objs.append(hl)
        tl = prim('cube', M['tail'], size=1, location=((Wd / 2 - 0.2) * sx, h + 0.01, 0.9)); tl.scale = (0.14, 0.02, 0.4); objs.append(tl)
        # gương chiếu hậu tay dài
        objs.append(tube(((Wd / 2 - 0.05) * sx, -h + 0.05, 2.5), ((Wd / 2 + 0.25) * sx, -h - 0.35, 2.4), 0.02, M['black']))
        mr = prim('cube', M['black'], size=1, location=((Wd / 2 + 0.27) * sx, -h - 0.37, 2.15)); mr.scale = (0.06, 0.18, 0.42); objs.append(mr)
    bm = prim('cube', M['dark'], size=1, location=(0, -h - 0.03, 0.45)); bm.scale = (Wd - 0.1, 0.08, 0.28); objs.append(bm)
    bb = prim('cube', M['dark'], size=1, location=(0, h + 0.03, 0.45)); bb.scale = (Wd - 0.1, 0.08, 0.28); objs.append(bb)
    pl = prim('cube', M['plate'], size=1, location=(0, h + 0.08, 0.7)); pl.scale = (0.5, 0.015, 0.12); objs.append(pl)
    # bậc lên xuống + khung cửa (bên phải = -X)
    doors = []
    for nm, yc in (('door_f', -h + 1.75), ('door_m', 0.5)):
        st = prim('cube', M['dark'], size=1, location=(-(Wd / 2 - 0.3), yc, 0.22)); st.scale = (0.6, 1.1, 0.06); objs.append(st)
        fr = prim('cube', M['black'], size=1, location=(-(Wd / 2 + 0.002), yc, 1.6)); fr.scale = (0.01, 1.2, 2.6); objs.append(fr)
        for k, side in ((0, -1), (1, 1)):
            d = prim('cube', M['glass'], size=1, location=(0, 0, 0)); d.scale = (0.03, 0.52, 2.3)
            bpy.context.view_layer.objects.active = d; bpy.ops.object.transform_apply(scale=True)
            fr2 = prim('cube', M['black'], size=1, location=(0, 0, 0)); fr2.scale = (0.035, 0.54, 0.08)
            bpy.context.view_layer.objects.active = fr2; bpy.ops.object.transform_apply(scale=True)
            for o in (d, fr2): o.select_set(False)
            d.select_set(True); fr2.select_set(True); bpy.context.view_layer.objects.active = d; bpy.ops.object.join()
            d.name = f'{nm}_{k}'
            d.location = (-(Wd / 2 + 0.02), yc + side * 0.27, 1.5)
            doors.append(d)
    wheels = []
    for sx, nx in ((1, 'l'), (-1, 'r')):
        wheels.append(wheel_obj(f'wheel_f{nx}', -h + 2.3, 0.5, 0.13, 0.3, M, x=(Wd / 2 - 0.2) * sx, style='disc'))
        wheels.append(wheel_obj(f'wheel_b{nx}', h - 2.6, 0.5, 0.13, 0.5, M, x=(Wd / 2 - 0.3) * sx, style='disc'))
    export('bus', objs, wheels + doors, 16000, dict(kind='bus', axles=[-h + 2.3, h - 2.6], length=L, width=Wd, height=H,
                                                    doors=dict(door_f=[-(Wd / 2 + 0.02), -h + 1.75], door_m=[-(Wd / 2 + 0.02), 0.5])))


JOBS = {
    'moto_wave': lambda: underbone('moto_wave'),
    'moto_sirius': lambda: underbone('moto_sirius', sport=True),
    'moto_exciter': lambda: underbone('moto_exciter', exciter=True),
    'moto_vision': lambda: scooter_v('moto_vision', rf=0.27, rr=0.26, L=0.96, W=0.9, H=0.98),
    'moto_airblade': lambda: scooter_v('moto_airblade', rf=0.26, rr=0.26, L=1.04, W=1.0, H=1.0, sharp=0.8, rear_hi=0.06, black_panels=True),
    'moto_lead': lambda: scooter_v('moto_lead', rf=0.23, rr=0.23, L=1.04, W=1.12, H=1.0, boxy=0.8),
    'moto_escooter': lambda: scooter_v('moto_escooter', rf=0.24, rr=0.24, L=0.98, W=1.0, H=0.97, boxy=0.3, electric=True),
    'car_taxi': car_taxi, 'car_family': car_family, 'car_ride': car_ride, 'truck': truck, 'bus': bus,
}

if __name__ == '__main__':
    only = os.environ.get('ONLY')
    for k, fn in JOBS.items():
        if only and k not in only.split(','): continue
        fn()
    mp = os.path.join(OUT, 'vehicles.json')
    old = json.load(open(mp)) if os.path.exists(mp) else {}
    old.update(META)
    json.dump(old, open(mp, 'w'), indent=1)
