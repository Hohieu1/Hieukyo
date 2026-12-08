"""Ảnh kiểm tra bằng Cycles: toàn thân, cận mặt."""
import bpy, math, os
from mathutils import Vector


def _cam(name, loc, target, lens):
    cd = bpy.data.cameras.new(name); cd.lens = lens
    c = bpy.data.objects.new(name, cd); bpy.context.scene.collection.objects.link(c)
    c.location = loc
    d = Vector(target) - Vector(loc)
    c.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    return c


def setup_light():
    sc = bpy.context.scene
    w = bpy.data.worlds.new('W'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.55, 0.6, 0.68, 1); bg.inputs[1].default_value = 0.6
    s = bpy.data.lights.new('Sun', 'SUN'); s.energy = 3.2; s.angle = math.radians(4); s.color = (1, 0.95, 0.86)
    so = bpy.data.objects.new('Sun', s); sc.collection.objects.link(so); so.rotation_euler = (math.radians(50), 0, math.radians(-35))
    f = bpy.data.lights.new('Fill', 'AREA'); f.energy = 60; f.size = 2
    fo = bpy.data.objects.new('Fill', f); sc.collection.objects.link(fo); fo.location = (2.2, -2.0, 1.6)
    fo.rotation_euler = (Vector((0, 0, 1.2)) - fo.location).to_track_quat('-Z', 'Y').to_euler()
    me = bpy.data.meshes.new('ground'); me.from_pydata([(-5, -5, 0), (5, -5, 0), (5, 5, 0), (-5, 5, 0)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('ground', me); sc.collection.objects.link(g)
    m = bpy.data.materials.new('g'); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.32, 0.28, 0.22, 1)
    me.materials.append(m)
    return [so, fo, g]


def preview(arm, objs, out, frame=None, action=None, views=('full', 'face', 'side')):
    sc = bpy.context.scene
    extra = setup_light()
    sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = True
    sc.cycles.transparent_max_bounces = 64  # râu, lông nhiều lớp vỏ: thiếu lượt xuyên sẽ ra màu đen
    try: sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception: pass
    sc.view_settings.view_transform = 'AgX'
    if action:
        arm.animation_data_create(); arm.animation_data.action = bpy.data.actions[action]
        sc.frame_set(frame or 1)
    head = arm.matrix_world @ arm.pose.bones['head'].head
    paths = []
    for v in views:
        if v == 'full':
            c = _cam('C', (1.2, -3.6, 1.15), (0, 0, 0.92), 50); sc.render.resolution_x, sc.render.resolution_y = 560, 900
        elif v == 'face':
            c = _cam('C', (head.x + 0.28, head.y - 0.62, head.z + 0.1), (head.x, head.y, head.z + 0.06), 85); sc.render.resolution_x, sc.render.resolution_y = 700, 700
        elif v == 'front':
            c = _cam('C', (head.x, head.y - 0.75, head.z + 0.06), (head.x, head.y, head.z + 0.05), 85); sc.render.resolution_x, sc.render.resolution_y = 600, 600
        elif v == 'side':
            c = _cam('C', (3.6, -0.6, 1.1), (0, 0, 0.92), 50); sc.render.resolution_x, sc.render.resolution_y = 560, 900
        elif v == 'back':
            c = _cam('C', (-1.0, 3.6, 1.2), (0, 0, 0.92), 50); sc.render.resolution_x, sc.render.resolution_y = 560, 900
        sc.camera = c
        p = out.replace('.png', f'_{v}.png'); sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        paths.append(p)
    print('RENDERED', paths)
    return paths
