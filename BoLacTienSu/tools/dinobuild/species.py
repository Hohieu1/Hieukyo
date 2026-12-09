"""Danh sách loài: tham số hình dáng (cỡ dựng: hông ≈ 1) + thông tin cho game.
length: chiều dài thật (m) → tỉ lệ = length / chiều dài cỡ dựng.
diet: thịt | cỏ | cá; tame: thuần hoá được; role: săn | chở | canh | do thám (khi đã thuần)."""

SPECIES = {}


def sp(id_, **kw):
    SPECIES[id_] = kw
    return kw


# ================================================================== khủng long chân thú (săn mồi)
sp('trex', name='Khủng long bạo chúa', family='theropod', diet='thịt', length=12.3, plan='biped',
   torso=0.78, width=0.27, depth=0.32, torso_pitch=6, neck=0.28, neck_r0=0.2, neck_r1=0.16, neck_a0=30, neck_a1=40,
   head=0.4, head_h=0.125, head_w=0.12, head_pitch=4, snout=1.1, tooth=1.2, teeth_n=12, eye=0.13,
   tail=1.5, tail_rx=0.22, tail_rz=0.26, crouch=0.65, leg_girth=1.9, foot_girth=1.8, tail_pow=0.85, arm=0.35, arm_girth=1.6, fingers=2,
   features=[('lacrimal', dict(s=0.14))],
   color=dict(belly='#a89272', flank='#6b5233', back='#3a2c1e', accent='#7a3418'), pattern='stripes', pattern_s=0.45)

sp('spinosaurus', name='Spinosaurus', family='theropod', diet='cá', length=15, plan='biped',
   hip=1.0, torso=0.95, width=0.19, depth=0.27, torso_pitch=8, neck=0.5, neck_r0=0.11, neck_r1=0.08, neck_a0=35, neck_a1=25,
   head_type='croc', head=0.58, head_h=0.085, head_w=0.075, head_pitch=10, tooth=1.1, teeth_n=18, eye=0.17,
   tail=2.1, tail_rx=0.12, tail_rz=0.26, tail_pow=0.8, crouch=0.8, leg_girth=1.1, leg_rel=[0.43, 0.42, 0.17], arm=0.6, arm_girth=1.4,
   features=[('sail', dict(height=1.1, a=0.5, b=0.82))],
   color=dict(belly='#b6a585', flank='#5d5a48', back='#33352b', sail='#b0502a', accent='#8a4422'), pattern='bands', pattern_s=0.4)

# ================================================================== khủng long mỏ vịt, chân chim (ăn cỏ, hai chân)
sp('parasaurolophus', name='Parasaurolophus', family='hadrosaur', diet='cỏ', length=9.5, plan='biped',
   torso=1.0, width=0.25, depth=0.32, torso_pitch=-2, neck=0.42, neck_r0=0.13, neck_r1=0.085, neck_a0=40, neck_a1=20,
   head_type='duck', head=0.38, head_h=0.075, head_w=0.068, head_pitch=25, teeth=False, eye=0.2,
   tail=1.65, tail_rx=0.16, tail_rz=0.24, crouch=0.75, leg_girth=1.3, leg_rel=[0.45, 0.42, 0.2], arm=0.75, arm_girth=1.4, claw=0.6, hand_claw=0.5,
   features=[('crest_tube', dict(length=1.25, r=0.36))],
   color=dict(belly='#c7b48c', flank='#7d6a46', back='#4c4430', accent='#a8461f', beak='#3a342b'), pattern='bands', pattern_s=0.35)

# ================================================================== bốn chân
sp('triceratops', name='Triceratops', family='ceratopsian', diet='cỏ', length=9, plan='quad',
   torso=1.1, width=0.38, depth=0.4, torso_pitch=-5, neck=0.22, neck_r0=0.25, neck_r1=0.2, neck_a0=10, neck_a1=-15,
   head_type='parrot', head=0.5, head_h=0.19, head_w=0.15, head_pitch=24, teeth=False, eye=0.12, gap=0.09, jaw_h=1.2, pad=0.75,
   tail=1.05, tail_rx=0.24, tail_rz=0.26, leg_girth=1.7, crouch=1.0, toes_h=4, toes_f=5, shoulder_drop=0.25, attack='horns',
   features=[('horn_brow', dict(L=1.9, r=0.19, spread=0.22, lean=0.75)), ('horn_nose', dict(L=0.55, r=0.15)), ('frill', dict(size=1.55, tilt=72))],
   color=dict(belly='#a69a7e', flank='#6c6248', back='#4a4232', frill='#8f4a26', accent='#7a3a1d', beak='#2e2a26'), pattern='saddle', pattern_s=0.3)

sp('stegosaurus', name='Stegosaurus', family='stegosaur', diet='cỏ', length=9, plan='quad',
   torso=1.0, width=0.3, depth=0.38, torso_pitch=-14, neck=0.42, neck_r0=0.17, neck_r1=0.07, neck_a0=-5, neck_a1=-12,
   head_type='ornitho', head=0.3, head_h=0.065, head_w=0.06, head_pitch=22, teeth=False, eye=0.2,
   tail=1.75, tail_rx=0.22, tail_rz=0.28, leg_girth=1.6, toes_h=3, toes_f=5, front_rel=[0.42, 0.34, 0.12], shoulder_drop=0.2, attack='tail',
   features=[('plates', dict(size=0.36)), ('thagomizer', dict(L=0.42))],
   color=dict(belly='#b3a17d', flank='#6e6a44', back='#4f4c30', plate='#a2532c', accent='#8a4a24', beak='#2e2a26'), pattern='spots', pattern_s=0.3)

sp('ankylosaurus', name='Ankylosaurus', family='ankylosaur', diet='cỏ', length=7, plan='quad',
   hip=1.0, torso=1.45, width=0.55, depth=0.42, torso_pitch=-2, neck=0.22, neck_r0=0.28, neck_r1=0.2, neck_a0=0, neck_a1=-8,
   head_type='parrot', head=0.4, head_h=0.13, head_w=0.19, head_pitch=14, teeth=False, eye=0.12, gap=0.09, pad=0.8,
   tail=1.7, tail_rx=0.25, tail_rz=0.2, leg_girth=1.8, toes_h=3, toes_f=5, crouch=1.2, shoulder_drop=0.25, attack='tail',
   features=['osteoderms', ('spikes', dict(n=6, L=0.2, r=0.06, th=88, a=0.05, b=0.95)), ('club', dict(size=1.2)),
             ('carno_horns', dict(L=0.5, r=0.22))],
   color=dict(belly='#9e9276', flank='#5d5440', back='#433d2e', armor='#6a5e48', accent='#5a4a34', beak='#2e2a26'), pattern='spots', pattern_s=0.2)

sp('brachiosaurus', name='Brachiosaurus', family='sauropod', diet='cỏ', length=22, plan='quad',
   hip=1.0, torso=1.35, width=0.34, depth=0.42, torso_pitch=14, neck=1.9, neck_n=5, neck_r0=0.2, neck_r1=0.06, neck_a0=55, neck_a1=72, neck_rz=1.25,
   head_type='sauro', head=0.22, head_h=0.06, head_w=0.055, head_pitch=35, teeth=False, eye=0.22, brow=False,
   tail=1.6, tail_rx=0.22, tail_rz=0.24, leg_girth=1.25, crouch=0.25, leg_rel=[0.45, 0.4, 0.1], front_rel=[0.48, 0.42, 0.1],
   toes_h=3, toes_f=1, ball_z=0.14, pad=1.0, vox=0.0085, upper_a=-6, fore_a=4, hand_a=2, thigh_a=6, shin_a=-6, meta_a=8, chain_sigma=0.06, attack='stomp', eat_style='browse',
   features=[('nasal_dome', dict(size=0.6))],
   color=dict(belly='#a59c8a', flank='#6b6656', back='#4a4840', accent='#6a5a48'), pattern='light_spots', pattern_s=0.2)

# ================================================================== thằn lằn bay
sp('pteranodon', name='Pteranodon', family='pterosaur', diet='cá', length=1.8, span_m=6.5, plan='ptero',
   hip=0.42, torso=0.32, width=0.085, depth=0.1, torso_pitch=10, neck=0.42, neck_r0=0.05, neck_r1=0.035, neck_a0=45, neck_a1=20,
   head_type='ptero', head=0.72, head_h=0.055, head_w=0.042, head_pitch=4, teeth=False, eye=0.3, brow=False,
   tail=0.14, tail_rx=0.03, tail_rz=0.03, span=3.4,
   features=[('ptero_crest', dict(length=0.85, height=1.2, angle=10))],
   color=dict(belly='#d8d2c4', flank='#9a8e7a', back='#5a5248', accent='#b8452a', beak='#c9a56a', membrane='#8a6a52'), pattern='none')

# ================================================================== thêm: chân thú
C = dict  # viết tắt bảng màu
sp('velociraptor', name='Velociraptor', family='theropod', diet='thịt', length=2.0, plan='biped',
   head=0.4, head_h=0.07, head_w=0.065, snout=0.9, sickle=True, tail=1.75, eye=0.24, width=0.15, depth=0.19,
   color=C(belly='#c9b48e', flank='#9a7a4a', back='#5c4630', accent='#7a4a22'), pattern='spots', pattern_s=0.45)
sp('deinonychus', name='Deinonychus', family='theropod', diet='thịt', length=3.4, plan='biped',
   head=0.46, head_h=0.095, head_w=0.085, sickle=True, claw=1.1,
   color=C(belly='#b8b4a8', flank='#6a6c6a', back='#33383a', accent='#3a5a8a'), pattern='stripes', pattern_s=0.55, pattern_f=3.6)
sp('troodon', name='Troodon', family='theropod', diet='thịt', length=2.4, plan='biped',
   head=0.34, head_h=0.075, head_w=0.07, eye=0.32, sickle=True, claw=0.7, neck=0.4, leg_rel=[0.4, 0.52, 0.26], crouch=0.9, leg_girth=0.85,
   width=0.14, depth=0.18, tail=1.7,
   color=C(belly='#d6c6a6', flank='#a08860', back='#6b5638', accent='#a05020'), pattern='stripes', pattern_s=0.35)
sp('compsognathus', name='Compsognathus', family='theropod', diet='thịt', length=1.0, plan='biped',
   head=0.34, head_h=0.065, head_w=0.058, neck=0.46, neck_a0=45, tail=2.0, arm=0.7, width=0.14, depth=0.17, leg_girth=0.85,
   color=C(belly='#c6c098', flank='#7a8048', back='#3e4a26', accent='#8a5a24'), pattern='stripes', pattern_s=0.5, pattern_f=4.5)
sp('coelophysis', name='Coelophysis', family='theropod', diet='thịt', length=3.0, plan='biped',
   width=0.13, depth=0.16, neck=0.56, neck_a0=38, neck_a1=30, head=0.42, head_h=0.06, head_w=0.05, snout=0.85, tail=2.0, arm=0.85,
   leg_girth=0.8, leg_rel=[0.43, 0.5, 0.22], teeth_n=18, tooth=0.8,
   color=C(belly='#cdbf9e', flank='#a37c4c', back='#5a4026', accent='#b24a1c'), pattern='bands', pattern_s=0.35, pattern_f=4)
sp('dilophosaurus', name='Dilophosaurus', family='theropod', diet='thịt', length=7.0, plan='biped',
   head=0.46, head_h=0.085, head_w=0.075, neck=0.42, width=0.17, depth=0.21, arm=0.85,
   features=[('crest_dilo', dict(height=0.75, length=0.6))],
   color=C(belly='#d0c296', flank='#9a8a48', back='#4e4a2a', accent='#c03a22'), pattern='stripes', pattern_s=0.5)
sp('ceratosaurus', name='Ceratosaurus', family='theropod', diet='thịt', length=6.0, plan='biped',
   head=0.48, head_h=0.1, head_w=0.08, snout=1.1, tooth=1.3, arm=0.55, fingers=3, width=0.18, depth=0.23,
   features=[('nasal_blade', dict(L=0.55)), ('lacrimal', dict(s=0.28)), ('osteoderms', dict(rows=(0,), n=14, r=0.018, kinds=('torso', 'tail', 'neck')))],
   color=C(belly='#b8a080', flank='#6a4a36', back='#2e2220', accent='#d06020', armor='#3a2a22'), pattern='bands', pattern_s=0.5)
sp('allosaurus', name='Allosaurus', family='theropod', diet='thịt', length=9.0, plan='biped',
   torso=0.7, width=0.2, depth=0.26, head=0.5, head_h=0.1, head_w=0.085, tooth=1.15, arm=0.85, leg_girth=1.2, crouch=0.8,
   features=[('lacrimal', dict(s=0.3))],
   color=C(belly='#c4aa86', flank='#8a6a44', back='#4a3626', accent='#b04a1e'), pattern='stripes', pattern_s=0.55, pattern_f=2.8)
sp('carnotaurus', name='Carnotaurus', family='theropod', diet='thịt', length=8.0, plan='biped',
   head=0.32, head_h=0.11, head_w=0.1, snout=0.95, tooth=0.9, neck=0.32, neck_r0=0.12, neck_r1=0.1, torso=0.7, width=0.19, depth=0.24,
   tail=1.85, arm=0.22, arm_girth=1.6, leg_rel=[0.43, 0.5, 0.22], leg_girth=1.1,
   features=[('carno_horns', dict(L=0.5, r=0.22)), ('osteoderms', dict(rows=(35, 60), n=12, r=0.022, kinds=('torso',)))],
   color=C(belly='#c09a80', flank='#8a4a32', back='#4a2620', accent='#c8a060', armor='#5a3226'), pattern='saddle', pattern_s=0.35)
sp('giganotosaurus', name='Giganotosaurus', family='theropod', diet='thịt', length=12.5, plan='biped',
   torso=0.8, width=0.25, depth=0.32, torso_pitch=5, neck=0.3, neck_r0=0.18, neck_r1=0.14, head=0.48, head_h=0.11, head_w=0.095,
   tooth=1.3, eye=0.14, tail=1.6, tail_rx=0.2, tail_rz=0.25, arm=0.55, arm_girth=1.4, leg_girth=1.6, foot_girth=1.5, crouch=0.7,
   features=[('lacrimal', dict(s=0.18))],
   color=C(belly='#b0a490', flank='#6e6658', back='#3a3632', accent='#8a3a22'), pattern='stripes', pattern_s=0.4)
sp('albertosaurus', name='Albertosaurus', family='theropod', diet='thịt', length=9.0, plan='biped',
   torso=0.72, width=0.22, depth=0.28, neck=0.3, neck_r0=0.15, neck_r1=0.12, head=0.4, head_h=0.1, head_w=0.09, tooth=1.2, eye=0.15,
   arm=0.35, arm_girth=1.5, fingers=2, leg_girth=1.3, crouch=0.75, leg_rel=[0.43, 0.5, 0.22],
   features=[('lacrimal', dict(s=0.16))],
   color=C(belly='#c8b28c', flank='#7a6236', back='#3e3220', accent='#a04a20'), pattern='bands', pattern_s=0.4)
sp('baryonyx', name='Baryonyx', family='theropod', diet='cá', length=9.0, plan='biped',
   head_type='croc', head=0.5, head_h=0.075, head_w=0.065, head_pitch=8, teeth_n=20, tooth=0.9, neck=0.45, neck_a0=32, neck_a1=22,
   torso=0.78, width=0.19, depth=0.24, arm=1.0, arm_girth=1.5, hand_claw=2.6, tail=1.9,
   color=C(belly='#c6bc9c', flank='#6a7050', back='#36402c', accent='#6a4a22'), pattern='stripes', pattern_s=0.35)
sp('suchomimus', name='Suchomimus', family='theropod', diet='cá', length=11.0, plan='biped',
   head_type='croc', head=0.56, head_h=0.075, head_w=0.068, head_pitch=9, teeth_n=20, neck=0.48, neck_a0=34, neck_a1=24,
   torso=0.85, width=0.19, depth=0.25, arm=0.95, arm_girth=1.4, hand_claw=2.0, tail=2.0,
   features=[('sail', dict(height=0.38, a=0.42, b=0.82))],
   color=C(belly='#d0c4a0', flank='#8c7c5a', back='#4a4232', sail='#8a5a32', accent='#7a4a22'), pattern='bands', pattern_s=0.3)
sp('oviraptor', name='Oviraptor', family='theropod', diet='trứng', length=1.8, plan='biped',
   head_type='parrot', head=0.3, head_h=0.09, head_w=0.07, head_pitch=4, teeth=False, eye=0.24, neck=0.42, tail=1.4,
   arm=1.1, hand_claw=1.5, width=0.16, depth=0.2,
   features=[('casque', dict(size=1.1))],
   color=C(belly='#c8c4b8', flank='#5a6a7a', back='#2a3440', accent='#e07a28', beak='#3a3a3a'), pattern='bands', pattern_s=0.35)
sp('gallimimus', name='Gallimimus', family='theropod', diet='tạp', length=6.0, plan='biped',
   head_type='beak', head=0.3, head_h=0.05, head_w=0.05, teeth=False, eye=0.3, neck=0.72, neck_a0=60, neck_a1=42, neck_r0=0.075, neck_r1=0.045,
   leg_rel=[0.42, 0.56, 0.36], crouch=0.9, leg_girth=0.95, arm=0.9, width=0.15, depth=0.2, tail=1.6,
   color=C(belly='#e0d6c0', flank='#a8906a', back='#6a5438', accent='#8a6a3a', beak='#6a5a48'), pattern='spots', pattern_s=0.25)
sp('ornithomimus', name='Ornithomimus', family='theropod', diet='tạp', length=3.8, plan='biped',
   head_type='beak', head=0.3, head_h=0.052, head_w=0.05, teeth=False, eye=0.3, neck=0.65, neck_a0=58, neck_a1=40, neck_r0=0.075, neck_r1=0.045,
   leg_rel=[0.42, 0.55, 0.34], crouch=0.9, leg_girth=0.9, arm=0.9, width=0.15, depth=0.2, tail=1.6,
   color=C(belly='#d8d4c8', flank='#7c8484', back='#3e4648', accent='#5a6a7a', beak='#4a4a46'), pattern='stripes', pattern_s=0.3)
sp('therizinosaurus', name='Therizinosaurus', family='theropod', diet='cỏ', length=10.0, plan='biped',
   head_type='beak', head=0.28, head_h=0.06, head_w=0.06, teeth=False, eye=0.22, neck=0.68, neck_a0=58, neck_a1=40, neck_r0=0.13, neck_r1=0.07,
   torso=0.72, torso_pitch=24, width=0.27, depth=0.34, belly=1.3, arm=1.8, arm_girth=1.3, hand_claw=5.0, finger_len=1.2,
   tail=1.1, tail_rx=0.16, tail_rz=0.18, crouch=0.7, leg_girth=1.5, foot_girth=1.4,
   color=C(belly='#b8ae98', flank='#7a705a', back='#4a4436', accent='#6a5a40', beak='#3a3630'), pattern='light_spots', pattern_s=0.3)

# ================================================================== thêm: chân chim, mỏ vịt
sp('iguanodon', name='Iguanodon', family='ornithopod', diet='cỏ', length=10.0, plan='biped',
   head_type='ornitho', head=0.42, head_h=0.09, head_w=0.07, head_pitch=22, teeth=False, neck=0.4, neck_a0=35, neck_a1=15,
   torso=1.0, width=0.25, depth=0.32, torso_pitch=-2, arm=0.9, arm_girth=1.5, claw=0.6, hand_claw=0.6, thumb_spike=True,
   tail=1.6, tail_rx=0.17, tail_rz=0.24, crouch=0.75, leg_girth=1.4, leg_rel=[0.45, 0.42, 0.2],
   color=C(belly='#c4b894', flank='#6e7450', back='#3e4430', accent='#7a6a3a', beak='#3a3630'), pattern='bands', pattern_s=0.3)
sp('corythosaurus', name='Corythosaurus', family='hadrosaur', diet='cỏ', length=9.0, plan='biped',
   head_type='duck', head=0.36, head_h=0.075, head_w=0.066, head_pitch=24, teeth=False, neck=0.42, neck_r0=0.13, neck_r1=0.085, neck_a0=40, neck_a1=20,
   torso=1.0, width=0.25, depth=0.32, torso_pitch=-2, arm=0.75, arm_girth=1.4, claw=0.6, hand_claw=0.5,
   tail=1.65, tail_rx=0.16, tail_rz=0.24, crouch=0.75, leg_girth=1.3, leg_rel=[0.45, 0.42, 0.2],
   features=[('crest_helmet', dict(size=1.05))],
   color=C(belly='#cfc2a0', flank='#5e7a6a', back='#2e443c', accent='#c25a2a', beak='#3a342b'), pattern='stripes', pattern_s=0.35)
sp('lambeosaurus', name='Lambeosaurus', family='hadrosaur', diet='cỏ', length=9.0, plan='biped',
   head_type='duck', head=0.38, head_h=0.075, head_w=0.066, head_pitch=24, teeth=False, neck=0.42, neck_r0=0.13, neck_r1=0.085, neck_a0=40, neck_a1=20,
   torso=1.0, width=0.25, depth=0.32, torso_pitch=-2, arm=0.75, arm_girth=1.4, claw=0.6, hand_claw=0.5,
   tail=1.65, tail_rx=0.16, tail_rz=0.24, crouch=0.75, leg_girth=1.3, leg_rel=[0.45, 0.42, 0.2],
   features=[('hatchet', dict(size=1.0))],
   color=C(belly='#d4c8a4', flank='#8a7448', back='#4e3e26', accent='#d08a2a', beak='#3a342b'), pattern='bands', pattern_s=0.35)
sp('edmontosaurus', name='Edmontosaurus', family='hadrosaur', diet='cỏ', length=12.0, plan='biped',
   head_type='duck', head=0.48, head_h=0.08, head_w=0.075, snout_w=1.2, head_pitch=24, teeth=False, neck=0.42, neck_r0=0.14, neck_r1=0.09,
   neck_a0=38, neck_a1=18, torso=1.1, width=0.26, depth=0.33, torso_pitch=-3, arm=0.8, arm_girth=1.4, claw=0.6, hand_claw=0.5,
   tail=1.7, tail_rx=0.17, tail_rz=0.25, crouch=0.72, leg_girth=1.4, leg_rel=[0.45, 0.42, 0.2],
   color=C(belly='#c6bca4', flank='#6a6a62', back='#3a3c3a', accent='#6a5a4a', beak='#2e2c2a'), pattern='saddle', pattern_s=0.3)
sp('maiasaura', name='Maiasaura', family='hadrosaur', diet='cỏ', length=9.0, plan='biped',
   head_type='duck', head=0.4, head_h=0.08, head_w=0.07, head_pitch=24, teeth=False, neck=0.42, neck_r0=0.13, neck_r1=0.088, neck_a0=40, neck_a1=20,
   torso=1.0, width=0.25, depth=0.32, torso_pitch=-2, arm=0.78, arm_girth=1.4, claw=0.6, hand_claw=0.5,
   tail=1.6, tail_rx=0.16, tail_rz=0.24, crouch=0.75, leg_girth=1.3, leg_rel=[0.45, 0.42, 0.2],
   features=[('nasal_dome', dict(size=0.6))],
   color=C(belly='#d2c6a6', flank='#8a6e52', back='#4a382a', accent='#8a5a3a', beak='#3a342b'), pattern='light_spots', pattern_s=0.3)
sp('hypsilophodon', name='Hypsilophodon', family='ornithopod', diet='cỏ', length=2.0, plan='biped',
   head_type='ornitho', head=0.32, head_h=0.07, head_w=0.06, teeth=False, eye=0.28, neck=0.35, tail=1.8, arm=0.7, claw=0.7,
   leg_rel=[0.4, 0.5, 0.25], crouch=0.9, leg_girth=0.9, width=0.14, depth=0.18,
   color=C(belly='#d8cca8', flank='#7a8a52', back='#3e4a2a', accent='#6a5a2a', beak='#3a3428'), pattern='stripes', pattern_s=0.4, pattern_f=4)
sp('pachycephalosaurus', name='Pachycephalosaurus', family='pachycephalosaur', diet='cỏ', length=4.5, plan='biped',
   head_type='ornitho', head=0.36, head_h=0.1, head_w=0.085, teeth=False, neck=0.3, neck_a0=25, neck_a1=15, neck_r0=0.12, neck_r1=0.1,
   torso=0.8, width=0.22, depth=0.27, arm=0.5, tail=1.6, leg_girth=1.3, crouch=0.85,
   features=[('dome', dict(size=1.1))],
   color=C(belly='#ccbfa0', flank='#7a6e54', back='#423c30', dome='#9a8a70', accent='#a04a2a', beak='#3a342b'), pattern='bands', pattern_s=0.3)
sp('stygimoloch', name='Stygimoloch', family='pachycephalosaur', diet='cỏ', length=3.0, plan='biped',
   head_type='ornitho', head=0.36, head_h=0.09, head_w=0.08, teeth=False, neck=0.3, neck_a0=25, neck_a1=15, neck_r0=0.11, neck_r1=0.09,
   torso=0.75, width=0.2, depth=0.25, arm=0.5, tail=1.6, leg_girth=1.2, crouch=0.85,
   features=[('dome', dict(size=0.75)), ('horn_brow', dict(L=0.9, r=0.12, spread=0.55, lean=-1.2, curve=0.2, u=0.05))],
   color=C(belly='#c8bc9c', flank='#6a5a48', back='#36302a', dome='#8a3a2a', accent='#8a3a2a', beak='#3a342b'), pattern='spots', pattern_s=0.3)
sp('ouranosaurus', name='Ouranosaurus', family='ornithopod', diet='cỏ', length=8.0, plan='biped',
   head_type='duck', head=0.42, head_h=0.075, head_w=0.065, head_pitch=22, teeth=False, neck=0.4, neck_a0=36, neck_a1=18,
   torso=1.0, width=0.24, depth=0.3, arm=0.85, arm_girth=1.4, thumb_spike=True, claw=0.6, hand_claw=0.6,
   tail=1.6, tail_rx=0.16, tail_rz=0.24, crouch=0.75, leg_girth=1.3, leg_rel=[0.45, 0.42, 0.2],
   features=[('sail', dict(height=0.62, a=0.44, b=0.82))],
   color=C(belly='#d6c8a4', flank='#9a7e52', back='#5a4228', sail='#c0662a', accent='#a05a28', beak='#3a342b'), pattern='stripes', pattern_s=0.3)

# ================================================================== thêm: sừng diềm
_cer = dict(plan='quad', family='ceratopsian', diet='cỏ', torso=1.05, width=0.36, depth=0.38, torso_pitch=-5, neck=0.22, neck_r0=0.24,
            neck_r1=0.19, neck_a0=10, neck_a1=-15, head_type='parrot', head=0.46, head_h=0.17, head_w=0.14, head_pitch=24, teeth=False, eye=0.12,
            gap=0.09, jaw_h=1.2, pad=0.75, tail=1.05, tail_rx=0.22, tail_rz=0.25, leg_girth=1.6, toes_h=4, toes_f=5, shoulder_drop=0.25, attack='horns')
sp('styracosaurus', name='Styracosaurus', length=5.5, **{**_cer, 'features': [('horn_nose', dict(L=1.9, r=0.2, lean=0.3)),
   ('frill', dict(size=1.3, tilt=68, spikes=True, spike_L=2.2))]},
   color=C(belly='#b4a684', flank='#7a6a4a', back='#4a3e2c', frill='#9a5a2a', accent='#7a3a1d', beak='#2e2a26'), pattern='saddle', pattern_s=0.3)
sp('protoceratops', name='Protoceratops', length=2.0, **{**_cer, 'head': 0.5, 'head_h': 0.18, 'leg_girth': 1.4, 'tail_rz': 0.3,
   'features': [('frill', dict(size=1.15, tilt=62, edge=False)), ('nasal_dome', dict(size=0.5))]},
   color=C(belly='#d0c09a', flank='#a08660', back='#6a5434', frill='#b07a4a', accent='#8a5a30', beak='#3a342a'), pattern='spots', pattern_s=0.25)
sp('centrosaurus', name='Centrosaurus', length=6.0, **{**_cer, 'features': [('horn_nose', dict(L=1.4, r=0.2, lean=0.55, curve=-0.4)),
   ('frill', dict(size=1.2, tilt=66, spikes=True, spike_L=0.7))]},
   color=C(belly='#bcae8c', flank='#6e7050', back='#3e4230', frill='#a0602e', accent='#7a3a1d', beak='#2e2a26'), pattern='stripes', pattern_s=0.25)
sp('pachyrhinosaurus', name='Pachyrhinosaurus', length=8.0, **{**_cer, 'features': [('nasal_dome', dict(size=1.3)),
   ('frill', dict(size=1.3, tilt=66, spikes=True, spike_L=1.1))]},
   color=C(belly='#b8b09a', flank='#6e6a5e', back='#3a3834', frill='#7a6a5a', accent='#5a4a3a', beak='#2e2a26'), pattern='saddle', pattern_s=0.25)
sp('chasmosaurus', name='Chasmosaurus', length=5.0, **{**_cer, 'features': [('horn_brow', dict(L=0.6, r=0.14, spread=0.35, lean=0.5)),
   ('horn_nose', dict(L=0.35, r=0.13)), ('frill', dict(size=2.1, tilt=66))]},
   color=C(belly='#c4b694', flank='#7a6e4e', back='#463e2c', frill='#b25a32', accent='#7a3a1d', beak='#2e2a26'), pattern='saddle', pattern_s=0.3)

# ================================================================== thêm: giáp
sp('euoplocephalus', name='Euoplocephalus', family='ankylosaur', diet='cỏ', length=6.0, plan='quad',
   torso=1.4, width=0.52, depth=0.4, torso_pitch=-2, neck=0.22, neck_r0=0.26, neck_r1=0.19, neck_a0=0, neck_a1=-8,
   head_type='parrot', head=0.38, head_h=0.12, head_w=0.18, head_pitch=14, teeth=False, eye=0.12, gap=0.09, pad=0.8,
   tail=1.7, tail_rx=0.24, tail_rz=0.2, leg_girth=1.8, toes_h=3, toes_f=5, crouch=1.2, shoulder_drop=0.25, attack='tail',
   features=['osteoderms', ('spikes', dict(n=5, L=0.12, r=0.05, th=88, a=0.05, b=0.95)), ('club', dict(size=1.0)),
             ('horn_brow', dict(L=0.5, r=0.2, spread=0.6, lean=-0.8, curve=0.0))],
   color=C(belly='#a49a80', flank='#6a5e46', back='#4a4232', armor='#7a6a50', accent='#5a4a34', beak='#2e2a26'), pattern='bands', pattern_s=0.2)
sp('sauropelta', name='Sauropelta', family='ankylosaur', diet='cỏ', length=5.0, plan='quad',
   torso=1.3, width=0.45, depth=0.38, torso_pitch=-2, neck=0.3, neck_r0=0.24, neck_r1=0.16, neck_a0=5, neck_a1=-8,
   head_type='parrot', head=0.36, head_h=0.11, head_w=0.14, head_pitch=14, teeth=False, eye=0.12, gap=0.09, pad=0.8,
   tail=2.0, tail_rx=0.22, tail_rz=0.2, leg_girth=1.7, toes_h=3, toes_f=5, crouch=1.15, shoulder_drop=0.25, attack='horns',
   features=[('osteoderms', dict(rows=(0, 30, 60, 90))), ('spikes', dict(kind='neck', n=4, L=0.45, r=0.07, th=75, a=0.15, b=0.95)),
             ('spikes', dict(kind='torso', n=6, L=0.14, r=0.05, th=95, a=0.05, b=0.95))],
   color=C(belly='#b0a284', flank='#7a6a4a', back='#4a3e2c', armor='#8a7454', accent='#5a4a34', beak='#2e2a26'), pattern='spots', pattern_s=0.2)
sp('kentrosaurus', name='Kentrosaurus', family='stegosaur', diet='cỏ', length=4.5, plan='quad',
   torso=0.95, width=0.28, depth=0.36, torso_pitch=-12, neck=0.4, neck_r0=0.16, neck_r1=0.07, neck_a0=-5, neck_a1=-12,
   head_type='ornitho', head=0.3, head_h=0.065, head_w=0.06, head_pitch=22, teeth=False, eye=0.2,
   tail=1.75, tail_rx=0.2, tail_rz=0.26, leg_girth=1.5, toes_h=3, toes_f=5, front_rel=[0.42, 0.34, 0.12], shoulder_drop=0.2, attack='tail',
   features=[('plates', dict(size=0.24, n=9, a=0.55, b=0.92)), ('spikes', dict(kind='tail', n=5, L=0.4, r=0.04, th=40, a=0.08, b=0.85)),
             ('spikes', dict(kind='torso', n=1, L=0.5, r=0.05, th=100, a=0.05, b=0.05)), ('thagomizer', dict(L=0.45))],
   color=C(belly='#c4b28a', flank='#8a7a4a', back='#5a4c2c', plate='#b06a32', accent='#8a5a2a', horn='#3a3428', beak='#2e2a26'), pattern='bands', pattern_s=0.3)

# ================================================================== thêm: cổ dài
_sau = dict(plan='quad', family='sauropod', diet='cỏ', head_type='sauro', teeth=False, eye=0.22, brow=False, leg_girth=1.3, crouch=0.25,
            leg_rel=[0.45, 0.4, 0.1], front_rel=[0.48, 0.42, 0.1], toes_h=3, toes_f=1, ball_z=0.14, pad=1.0,
            upper_a=-6, fore_a=4, hand_a=2, thigh_a=6, shin_a=-6, meta_a=8, chain_sigma=0.06, attack='stomp', eat_style='graze')
sp('diplodocus', name='Diplodocus', length=26.0, **{**_sau, 'torso': 1.2, 'width': 0.3, 'depth': 0.38, 'torso_pitch': -3,
   'neck': 2.1, 'neck_n': 5, 'neck_r0': 0.2, 'neck_r1': 0.055, 'neck_a0': 18, 'neck_a1': 8, 'neck_rz': 1.2,
   'head': 0.24, 'head_h': 0.048, 'head_w': 0.045, 'head_pitch': 20, 'tail': 3.4, 'tail_rx': 0.2, 'tail_rz': 0.24, 'tail_pow': 1.5,
   'tail_tip': 0.006, 'front_rel': [0.46, 0.4, 0.1], 'vox': 0.011},
   color=C(belly='#b4aa94', flank='#7a7462', back='#4a4840', accent='#6a5a48'), pattern='bands', pattern_s=0.2)
sp('apatosaurus', name='Apatosaurus', length=22.0, **{**_sau, 'torso': 1.3, 'width': 0.38, 'depth': 0.45, 'torso_pitch': -2,
   'neck': 1.9, 'neck_n': 5, 'neck_r0': 0.27, 'neck_r1': 0.09, 'neck_a0': 25, 'neck_a1': 12, 'neck_rz': 1.35,
   'head': 0.24, 'head_h': 0.052, 'head_w': 0.05, 'head_pitch': 22, 'tail': 2.8, 'tail_rx': 0.24, 'tail_rz': 0.27, 'tail_pow': 1.4,
   'tail_tip': 0.008, 'leg_girth': 1.45, 'vox': 0.0105},
   color=C(belly='#a89c86', flank='#6e6456', back='#403a34', accent='#5a4a3a'), pattern='saddle', pattern_s=0.2)
sp('argentinosaurus', name='Argentinosaurus', length=35.0, **{**_sau, 'torso': 1.5, 'width': 0.42, 'depth': 0.5, 'torso_pitch': 4,
   'neck': 2.0, 'neck_n': 5, 'neck_r0': 0.26, 'neck_r1': 0.08, 'neck_a0': 35, 'neck_a1': 28, 'neck_rz': 1.3,
   'head': 0.24, 'head_h': 0.06, 'head_w': 0.055, 'head_pitch': 25, 'tail': 2.2, 'tail_rx': 0.26, 'tail_rz': 0.28,
   'leg_girth': 1.5, 'vox': 0.0105, 'eat_style': 'browse', 'features': [('osteoderms', dict(rows=(30, 60), n=10, r=0.03, kinds=('torso',)))]},
   color=C(belly='#b0a690', flank='#7c7060', back='#524a40', armor='#6a6050', accent='#6a5a48'), pattern='light_spots', pattern_s=0.2)
sp('amargasaurus', name='Amargasaurus', length=10.0, **{**_sau, 'torso': 1.1, 'width': 0.3, 'depth': 0.38, 'torso_pitch': -3,
   'neck': 1.0, 'neck_n': 4, 'neck_r0': 0.19, 'neck_r1': 0.07, 'neck_a0': 22, 'neck_a1': 18,
   'head': 0.24, 'head_h': 0.055, 'head_w': 0.05, 'head_pitch': 22, 'tail': 2.0, 'tail_rx': 0.2, 'tail_rz': 0.24, 'tail_pow': 1.3,
   'features': [('neck_spines', dict(L=0.42))]},
   color=C(belly='#c2b496', flank='#8a7458', back='#544232', horn='#2e2a26', accent='#7a4a2a'), pattern='bands', pattern_s=0.3)

# ================================================================== thêm: thằn lằn bay
_pt = dict(plan='ptero', family='pterosaur', head_type='ptero', brow=False, span=3.4, pattern='none')
sp('quetzalcoatlus', name='Quetzalcoatlus', diet='thịt', length=3.5, span_m=10.0, **{**_pt,
   'hip': 0.55, 'torso': 0.3, 'width': 0.085, 'depth': 0.1, 'torso_pitch': 15, 'neck': 0.85, 'neck_r0': 0.05, 'neck_r1': 0.032, 'neck_a0': 50, 'neck_a1': 25,
   'head': 0.9, 'head_h': 0.06, 'head_w': 0.045, 'head_pitch': 8, 'teeth': False, 'eye': 0.28, 'tail': 0.12, 'tail_rx': 0.025, 'tail_rz': 0.025,
   'features': [('ptero_crest', dict(length=0.3, height=0.9, angle=25))]},
   color=C(belly='#e0dcd2', flank='#a8a090', back='#6a6458', accent='#c8402a', beak='#c8b48a', membrane='#7a6656'))
sp('dimorphodon', name='Dimorphodon', diet='thịt', length=1.0, span_m=1.45, **{**_pt,
   'hip': 0.42, 'torso': 0.36, 'width': 0.1, 'depth': 0.11, 'torso_pitch': 10, 'neck': 0.3, 'neck_r0': 0.06, 'neck_r1': 0.06, 'neck_a0': 40, 'neck_a1': 15,
   'head': 0.42, 'head_h': 0.11, 'head_w': 0.07, 'head_pitch': 4, 'teeth': True, 'teeth_n': 10, 'tooth': 1.2, 'eye': 0.18,
   'tail': 1.1, 'tail_rx': 0.03, 'tail_rz': 0.03, 'tail_tip': 0.008},
   color=C(belly='#d8c8a0', flank='#6a5a3a', back='#2e2820', accent='#d09a2a', beak='#3a3020', membrane='#5a4a38'))
sp('rhamphorhynchus', name='Rhamphorhynchus', diet='cá', length=1.2, span_m=1.8, **{**_pt,
   'hip': 0.4, 'torso': 0.34, 'width': 0.085, 'depth': 0.1, 'torso_pitch': 10, 'neck': 0.3, 'neck_r0': 0.05, 'neck_r1': 0.045, 'neck_a0': 40, 'neck_a1': 15,
   'head': 0.5, 'head_h': 0.06, 'head_w': 0.05, 'head_pitch': 4, 'teeth': True, 'teeth_n': 9, 'tooth': 1.6, 'eye': 0.24,
   'tail': 1.3, 'tail_rx': 0.025, 'tail_rz': 0.025, 'tail_tip': 0.007, 'features': [('tail_vane', dict(size=0.13))]},
   color=C(belly='#e4dcc8', flank='#9a8a6a', back='#4a4232', accent='#c0502a', beak='#4a3a2a', membrane='#8a6a4a'))

# ================================================================== cá sấu tiền sử (bò sát cổ, sống cùng thời khủng long)
sp('deinosuchus', name='Deinosuchus', family='crocodylian', diet='thịt', length=11.0, plan='quad',
   hip=0.5, torso=2.0, width=0.56, depth=0.3, torso_pitch=0, neck=0.3, neck_r0=0.3, neck_r1=0.22, neck_a0=2, neck_a1=-2,
   head_type='gator', head=0.9, head_h=0.13, head_w=0.29, head_pitch=3, tooth=1.3, teeth_n=20, eye=0.12,
   tail=3.0, tail_rx=0.28, tail_rz=0.22, tail_drop=0.03, tail_pow=0.9, leg_girth=2.3, toes_h=4, toes_f=5, crouch=1.9,
   hip_x=0.5, shoulder_x=0.5, shoulder_drop=0.15, front_rel=[0.42, 0.36, 0.16], pad=1.0, attack='bite',
   features=['osteoderms'],
   color=dict(belly='#a8a07c', flank='#4e5236', back='#2c3022', armor='#3a3e2a', accent='#5a5a3a'), pattern='bands', pattern_s=0.35)
