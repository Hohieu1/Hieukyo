"""Làm mặt NPC dễ nhìn hơn (chạy sau skin_vn.py, MỘT lần trên ảnh gốc):
  1. Râu vẽ sẵn trong ảnh da *_s_c.jpg của MakeHuman (râu quai nón lởm chởm, nhìn như bẩn): làm nhạt vùng cằm/má
     về màu da xung quanh, giữ lại một chút bóng râu. Không đụng môi (đỏ hơn râu) và tóc vẽ trên da đầu.
  2. Ảnh mắt eyes.jpg: lưới mắt MakeHuman ít đỉnh nên khe mắt chỉ thấy phần mống mắt + đồng tử của ảnh gốc
     → mắt đen kịt. Vẽ lại ảnh mắt với lòng trắng rộng, mống mắt nâu đen kiểu người Việt nhỏ lại, có điểm sáng.

Chạy: python3 face_fix.py <thư mục ThanhPho>
"""
import glob, os, sys
import numpy as np
from PIL import Image, ImageFilter

KEEP = 0.22          # giữ lại 22% độ đậm của râu


def destubble(img):
    a = np.asarray(img.convert('RGB')).astype(float)
    H, W, _ = a.shape
    L = a @ [0.299, 0.587, 0.114]
    yy, xx = np.mgrid[0:H, 0:W] / [H, W][0], np.mgrid[0:H, 0:W][1] / W
    yy = np.mgrid[0:H, 0:W][0] / H
    # vùng mặt (đầu nằm ngang trong UV: mặt quay sang phải, cằm ở mép phải)
    face = (xx > 0.80) & (xx < 0.995) & (yy > 0.28) & (yy < 0.84)
    ref_px = a[face & (L > np.percentile(L[face], 70))]
    ref = np.median(ref_px, 0)
    Lref = ref @ [0.299, 0.587, 0.114]
    red_ref = ref[0] - ref[1]
    ramp = np.clip((xx - 0.78) / 0.06, 0, 1) * np.clip((yy - 0.26) / 0.05, 0, 1) * np.clip((0.86 - yy) / 0.05, 0, 1)
    dark = np.clip((Lref - L) / 30, 0, 1)
    lips = np.clip(((a[..., 0] - a[..., 1]) - red_ref * 1.25) / 12, 0, 1)
    m = ramp * dark * (1 - lips) * (1 - KEEP)
    m = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))) / 255.0
    out = a + m[..., None] * (ref - a)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def eyes(size=512, seed=3):
    """Ảnh mắt cùng bố cục UV với ảnh MakeHuman: hai mắt, tâm ở (0,29;0,71) và (0,70;0,29)."""
    rng = np.random.default_rng(seed)
    yy, xx = np.mgrid[0:size, 0:size] / size
    img = np.zeros((size, size, 3)) + [232, 226, 218]           # lòng trắng hơi ngà
    C = ((0.29, 0.71), (0.70, 0.29))
    rmin = np.min([np.hypot(xx - cx, yy - cy) for cx, cy in C], 0)
    img = img * (1 - 0.18 * np.clip((rmin - 0.09) / 0.10, 0, 1))[..., None]   # lòng trắng tối nhẹ về phía khoé mắt
    for cx, cy in C:
        dx, dy = xx - cx, yy - cy
        r = np.hypot(dx, dy)
        ang = np.arctan2(dy, dx)
        IR, PR = 0.062, 0.024                                      # bán kính mống mắt / đồng tử (UV)
        fib = 0.75 + 0.25 * np.sin(ang * 37 + rng.uniform(0, 6)) * np.sin(ang * 11)
        t = np.clip(r / IR, 0, 1)
        iris = np.array([92, 62, 40]) * (0.55 + 0.45 * t)[..., None] * fib[..., None]
        iris = iris * (1 - 0.5 * np.clip((t - 0.85) / 0.15, 0, 1))[..., None]    # viền mống mắt sẫm
        k = np.clip((IR - r) / 0.004, 0, 1)[..., None]
        img = img * (1 - k) + iris * k
        p = np.clip((PR - r) / 0.003, 0, 1)[..., None]
        img = img * (1 - p) + np.array([14, 10, 8]) * p
        hl = np.clip(1 - np.hypot(dx + 0.018, dy - 0.016) / 0.010, 0, 1)[..., None]  # điểm sáng
        img = img * (1 - hl) + 250 * hl
    img = np.clip(img + rng.normal(0, 2.5, img.shape), 0, 255).astype(np.uint8)
    return Image.fromarray(img).filter(ImageFilter.GaussianBlur(0.6))


if __name__ == '__main__':
    root = sys.argv[1]
    for f in sorted(glob.glob(os.path.join(root, 'textures/people/skin_*_s_c.jpg'))):
        destubble(Image.open(f)).save(f, quality=88)
        print('destubble', os.path.basename(f))
    eyes().save(os.path.join(root, 'textures/people/eyes.jpg'), quality=90)
    print('eyes.jpg')
