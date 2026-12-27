// The "polish" look (Dec 27 2026). THE DEFAULT since Dec 27 2026 (owner: "keep all of it"); ?fx=0 (or old / off) gives back the look before it,
// to compare. Off, every shader and mesh is exactly as before (the extra code is only spliced in when this is on). What it adds, from the realistic-3d-look and fake-godrays notes:
//   drive  (real.js wallPatch): weathering on the building walls: patchy stains at two sizes, rain streaks under the windows, runoff under
//          the roofline, splash grime at the foot; each building a little warmer or cooler. Walls only, never glass, signs or towers.
//   store  (store3d/polish.js): daylight through the front glass: soft sun patches on the floor, faint see-through light shafts and a few slow
//          dust motes in them. All steady: nothing pulses or flashes.
export const POLISH = (() => { try { return !/^(0|old|off)$/i.test(new URLSearchParams(location.search).get('fx') || ''); } catch (e) { return true; } })();
