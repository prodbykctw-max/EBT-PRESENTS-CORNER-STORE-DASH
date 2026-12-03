// The shadows the ceiling lamps throw on the store's floor, as numbers (no canvas, no three.js), so the same code runs in the browser and in node.
// store3d.js bakeLampShadows() draws these values into the floor's lamp-shadow texture. They depend only on the store's layout (layout.json) and
// LAMP, so they are worked out ahead of time by tools-store3d/bake_lampvis.mjs into lampvis.json, fetched during the drive with the rest of the
// store; the build then skips the ~0.5 s (2 s on a phone) this loop costs. lampvis.json carries lampKey() of what it was made from: if the layout,
// LAMP or this file's code has changed since, the key differs and the build works the values out here as before (same result, just slower).
// tests/worker.test.mjs fails when lampvis.json is stale.

/** the lamp-shadow value (0..255, 255 = fully lit) of every floor texel, 2 texels a mask cell, rows from the top. field: layout.field; bw, bh: the board in metres */
export function lampShadowBytes(field, mw, mh, bw, bh, LAMP) {
  const K = 2, W = mw * K, H = mh * K, LAMP_H = LAMP.h, OCC_H = LAMP.occ, R = LAMP.reach;
  const blocked = new Uint8Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) blocked[y * W + x] = field[(y / K) | 0][(x / K) | 0] === '0' ? 1 : 0;
  const lamps = []; for (let zi = 0; zi < 10; zi++) for (let xi = 0; xi < 4; xi++) lamps.push([2.6 + xi * 4.5 + (zi % 2) * 2.0, 4.5 + zi * 4.2]);
  const E = new Float32Array(W * H), N = new Float32Array(W * H), px = W / bw, pz = H / bh, off = [[0, 0], [0.55, 0], [-0.55, 0], [0, 0.55], [0, -0.55]];
  for (const [lx, lz] of lamps) {
    const x0 = Math.max(0, Math.floor((lx - R) * px)), x1 = Math.min(W - 1, Math.ceil((lx + R) * px)), z0 = Math.max(0, Math.floor((lz - R) * pz)), z1 = Math.min(H - 1, Math.ceil((lz + R) * pz));
    for (let zt = z0; zt <= z1; zt++) for (let xt = x0; xt <= x1; xt++) {
      const wx = (xt + 0.5) / px, wz = (zt + 0.5) / pz, d = Math.hypot(wx - lx, wz - lz); if (d >= R) continue;
      const f = 1 - (d / R) * (d / R), w = f * f, i = zt * W + xt; N[i] += w;
      if (blocked[i]) { E[i] += w; continue; }   // under a fixture: not seen, left unshaded
      let vis = 0;
      for (const [ox, oz] of off) {
        const tx = lx + ox, tz = lz + oz, steps = Math.max(4, Math.ceil(Math.hypot(tx - wx, tz - wz) * 6)); let seen = 1;
        for (let k = 1; k < steps; k++) { const t = k / steps; if (t * LAMP_H > OCC_H) break; const cx = Math.floor((wx + (tx - wx) * t) * px), cz = Math.floor((wz + (tz - wz) * t) * pz); if (cx >= 0 && cz >= 0 && cx < W && cz < H && blocked[cz * W + cx]) { seen = 0; break; } }
        vis += seen;
      }
      E[i] += w * vis / off.length;
    }
  }
  const q = new Uint8ClampedArray(W * H);   // (the same clamp and rounding the canvas's ImageData applied to these numbers)
  for (let i = 0; i < W * H; i++) { const lit = N[i] > 0 ? (LAMP.ambient + E[i]) / (LAMP.ambient + N[i]) : 1; q[i] = (1 - LAMP.strength * (1 - lit)) * 255; }
  return q;
}

/** what lampShadowBytes' answer depends on, hashed (FNV-1a over its own code, the board, LAMP and the mask) */
export function lampKey(field, mw, mh, bw, bh, LAMP) {
  const s = lampShadowBytes.toString() + '|' + [mw, mh, bw, bh].join(',') + '|' + JSON.stringify([LAMP.h, LAMP.occ, LAMP.reach, LAMP.ambient, LAMP.strength]) + '|' + field.join('\n');
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ s.length;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 0x01000193); h2 = Math.imul(h2 ^ c, 0x5bd1e995); }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/** lampvis.json's values, or null if it is not for this layout / LAMP / code */
export function lampFromFile(data, key, W, H) {
  if (!data || data.key !== key || data.w !== W || data.h !== H || typeof data.b64 !== 'string') return null;
  const bin = atob(data.b64); if (bin.length !== W * H) return null;
  const q = new Uint8ClampedArray(W * H); for (let i = 0; i < q.length; i++) q[i] = bin.charCodeAt(i);
  return q;
}
