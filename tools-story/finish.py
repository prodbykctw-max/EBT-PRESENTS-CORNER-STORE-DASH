# Comic finish for the cutscene panels: a gentle ink grade (fewer, flatter tones), halftone dots in the shadows like printed comics,
# a warm paper tint, then WebP for the page.   python3 tools-story/finish.py [p|e]  -> public/story/p1..p6.webp (the opening), e1..e5.webp (the ending)
import os, sys, numpy as np, cv2
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'tools-story', 'out'); DST = os.path.join(ROOT, 'public', 'story'); os.makedirs(DST, exist_ok=True)
def finish(im, luma=False):
    a = np.asarray(im.convert('RGB')).astype(np.float32) / 255
    # flatten tones a little (cel feel) without hard bands: blend with a 6-level posterize, smoothed
    # (luma: the store's near-grey beiges and whites posterized per channel came out in pink and green blotches, so the ending steps the brightness only)
    if luma:
        l0 = a @ np.array([0.299, 0.587, 0.114], np.float32); lp = cv2.GaussianBlur(np.round(l0 * 6) / 6, (0, 0), 0.8); post = a * ((lp + 1e-4) / (l0 + 1e-4))[..., None]
    else:
        post = np.round(a * 6) / 6; post = cv2.GaussianBlur(post, (0, 0), 0.8)
    a = a * 0.6 + post * 0.4
    lum = a @ np.array([0.299, 0.587, 0.114], np.float32)
    h, w = lum.shape; yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    P = 7.0; ang = np.radians(45); u = (xx * np.cos(ang) + yy * np.sin(ang)) / P; v = (-xx * np.sin(ang) + yy * np.cos(ang)) / P
    d = np.hypot(u - np.round(u), v - np.round(v))                       # distance to the nearest dot centre (0..0.707)
    shade = np.clip((0.26 - lum) / 0.26, 0, 1)                           # only in the shadows
    dots = (d < 0.5 * np.sqrt(shade)).astype(np.float32); dots = cv2.GaussianBlur(dots, (0, 0), 0.6)
    a = a * (1 - 0.22 * dots[..., None])
    a = a * np.array([1.02, 1.0, 0.96], np.float32) + np.array([0.012, 0.008, 0.0], np.float32)   # warm paper
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))
for i, k in [(i, k) for k in (sys.argv[1:] or ['p']) for i in range(1, 7)]:
    src = os.path.join(SRC, f'{k}{i}.png')
    if not os.path.exists(src): continue
    out = finish(Image.open(src), k == 'e'); p = os.path.join(DST, f'{k}{i}.webp'); out.save(p, 'WEBP', quality=80, method=6)
    print(p, os.path.getsize(p))
