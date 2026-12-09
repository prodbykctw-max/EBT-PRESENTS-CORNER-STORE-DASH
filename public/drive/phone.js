// Phones get a lighter drive (Dec 9 2026, owner: load it "lightning fast"; his picks from the before/after options): the older dogs and birds
// (props.glb) instead of the realistic animals, fewer cars and fewer people on the sidewalks. Desktops are unchanged.
// A phone is a touch-first screen (pointer: coarse), the same test drive.js uses for MOBILE. ?phonelight=0 turns it off on a phone, ?phonelight=1
// turns it on anywhere (to compare).
const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('phonelight') : null;
const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const PHONE_LIGHT_ON = q === '1' ? true : q === '0' ? false : coarse;
/** one-line knobs: traffic = share of the usual traffic (traffic.js TRAFFIC is multiplied by it); peopleSpacing = metres of sidewalk per person
 *  (crowd.js; phones were 6.5, desktops 5); realAnimals = draw the realistic dogs and pigeons (animals.js) */
export const PHONE_LIGHT = { traffic: 0.6, peopleSpacing: 10, realAnimals: false };
