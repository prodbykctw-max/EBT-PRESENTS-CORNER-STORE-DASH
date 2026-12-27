# Rebuild a .glb's binary chunk from its buffer views only, dropping bytes nothing points at (fix_patch.py / rebake_lite.py append the
# new picture and leave the old one behind). Same data, same views, smaller file.   python3 tools-story/compact_glb.py FILE.glb ...
import json, struct, sys

def compact(path):
    b = open(path, 'rb').read()
    n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n])
    bo = 20 + n + 8; bl = struct.unpack('<I', b[20 + n:24 + n])[0]; old = b[bo:bo + bl]
    new = bytearray()
    for bv in j['bufferViews']:
        off = bv.get('byteOffset', 0); data = old[off:off + bv['byteLength']]
        while len(new) % 4: new.append(0)
        bv['byteOffset'] = len(new); new += data
    while len(new) % 4: new.append(0)
    j['buffers'][0]['byteLength'] = len(new)
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(new)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(new), 0x004E4942) + bytes(new)
    open(path, 'wb').write(out); print(path, len(b), '->', len(out))

for p in sys.argv[1:]: compact(p)
