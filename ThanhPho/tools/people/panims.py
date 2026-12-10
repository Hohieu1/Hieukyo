"""Bộ hoạt ảnh dùng chung cho thư viện người (một bộ nam, một bộ nữ). Mọi người cùng tên xương (78 xương),
trò chơi chuyển hoạt ảnh sang từng người bằng phép quay lệch so với tư thế nghỉ (giữ dáng riêng mỗi người).

Clip: idle, walk, walk_old, run, talk, phone, wave, look, sit_stool (ghế nhựa thấp quán trà đá), sit_drink,
sit_chair, ride (lái xe máy), ride_pass (ngồi sau), bike_phone (ngồi trên xe xem điện thoại), bike_rest (gác tay lên tay lái chờ khách),
cower (sợ, ôm đầu), argue (cãi, chỉ tay), laugh, sit_eat (ăn bát phở), stop (ra hiệu dừng), guard, punch, kick, hit, down.
Toạ độ gốc (root) của clip ngồi xe ghi theo mét thật: hông cao seat_h so với mặt đất, trò chơi đặt người lên yên theo mốc này.

Chạy: CB_DIR=... MH_DATA=... MH_ASSETS=... python panims.py roster.json outdir"""
import os, sys, json, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pbuild as PB
import bpy
from mathutils import Vector, Quaternion
import anims as AN
from anims import base_pose, walk_pose, idle_pose, talk_pose, fingers, grip, seg, bump, ease, FWD, BACK, UP, DOWN, LEFT, RIGHT
from anims import guard_pose, punch_pose, kick_pose, dead_pose

ONLY = set(filter(None, os.environ.get('ONLY_CLIPS', '').split(',')))   # dựng thử một vài clip
SEAT_RIDE = 0.80      # chiều cao yên xe máy (m)
SEAT_PASS = 0.86
STOOL = 0.27          # ghế nhựa quán trà đá
CHAIR = 0.45


def hips_to(R, P, seat):
    """Độ dời gốc (đơn vị người mẫu) để mông chạm mặt ghế cao seat (m)."""
    pel = R.arm.data.bones['root'].head_local.z
    drop = (seat + 0.085 * R.S) - pel
    return drop / R.S


def legs_seated(R, P, thigh, knee, spread, foot=0):
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        P[f'upperleg01.{s}'] = R.about(BACK, sg * spread) @ R.bend(f'upperleg01.{s}', thigh, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', knee, BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', foot, DOWN)


def breathe(R, P, p, k=1.0):
    br = math.sin(p * 4)
    P['spine02'] = R.bend('spine02', -1.2 * br * k, FWD)
    for s in 'LR': P[f'clavicle.{s}'] = R.bend(f'clavicle.{s}', 4 - 1.5 * br * k, DOWN)
    return br


def phone_arms(R, P, root, t, both=False):
    """Tay phải cầm điện thoại trước ngực, ngón cái gõ; tay trái đỡ hoặc buông."""
    p = 2 * math.pi * t
    chest = R.fk(P, R.sc(root), 'spine01')[0]
    tgt = chest + Vector((-0.04, -0.26, -0.02 + 0.006 * math.sin(p * 2))) * R.S
    R.ik_arm(P, root, 'R', tgt, pole=(-0.9, 0.3, -0.6), raw=True)
    P['wrist.R'] = R.bend('wrist.R', 30, Vector((0, 0, 1))) @ P.get('wrist.R', Quaternion())
    grip(R, P, 'R', 0.55)
    tap = 0.5 + 0.5 * math.sin(p * 10)
    for k in (1, 2, 3): P[f'finger1-{k}.R'] = R.curl(f'finger1-{k}.R', 10 + 25 * tap)
    if both:
        R.ik_arm(P, root, 'L', tgt + Vector((0.075, 0.01, -0.01)) * R.S, pole=(0.9, 0.3, -0.6), raw=True)
        grip(R, P, 'L', 0.5)


def phone_pose(R, t):
    p = 2 * math.pi * t
    P, root = idle_pose(R, t)
    phone_arms(R, P, root, t, both=math.sin(p) > 0.3)
    P['neck01'] = R.bend('neck01', 16, FWD); P['head'] = R.bend('head', 12 + 2 * math.sin(p * 3), FWD)
    return P, root


def wave_pose(R, t):
    """Vẫy gọi khách: tay phải giơ, cẳng tay lắc."""
    p = 2 * math.pi * t
    P, root = idle_pose(R, t)
    P['upperarm01.R'] = R.aim('upperarm01.R', Vector((-0.55, -0.35, 0.45)).normalized())
    P['lowerarm01.R'] = R.bend('lowerarm01.R', 50 + 28 * math.sin(p * 3), Vector((0.6, -0.2, 0.6)))
    fingers(R, P, 'R', 6, 4)
    P['neck01'] = R.about(UP, -12) @ R.bend('neck01', 3, FWD)
    return P, root


def look_pose(R, t):
    """Đứng chờ, ngó nghiêng hai bên đường, tay chống hông."""
    p = 2 * math.pi * t
    P, root = idle_pose(R, t)
    P['neck01'] = R.about(UP, 35 * math.sin(p)) @ R.bend('neck01', 3, FWD)
    P['head'] = R.about(UP, 15 * math.sin(p))
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        P[f'upperarm01.{s}'] = R.aim(f'upperarm01.{s}', Vector((sg * 0.7, 0.15, -0.7)).normalized())
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', 95, Vector((-sg, -0.3, 0.2)))
    return P, root


def walk_old_pose(R, t):
    P, root = walk_pose(R, t)
    P['spine03'] = R.bend('spine03', 10, FWD) @ P.get('spine03', Quaternion())
    P['spine05'] = R.bend('spine05', 6, FWD) @ P.get('spine05', Quaternion())
    P['neck01'] = R.bend('neck01', -12, FWD) @ P.get('neck01', Quaternion())
    for s in 'LR':
        P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', 30, FWD)
    return P, (root[0] * 0.6, root[1], root[2] - 0.02)


def sit_stool_pose(R, t, drink=False):
    """Ngồi ghế nhựa thấp: đầu gối cao hơn hông, khuỷu tay chống gối hoặc cầm cốc trà đá."""
    p = 2 * math.pi * t
    P = base_pose(R, {})
    legs_seated(R, P, 108, 118, 14, foot=-6)
    P['spine05'] = R.bend('spine05', 8, FWD); P['spine03'] = R.bend('spine03', 12, FWD)
    breathe(R, P, p)
    root = (0, 0.05, hips_to(R, P, STOOL))
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        knee, _ = R.fk(P, R.sc(root), f'lowerleg01.{s}')
        R.ik_arm(P, root, s, knee + Vector((-sg * 0.04, -0.1, 0.0)) * R.S, pole=(sg * 0.9, 0.3, -0.4), raw=True)
        fingers(R, P, s, 30, 15)
    if drink:
        d = seg(t, [(0, 0), (0.2, 0), (0.32, 1), (0.48, 1), (0.6, 0), (1, 0)])
        head, _ = R.fk(P, R.sc(root), 'head')
        knee, _ = R.fk(P, R.sc(root), 'lowerleg01.R')
        rest = knee + Vector((0.03, -0.12, 0.06)) * R.S
        mouth = head + Vector((-0.03, -0.12, 0.02)) * R.S
        R.ik_arm(P, root, 'R', rest.lerp(mouth, d), pole=(-0.9, 0.2, -0.6), raw=True)
        grip(R, P, 'R', 0.7)
        P['head'] = R.bend('head', -12 * d, FWD)
    P['neck01'] = R.about(UP, 14 * math.sin(p + 0.5)) @ R.bend('neck01', 4, FWD)
    return P, root


def sit_chair_pose(R, t):
    p = 2 * math.pi * t
    P = base_pose(R, {})
    legs_seated(R, P, 88, 88, 6)
    P['spine05'] = R.bend('spine05', -4, FWD)
    breathe(R, P, p)
    root = (0, 0.03, hips_to(R, P, CHAIR))
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        knee, _ = R.fk(P, R.sc(root), f'upperleg02.{s}')
        R.ik_arm(P, root, s, knee + Vector((-sg * 0.02, -0.05, 0.05)) * R.S, pole=(sg * 0.9, 0.3, -0.5), raw=True)
        fingers(R, P, s, 25, 12)
    P['neck01'] = R.about(UP, 18 * math.sin(p)) @ R.bend('neck01', 2, FWD)
    return P, root


def ride_legs(R, P, passenger=False):
    if passenger: legs_seated(R, P, 70, 98, 16, foot=-4)
    else: legs_seated(R, P, 64, 82, 10, foot=-6)


def ride_pose(R, t):
    """Lái xe máy tay ga: hai tay nắm tay lái, chân để sàn để chân."""
    p = 2 * math.pi * t
    P = base_pose(R, {})
    ride_legs(R, P)
    P['spine05'] = R.bend('spine05', 8, FWD); P['spine03'] = R.bend('spine03', 6, FWD)
    breathe(R, P, p, 0.5)
    root = (0, 0.0, hips_to(R, P, SEAT_RIDE))
    pel = R.arm.data.bones['root'].head_local + Vector(root) * R.S
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        bar = Vector((sg * 0.29, pel.y - 0.5, SEAT_RIDE + 0.3 + 0.004 * math.sin(p * 2)))
        R.ik_arm(P, root, s, bar, pole=(sg * 0.8, 0.5, -0.6), raw=True)
        grip(R, P, s, 0.9)
    P['neck01'] = R.bend('neck01', -10, FWD) @ R.about(UP, 6 * math.sin(p))
    return P, root


def ride_pass_pose(R, t):
    """Ngồi sau: tay đặt lên đùi / tay nắm sau, nhìn quanh."""
    p = 2 * math.pi * t
    P = base_pose(R, {})
    ride_legs(R, P, passenger=True)
    P['spine05'] = R.bend('spine05', 4, FWD)
    breathe(R, P, p, 0.5)
    root = (0, 0.0, hips_to(R, P, SEAT_PASS))
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        knee, _ = R.fk(P, R.sc(root), f'upperleg02.{s}')
        R.ik_arm(P, root, s, knee + Vector((sg * 0.02, 0.0, 0.06)) * R.S, pole=(sg * 0.9, 0.3, -0.4), raw=True)
        fingers(R, P, s, 30, 15)
    P['neck01'] = R.about(UP, 22 * math.sin(p)) @ R.bend('neck01', 0, FWD)
    return P, root


def bike_phone_pose(R, t):
    P, root = ride_pose(R, 0)
    p = 2 * math.pi * t
    P['spine03'] = R.bend('spine03', 14, FWD)
    phone_arms(R, P, root, t, both=True)
    P['neck01'] = R.bend('neck01', 18, FWD); P['head'] = R.bend('head', 12 + 2 * math.sin(p * 2), FWD)
    return P, root


def bike_rest_pose(R, t):
    """Chờ khách: ngả người, hai cẳng tay gác lên tay lái, ngó đường."""
    p = 2 * math.pi * t
    P, root = ride_pose(R, 0)
    P['spine05'] = R.bend('spine05', 16, FWD); P['spine03'] = R.bend('spine03', 12, FWD)
    pel = R.arm.data.bones['root'].head_local + Vector(root) * R.S
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        R.ik_arm(P, root, s, Vector((sg * 0.12, pel.y - 0.48, SEAT_RIDE + 0.3)), pole=(sg * 0.9, 0.1, -0.7), raw=True)
        fingers(R, P, s, 25, 10)
    P['neck01'] = R.about(UP, 30 * math.sin(p)) @ R.bend('neck01', -6, FWD)
    return P, root


# ---------------------------------------------------------------- cảm xúc, ăn uống, ẩu đả (cho NPC sống động)
def hand_on_hip(R, P, s):
    sg = 1 if s == 'L' else -1
    P[f'upperarm01.{s}'] = R.aim(f'upperarm01.{s}', Vector((sg * 0.7, 0.15, -0.7)).normalized())
    P[f'lowerarm01.{s}'] = R.bend(f'lowerarm01.{s}', 95, Vector((-sg, -0.3, 0.2)))


def cower_pose(R, t):
    """Sợ hãi: khom gối, cúi người, hai tay ôm đầu, run."""
    p = 2 * math.pi * t
    P = base_pose(R, {})
    tr = 0.6 * math.sin(p * 14)
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        P[f'upperleg01.{s}'] = R.about(BACK, sg * 6) @ R.bend(f'upperleg01.{s}', 48, FWD)
        P[f'lowerleg01.{s}'] = R.bend(f'lowerleg01.{s}', 88, BACK)
        P[f'foot.{s}'] = R.bend(f'foot.{s}', -30, DOWN)
    P['spine05'] = R.bend('spine05', 18, FWD); P['spine03'] = R.bend('spine03', 22 + tr, FWD)
    P['neck01'] = R.bend('neck01', 22, FWD); P['head'] = R.about(UP, 8 * math.sin(p * 2)) @ R.bend('head', 10, FWD)
    root = (0, 0.04, -0.27)
    head, acc = R.fk(P, R.sc(root), 'head')
    for s in 'LR':
        sg = 1 if s == 'L' else -1
        tgt = head + acc @ (Vector((sg * 0.07, -0.06, 0.1 + 0.004 * tr)) * R.S)
        R.ik_arm(P, root, s, tgt, pole=(sg * 0.9, 0.2, -0.6), raw=True)
        fingers(R, P, s, 35, 20)
    return P, root


def argue_pose(R, t):
    """Cãi nhau: tay trái chống hông, tay phải chỉ thẳng mặt đối phương, đầu chồm tới, lắc đầu."""
    p = 2 * math.pi * t
    P, root = idle_pose(R, t)
    jab = 0.5 + 0.5 * math.sin(p * 3)
    hand_on_hip(R, P, 'L')
    P['upperarm01.R'] = R.aim('upperarm01.R', Vector((-0.18, -0.85, -0.35 + 0.25 * jab)).normalized())
    P['lowerarm01.R'] = R.bend('lowerarm01.R', 15 + 35 * (1 - jab), FWD)
    fingers(R, P, 'R', 80, 40)
    for k in (1, 2, 3): P[f'finger2-{k}.R'] = R.curl(f'finger2-{k}.R', 0)
    P['spine05'] = R.bend('spine05', 5, FWD); P['spine03'] = R.bend('spine03', 6 + 3 * jab, FWD)
    P['neck01'] = R.about(UP, 10 * math.sin(p * 2)) @ R.bend('neck01', -6, FWD)
    P['head'] = R.bend('head', 6 * math.sin(p * 6), FWD)
    return P, root


def laugh_pose(R, t):
    """Cười: ngả đầu, vai rung, tay trái ôm bụng, tay phải vỗ đùi."""
    p = 2 * math.pi * t
    P, root = idle_pose(R, t)
    b = abs(math.sin(p * 4))
    P['spine03'] = R.bend('spine03', -6 + 7 * b, FWD); P['spine05'] = R.bend('spine05', -3 + 3 * b, FWD)
    for s in 'LR': P[f'clavicle.{s}'] = R.bend(f'clavicle.{s}', 2 - 6 * b, DOWN)
    P['neck01'] = R.bend('neck01', -14 + 6 * b, FWD); P['head'] = R.bend('head', -8, FWD)
    belly, _ = R.fk(P, R.sc(root), 'spine02')
    R.ik_arm(P, root, 'L', belly + Vector((0.06, -0.16, -0.04)) * R.S, pole=(0.9, 0.3, -0.6), raw=True)
    fingers(R, P, 'L', 20, 10)
    slap = seg(t, [(0, 0), (0.3, 0), (0.4, 1), (0.5, 0), (0.8, 0), (0.9, 1), (1, 0)])
    P['upperarm01.R'] = R.aim('upperarm01.R', Vector((-0.2, -0.35 + 0.2 * slap, -0.9)).normalized())
    P['lowerarm01.R'] = R.bend('lowerarm01.R', 40 - 25 * slap, FWD)
    return P, root


def sit_eat_pose(R, t):
    """Ngồi ghế nhựa ăn bát phở / bún: tay trái bưng bát, tay phải gắp đũa lên miệng."""
    P, root = sit_stool_pose(R, 0)
    p = 2 * math.pi * t
    k = seg(t, [(0, 0), (0.25, 0), (0.4, 1), (0.55, 1), (0.7, 0), (1, 0)])
    P['spine03'] = R.bend('spine03', 8 + 5 * k, FWD)
    P['neck01'] = R.bend('neck01', 6 + 8 * k, FWD); P['head'] = R.bend('head', 8 * k, FWD)
    chest, _ = R.fk(P, R.sc(root), 'spine01')         # spine01 = ngực trên (spine05 là thắt lưng)
    head, acc = R.fk(P, R.sc(root), 'head')
    bowl = chest + Vector((0.05, -0.3, -0.2 + 0.04 * k)) * R.S
    R.ik_arm(P, root, 'L', bowl, pole=(0.9, 0.2, -0.5), raw=True)
    grip(R, P, 'L', 0.55)
    mouth = head + acc @ (Vector((-0.02, -0.12, -0.03)) * R.S)
    pick = bowl + Vector((-0.06, 0.0, 0.05)) * R.S
    R.ik_arm(P, root, 'R', pick.lerp(mouth, k) + Vector((0, 0, 0.01 * math.sin(p * 8) * (1 - k))) * R.S, pole=(-0.9, 0.1, -0.6), raw=True)
    grip(R, P, 'R', 0.7)
    return P, root


def hit_pose(R, t):
    """Trúng đòn (không lặp): bật ngửa ra sau, lảo đảo rồi lấy lại thăng bằng."""
    k = seg(t, [(0, 0), (0.12, 1), (0.45, 0.55), (1, 0)])
    P, root = guard_pose(R, 0.25 + 0.5 * t)
    P['spine03'] = R.about(UP, 12 * k) @ R.bend('spine03', -16 * k, FWD) @ P.get('spine03', Quaternion())
    P['neck01'] = R.bend('neck01', -22 * k, FWD) @ P.get('neck01', Quaternion())
    P['head'] = R.about(UP, 18 * k)
    return P, (root[0], root[1] + 0.12 * k, root[2] - 0.03 * k)


def stop_pose(R, t):
    """Ra hiệu dừng lại (công an, người can): tay phải giơ thẳng, lòng bàn tay hướng ra, tay trái chống hông."""
    p = 2 * math.pi * t
    P, root = idle_pose(R, t)
    hand_on_hip(R, P, 'L')
    P['upperarm01.R'] = R.aim('upperarm01.R', Vector((-0.12, -0.95, 0.2 + 0.05 * math.sin(p * 2))).normalized())
    P['lowerarm01.R'] = R.bend('lowerarm01.R', 8, FWD)
    P['wrist.R'] = R.bend('wrist.R', 65, FWD)
    fingers(R, P, 'R', 4, 4, 6)
    P['neck01'] = R.bend('neck01', -3, FWD)
    return P, root


def down_pose(R, t):
    """Ngã ra đất (không lặp)."""
    return dead_pose(R, t)


CLIPS = [
    ('idle', 120, lambda R, t: idle_pose(R, t)),
    ('walk', 32, lambda R, t: walk_pose(R, t)),
    ('walk_old', 40, walk_old_pose),
    ('run', 20, lambda R, t: walk_pose(R, t, run=True)),
    ('talk', 90, lambda R, t: talk_pose(R, t)),
    ('phone', 120, phone_pose),
    ('wave', 45, wave_pose),
    ('look', 150, look_pose),
    ('sit_stool', 150, lambda R, t: sit_stool_pose(R, t)),
    ('sit_drink', 150, lambda R, t: sit_stool_pose(R, t, drink=True)),
    ('sit_chair', 150, sit_chair_pose),
    ('ride', 60, ride_pose),
    ('ride_pass', 150, ride_pass_pose),
    ('bike_phone', 120, bike_phone_pose),
    ('bike_rest', 150, bike_rest_pose),
    ('cower', 60, cower_pose),
    ('argue', 60, argue_pose),
    ('laugh', 48, laugh_pose),
    ('sit_eat', 90, sit_eat_pose),
    ('stop', 60, stop_pose),
    ('guard', 40, lambda R, t: guard_pose(R, t)),
    ('punch', 24, lambda R, t: punch_pose(R, t), False),
    ('kick', 26, lambda R, t: kick_pose(R, t), False),
    ('hit', 20, hit_pose, False),
    ('down', 36, down_pose, False),
]


def main():
    roster, outdir = sys.argv[1], sys.argv[2]
    os.makedirs(outdir, exist_ok=True)
    for g, st in (('M', 1.68), ('F', 1.56)):
        P = dict(id='anim_' + g.lower(), gender=g, stature=st, face=[], shape=[],
                 macro=dict(gender=1.0 if g == 'M' else 0.0, age=0.5, muscle=0.5, weight=0.5, height=0.5, proportions=0.7),
                 skin='young_lightskinned_male_diffuse.png', tone=[0.63, 0.46, 0.35])
        pr = PB.Person(P)
        PB.reset(); PB.MATS.clear()
        arm = pr.armature()
        R = AN.Rig(arm)
        bpy.context.view_layer.objects.active = arm
        for name, n, fn, *lp in CLIPS:
            if ONLY and name not in ONLY: continue
            AN.write_action(R, name, n, (lambda fn: (lambda t: fn(R, t)))(fn), loop=lp[0] if lp else True)
            print('clip', g, name, flush=True)
        arm.animation_data.action = None
        bpy.ops.object.select_all(action='DESELECT'); arm.select_set(True)
        out = os.path.join(outdir, f'people_anims_{g.lower()}.glb')
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=True,
                                  export_animation_mode='ACTIONS', export_force_sampling=True, export_frame_step=1,
                                  export_def_bones=False, export_optimize_animation_size=True, export_skins=True,
                                  export_morph=False, export_apply=False, export_yup=True, export_extras=False,
                                  export_lights=False, export_cameras=False)
        print('EXPORTED', out, os.path.getsize(out) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    main()
