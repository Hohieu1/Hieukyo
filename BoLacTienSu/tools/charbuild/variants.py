"""Các biến thể nhân vật: dáng người (macro MakeHuman), nét mặt, da, tóc, râu, trang phục, vẽ mình.
Mọi biến thể dùng chung khung xương, cách dựng quần áo và hoạt ảnh (hoạt ảnh tự co giãn theo chiều cao)."""

RACE = {'asian': 0.85, 'african': 0.15}

# nét mặt (target MakeHuman CC0, trọng số)
FACE_MALE = [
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
FACE_FEMALE = [
    ('eyebrows/eyebrows-trans-forward.target', 0.15),
    ('nose/nose-flaring-incr.target', 0.2),
    ('nose/nose-scale-horiz-incr.target', 0.12),
    ('cheek/l-cheek-bones-incr.target', 0.35), ('cheek/r-cheek-bones-incr.target', 0.35),
    ('cheek/l-cheek-volume-decr.target', 0.25), ('cheek/r-cheek-volume-decr.target', 0.25),
    ('mouth/mouth-lowerlip-volume-incr.target', 0.3),
    ('mouth/mouth-upperlip-volume-incr.target', 0.2),
    ('chin/chin-prominent-decr.target', 0.1),
]
FACE_CHILD = [
    ('nose/nose-flaring-incr.target', 0.15),
    ('cheek/l-cheek-bones-incr.target', 0.15), ('cheek/r-cheek-bones-incr.target', 0.15),
]
FACE_BRUTE = FACE_MALE + [
    ('forehead/forehead-nubian-incr.target', 0.25),
    ('eyebrows/eyebrows-trans-forward.target', 0.3),
    ('chin/chin-width-incr.target', 0.2),
    ('nose/nose-scale-horiz-incr.target', 0.15),
]

VARIANTS = {
    'man': dict(
        label='Dân làng nam',
        profile=dict(gender=1.0, age=0.5, muscle=0.68, weight=0.52, height=0.56, proportions=0.8, race=RACE),
        face=FACE_MALE, skin='young_lightskinned_male_diffuse3.png', tone=(0.60, 0.42, 0.30),
        hair='short02', hair_col=(0.085, 0.062, 0.046), brows='eyebrow010', lashes='eyelashes01', beard=True,
        outfit=dict(kilt=0.38, pelt='sash', wraps=True, cuffs=True, necklace='teeth5'), paint=None),
    'woman': dict(
        label='Dân làng nữ',
        profile=dict(gender=0.0, age=0.47, muscle=0.55, weight=0.5, height=0.5, proportions=0.8, race=RACE),
        face=FACE_FEMALE, skin='young_lightskinned_female_diffuse3.png', tone=(0.62, 0.44, 0.32),
        hair='long01', hair_col=(0.07, 0.05, 0.038), brows='eyebrow001', lashes='eyelashes02', beard=False,
        outfit=dict(kilt=-0.25, chest='hide', wraps=True, cuffs=False, necklace='beads'), paint=None),
    'boy': dict(
        label='Bé trai',
        profile=dict(gender=1.0, age=0.16, muscle=0.5, weight=0.45, height=0.5, proportions=0.6, race=RACE),
        face=FACE_CHILD, skin='young_lightskinned_male_diffuse.png', tone=(0.63, 0.45, 0.33),
        hair='short02', hair_col=(0.08, 0.058, 0.043), brows='eyebrow002', lashes='eyelashes01', beard=False,
        outfit=dict(kilt=0.5, wraps=False, cuffs=False, necklace='tooth1'), paint=None),
    'girl': dict(
        label='Bé gái',
        profile=dict(gender=0.0, age=0.16, muscle=0.5, weight=0.45, height=0.5, proportions=0.6, race=RACE),
        face=FACE_CHILD, skin='young_lightskinned_female_diffuse.png', tone=(0.64, 0.46, 0.34),
        hair='braid01', hair_col=(0.075, 0.054, 0.04), brows='eyebrow001', lashes='eyelashes02', beard=False,
        outfit=dict(kilt=0.2, chest='hide', wraps=False, cuffs=False, necklace='beads'), paint=None),
    'warrior': dict(
        label='Chiến binh',
        profile=dict(gender=1.0, age=0.52, muscle=0.9, weight=0.56, height=0.64, proportions=0.85, race=RACE),
        face=FACE_MALE, skin='young_lightskinned_male_diffuse3.png', tone=(0.56, 0.39, 0.28),
        hair='short02', hair_col=(0.06, 0.045, 0.035), brows='eyebrow010', lashes='eyelashes01', beard=True,
        outfit=dict(kilt=0.4, pelt='mantle', wraps=True, cuffs=True, necklace='teeth9', headband='feathers'), paint='ochre'),
    'cannibal': dict(
        label='Chiến binh bộ lạc ăn thịt người',
        profile=dict(gender=1.0, age=0.5, muscle=0.82, weight=0.42, height=0.6, proportions=0.7, race={'african': 0.5, 'asian': 0.5}),
        face=FACE_BRUTE, skin='young_darkskinned_male_diffuse.png', tone=(0.42, 0.29, 0.21),
        hair='long01', hair_col=(0.04, 0.032, 0.028), brows='eyebrow010', lashes='eyelashes01', beard=True,
        outfit=dict(kilt=0.45, kilt_dark=True, wraps=True, cuffs=False, necklace='bones', headband='horns'), paint='skull'),
    # ---- game thành phố
    'hero': dict(
        label='Nhân vật chính (thành phố)',
        profile=dict(gender=1.0, age=0.42, muscle=0.66, weight=0.5, height=0.6, proportions=0.85, race={'asian': 0.9, 'caucasian': 0.1}),
        face=FACE_MALE, skin='young_lightskinned_male_diffuse3.png', tone=(0.66, 0.48, 0.36),
        hair='short02', hair_col=(0.05, 0.04, 0.035), brows='eyebrow010', lashes='eyelashes01', beard=False,
        modern=['male_casualsuit05', 'shoes06'], paint=None),
}
