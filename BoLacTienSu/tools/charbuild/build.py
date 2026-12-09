"""Dựng nhân vật thời tiền sử bằng Blender (bpy) từ dữ liệu MakeHuman CC0, rồi xuất GLB.
Chạy:  MH_DATA=... MH_ASSETS=... PH_TEX=... CB_VARIANT=man python build.py out.glb [game.glb]
Biến thể: xem variants.py (man, woman, boy, girl, warrior, cannibal).
Tệp thứ hai (nếu có) là bản nhẹ cho game: lưới giảm, bỏ lớp lông dạng vỏ, bỏ lông mi/lưỡi."""
import os, sys, math, json
import numpy as np
import bpy, bmesh
from mathutils import Vector, Matrix, Quaternion, Euler

sys.path.insert(0, os.path.dirname(__file__))
import mh
import clothes as CL
import anims as AN
import skin as SK
import tools as TL
from variants import VARIANTS

OUT = sys.argv[1] if len(sys.argv) > 1 else 'villager_male.glb'
GAME_OUT = sys.argv[2] if len(sys.argv) > 2 else None
VARIANT = os.environ.get('CB_VARIANT', 'man')
V = VARIANTS[VARIANT]
WORK = os.environ.get('CB_WORK', '/tmp/cb')
os.makedirs(WORK, exist_ok=True)

SCALE = 0.1


def to_b(p):
    """MakeHuman (Y lên, dm) → Blender (Z lên, m). Mặt nhân vật hướng -Y."""
    p = np.asarray(p)
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1) * SCALE


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mesh(name, verts, faces, uvs=None, face_uv_idx=None, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], [tuple(f) for f in faces])
    if uvs is not None and face_uv_idx is not None:
        uvl = me.uv_layers.new(name='UVMap')
        loop_uv = []
        for f in face_uv_idx: loop_uv.extend(f)
        arr = np.array([uvs[i] if i >= 0 else (0, 0) for i in loop_uv], np.float32).ravel()
        uvl.data.foreach_set('uv', arr)
    me.validate(clean_customdata=False)
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ------------------------------------------------------------------ người
PROFILE = V['profile']


def build():
    reset()
    sc = bpy.context.scene
    base_v, base_vt, faces, groups = mh.read_obj(os.path.join(mh.MH, '3dobjs', 'base.obj'))
    tg = mh.macro_targets(**PROFILE)
    tg += V['face']
    coords = mh.apply_targets(base_v, tg)
    # đặt chân chạm đất
    body_idx = [i for i, g in enumerate(groups) if g == 'body']
    floor = coords[:13380, 1].min()
    coords[:, 1] -= floor

    skel = mh.load_skeleton('default')
    weights = mh.load_weights('default')
    bone_names = list(skel['bones'].keys())
    # ma trận trọng số đặc cho mọi đỉnh lưới gốc
    W = np.zeros((len(coords), len(bone_names)), np.float32)
    for bi, b in enumerate(bone_names):
        if b in weights:
            idx, wt = weights[b]; W[idx, bi] = wt

    # ---------------- khung xương
    arm_data = bpy.data.armatures.new('Rig')
    arm = bpy.data.objects.new('Villager', arm_data)
    sc.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode='EDIT')
    ebs = {}
    for b, d in skel['bones'].items():
        eb = arm_data.edit_bones.new(b)
        h = to_b(mh.joint_pos(skel, coords, d['head'])); t = to_b(mh.joint_pos(skel, coords, d['tail']))
        if np.linalg.norm(t - h) < 1e-4: t = h + np.array([0, 0, 0.01])
        eb.head = Vector(h); eb.tail = Vector(t)
        n = mh.bone_normal(skel, coords, d['rotation_plane']) if d.get('rotation_plane') else np.array([0, 1, 0.0])
        nb = to_b(n) / SCALE
        ydir = (t - h) / np.linalg.norm(t - h)
        z = np.cross(nb, ydir)
        if np.linalg.norm(z) > 1e-6: eb.align_roll(Vector(z / np.linalg.norm(z)))
        ebs[b] = eb
    for b, d in skel['bones'].items():
        if d.get('parent'): ebs[b].parent = ebs[d['parent']]
        ebs[b].use_connect = False
    bpy.ops.object.mode_set(mode='OBJECT')

    # ---------------- thân người
    bf = [faces[i] for i in body_idx]
    body = make_mesh('Body', to_b(coords[:13380]), [f[0] for f in bf], base_vt, [f[1] for f in bf])
    attach(body, arm, W[:13380], bone_names)
    sk = SK.skin_material(body, coords, skel, skin_file=V['skin'], tone=V['tone'], has_beard=V['beard'], paint=V['paint'])
    SK.HAIR_COL = V['hair_col']

    # ---------------- mắt, lông mày, lông mi, răng, lưỡi, tóc
    parts = [
        (os.path.join(mh.MH, 'eyes/high-poly/high-poly.mhclo'), os.path.join(mh.MH, 'eyes/materials/brown.mhmat'), 'Eyes'),
        (os.path.join(mh.ASSETS, f"eyebrows/{V['brows']}/{V['brows']}.mhclo"), None, 'Eyebrows'),
        (os.path.join(mh.ASSETS, f"eyelashes/{V['lashes']}/{V['lashes']}.mhclo"), None, 'Eyelashes'),
        (os.path.join(mh.ASSETS, 'teeth/teeth_base/teeth_base.mhclo'), None, 'Teeth'),
        (os.path.join(mh.ASSETS, 'tongue/tongue01/tongue01.mhclo'), None, 'Tongue'),
        (os.path.join(mh.ASSETS, f"hair/{V['hair']}/{V['hair']}.mhclo"), None, 'Hair'),
    ]
    objs = {'Body': body}
    if V['beard']: objs['Beard'] = SK.beard_shells(body, sk['beard_v'], sk['beard_uv'])
    for clo, mat, name in parts:
        objs[name] = add_proxy(clo, mat, name, coords, W, bone_names, arm, body if name == 'Hair' else None)
    if V.get('modern'):
        # ---------------- quần áo hiện đại (MakeHuman CC0): khớp theo lưới người, ẩn phần da bị che
        hide = set()
        for i, cname in enumerate(V['modern']):
            clo = os.path.join(mh.ASSETS, f'clothes/{cname}/{cname}.mhclo')
            hide.update(mh.Mhclo(clo).delete)
            nm = 'Shoes' if cname.startswith('shoes') else 'Outfit' if i == 0 else f'Cloth{i}'
            objs[nm] = add_proxy(clo, None, nm, coords, W, bone_names, arm, body)
        hide = {i for i in hide if i < 13380}
        bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.verts[i] for i in sorted(hide)], context='VERTS')
        bm.to_mesh(body.data); bm.free(); body.data.update()
        print('body verts hidden under clothes', len(hide))
        AN.build_actions(arm, skel)
        return arm, objs
    # ---------------- quần áo tiền sử
    CL.build_clothes(coords, faces, groups, base_vt, W, bone_names, arm, objs, skel, to_b, make_mesh, attach, V['outfit'])
    # ---------------- hoạt ảnh thân + mặt
    AN.build_actions(arm, skel)
    objs.update(TL.build_tools(arm))
    return arm, objs


def attach(ob, arm, Wv, bone_names, thresh=1e-3):
    """Gán trọng số (tối đa 4 xương/đỉnh, chuẩn hoá) và bộ điều khiển Armature."""
    Wv = np.array(Wv, np.float32)
    # giữ 4 xương mạnh nhất
    if Wv.shape[1] > 4:
        top = np.argsort(-Wv, axis=1)[:, :4]
        mask = np.zeros_like(Wv, bool)
        np.put_along_axis(mask, top, True, axis=1)
        Wv = np.where(mask, Wv, 0)
    Wv[Wv < thresh] = 0
    s = Wv.sum(1, keepdims=True)
    empty = (s[:, 0] < 1e-6)
    if empty.any():
        Wv[empty, bone_names.index('head') if 'head' in bone_names else 0] = 1; s = Wv.sum(1, keepdims=True)
    Wv /= s
    for bi, b in enumerate(bone_names):
        col = Wv[:, bi]
        nz = np.nonzero(col)[0]
        if not len(nz): continue
        vg = ob.vertex_groups.new(name=b)
        for i in nz: vg.add([int(i)], float(col[i]), 'REPLACE')
    ob.parent = arm
    mod = ob.modifiers.new('Armature', 'ARMATURE'); mod.object = arm


def add_proxy(clo_path, mat_path, name, coords, W, bone_names, arm, lift_over=None):
    c = mh.Mhclo(clo_path)
    v, vt, faces, _ = mh.read_obj(c.obj_file)
    pos = c.fit(coords)
    ob = make_mesh(name, to_b(pos), [f[0] for f in faces], vt, [f[1] for f in faces])
    if lift_over is not None:
        push_outside(ob, lift_over)
    Wp = (W[c.refs[:, 0]] * c.w[:, 0, None] + W[c.refs[:, 1]] * c.w[:, 1, None] + W[c.refs[:, 2]] * c.w[:, 2, None])
    attach(ob, arm, Wp, bone_names)
    m = mh.read_mhmat(mat_path or c.material)
    SK.asset_material(ob, name, m, os.path.dirname(mat_path or c.material))
    ob['z_depth'] = c.z_depth
    return ob


def push_outside(ob, body, gap=0.005):
    """Đầu đã đổi dáng (target khuôn mặt) nên tóc có thể lọt vào trong sọ:
    đẩy mọi đỉnh nằm trong hoặc sát da ra ngoài theo pháp tuyến bề mặt da gần nhất."""
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(body, dg)
    moved = 0
    for v in ob.data.vertices:
        loc, nrm, _, _ = bvh.find_nearest(v.co)
        if loc is None: continue
        d = (v.co - loc).dot(nrm)
        if d < gap:
            v.co = v.co + nrm * (gap - d); moved += 1
    ob.data.update()
    print('push_outside', ob.name, moved, '/', len(ob.data.vertices))


def export(arm, path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.context.scene.objects: o.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=path, export_format='GLB', use_selection=True,
        export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
        export_frame_step=1, export_def_bones=False, export_optimize_animation_size=True,
        export_image_format='JPEG', export_jpeg_quality=88, export_image_quality=88,
        export_skins=True, export_morph=False, export_apply=False, export_yup=True,
        export_extras=False, export_lights=False, export_cameras=False)


def make_game_lod(arm):
    """Bản nhẹ cho game: bỏ lớp vỏ lông/râu, lông mi, lưỡi; giảm lưới thân và quần áo (giữ trọng số xương)."""
    drop = ('Beard', 'PeltFuzz', 'Eyelashes', 'Tongue', 'Teeth', 'Cords', 'CordL')
    for o in list(bpy.context.scene.objects):
        if o.name in drop or o.name.startswith('Fuzz'):
            bpy.data.objects.remove(o, do_unlink=True)
    # mắt: bỏ lớp giác mạc trong suốt (bớt một lần vẽ mỗi người)
    eyes = bpy.context.scene.objects.get('Eyes')
    if eyes and len(eyes.data.materials) > 1:
        bm = bmesh.new(); bm.from_mesh(eyes.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index == 1], context='FACES')
        bm.to_mesh(eyes.data); bm.free()
        eyes.data.materials.pop(index=1)
    ratios = {'Outfit': 0.4, 'Shoes': 0.35, 'Cloth1': 0.4, 'Body': 0.4, 'Kilt': 0.35, 'Wraps': 0.35, 'Pelt': 0.45, 'Chest': 0.45, 'Belt': 0.5, 'Hair': 0.7, 'Eyes': 0.5}
    for o in bpy.context.scene.objects:
        r = ratios.get(o.name)
        if o.type != 'MESH' or not r: continue
        bpy.context.view_layer.objects.active = o
        m = o.modifiers.new('Dec', 'DECIMATE'); m.ratio = r; m.use_collapse_triangulate = True
        bpy.ops.object.modifier_move_to_index(modifier='Dec', index=0)
        bpy.ops.object.modifier_apply(modifier='Dec')
        print('LOD', o.name, len(o.data.polygons))


if __name__ == '__main__':
    arm, objs = build()
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, f'{VARIANT}.blend'))
    export(arm, OUT)
    print('EXPORTED', OUT, os.path.getsize(OUT) // 1024, 'KB')
    if GAME_OUT:
        make_game_lod(arm)
        export(arm, GAME_OUT)
        print('EXPORTED', GAME_OUT, os.path.getsize(GAME_OUT) // 1024, 'KB')
