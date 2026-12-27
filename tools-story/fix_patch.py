# The chest patch on the character's tee read "6BT" (garbled lettering in the original scan's texture: the most-called-out AI tell).
# Repaint it to read EBT (Dec 27 2026, owner: "Fix the 6"): the red patch is refilled with its own red (shading kept from a blur of the
# patch), then EBT is drawn fresh in white block letters, turned to match the texture's layout (the patch lies on its side there).
#   python3 tools-story/fix_patch.py IN.glb OUT.glb [rot]     rot: degrees the lettering is turned (default 90)
# Only the texture image inside the .glb changes: same mesh, rig, UVs and animation.
import json, struct, sys, io
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

PATCH = (430, 298, 467, 349)        # the red patch in the 1024 x 1024 texture (x0, y0, x1, y1), measured from the pixels
TEXT = (436, 300, 459, 347)         # where the letters go inside it

def read_glb(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
    bin_off = 20 + n + 8; bin_len = struct.unpack('<I', b[20 + n:24 + n])[0]
    return j, bytearray(b[bin_off:bin_off + bin_len])

def write_glb(path, j, bin_):
    while len(bin_) % 4: bin_.append(0)
    j['buffers'][0]['byteLength'] = len(bin_)
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    total = 12 + 8 + len(js) + 8 + len(bin_)
    out = struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_)
    open(path, 'wb').write(out)

def repaint(im, rot):
    a = np.asarray(im.convert('RGB')).astype(np.float32)
    x0, y0, x1, y1 = PATCH
    reg = a[y0:y1, x0:x1]
    r, g, bl = reg[..., 0], reg[..., 1], reg[..., 2]
    isred = (r > 110) & (r > g * 1.8) & (r > bl * 1.8)
    base = np.median(reg[isred], axis=0)                       # the patch's own red
    # shading: brightness of the red pixels, blurred and spread over the letters' holes
    lum = np.where(isred, r / max(base[0], 1), 1.0).astype(np.float32)
    sh = Image.fromarray(np.clip(lum * 128, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))
    sh = np.asarray(sh).astype(np.float32) / 128
    fill = base[None, None, :] * np.clip(sh, 0.75, 1.15)[..., None]
    # keep the patch's dark edge: only refill the inside (2 px in from the patch box)
    inner = np.zeros(isred.shape, bool); inner[2:-2, 2:-2] = True
    reg[inner] = fill[inner]
    a[y0:y1, x0:x1] = reg
    out = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    # the letters: drawn upright, then turned to lie the way the texture holds the patch
    tx0, ty0, tx1, ty1 = TEXT; w, h = tx1 - tx0, ty1 - ty0
    L = max(w, h); s = 4                                       # drawn 4x big, then shrunk: clean edges
    lay = Image.new('L', (L * s, min(w, h) * s), 0); d = ImageDraw.Draw(lay)
    f = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', int(min(w, h) * s * 0.95))
    bb = d.textbbox((0, 0), 'EBT', font=f); tw, th = bb[2] - bb[0], bb[3] - bb[1]
    k = min(lay.width * 0.92 / tw, lay.height * 0.86 / th)
    if k < 1: f = ImageFont.truetype(f.path, int(f.size * k)); bb = d.textbbox((0, 0), 'EBT', font=f); tw, th = bb[2] - bb[0], bb[3] - bb[1]
    d.text(((lay.width - tw) / 2 - bb[0], (lay.height - th) / 2 - bb[1]), 'EBT', font=f, fill=255)
    lay = lay.rotate(rot, expand=True).resize((w, h), Image.LANCZOS)
    white = Image.new('RGB', (w, h), (238, 236, 230))
    out.paste(white, (tx0, ty0), lay)
    return out

if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]; rot = float(sys.argv[3]) if len(sys.argv) > 3 else 90
    j, bin_ = read_glb(src)
    im_i = 0; bv_i = j['images'][im_i]['bufferView']; bv = j['bufferViews'][bv_i]
    off = bv.get('byteOffset', 0); data = bytes(bin_[off:off + bv['byteLength']])
    img = repaint(Image.open(io.BytesIO(data)), rot)
    buf = io.BytesIO(); img.save(buf, 'JPEG', quality=92); new = buf.getvalue()
    # the new picture goes at the end of the buffer; the old bytes stay where they were (unused)
    while len(bin_) % 4: bin_.append(0)
    bv['byteOffset'] = len(bin_); bv['byteLength'] = len(new); bin_ += new
    write_glb(dst, j, bin_)
    img.save(dst + '.tex.png'); print('wrote', dst, len(new), 'bytes of texture; rot', rot)
