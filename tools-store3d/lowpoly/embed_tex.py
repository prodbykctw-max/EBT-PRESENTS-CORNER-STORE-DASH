# Put a base-colour image into a GLB's first material (the exporter dropped it). python embed_tex.py in.glb image.webp out.glb
import json, struct, sys
src, imgp, out = sys.argv[1:4]
b = open(src, 'rb').read(); jl = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + jl]); bin_ = bytearray(b[20 + jl + 8:])
img = open(imgp, 'rb').read(); pad = (-len(bin_)) % 4; bin_ += b'\0' * pad; off = len(bin_); bin_ += img; bin_ += b'\0' * ((-len(bin_)) % 4)
j['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': len(img)}); j['buffers'][0]['byteLength'] = len(bin_)
mime = 'image/webp' if imgp.endswith('.webp') else 'image/png'
j['images'] = [{'bufferView': len(j['bufferViews']) - 1, 'mimeType': mime}]; j['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]
if mime == 'image/webp': j['textures'] = [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': 0}}}]; j.setdefault('extensionsUsed', []).append('EXT_texture_webp'); j.setdefault('extensionsRequired', []).append('EXT_texture_webp')
else: j['textures'] = [{'sampler': 0, 'source': 0}]
pbr = j['materials'][0].setdefault('pbrMetallicRoughness', {}); pbr['baseColorTexture'] = {'index': 0}; pbr['baseColorFactor'] = [1, 1, 1, 1]
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * ((-len(js)) % 4)
o = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(bin_)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bin_), 0x004E4942) + bytes(bin_)
open(out, 'wb').write(o); print(out, len(o) // 1024, 'KB')
