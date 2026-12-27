/* ============================================================
   CORNER STORE DASH — standalone EBT game
   The uploaded mockup IS the board: collision + nav are derived
   from its pixels at load (floor = light, obstacles = dark).
   ============================================================ */
"use strict";

// The global leaderboard lives on the Worker that serves the game (worker/index.js, /api/scores).
// On the main link it's the same site (""); the GitHub Pages copy calls the Worker by its full address.
var LIVE_URL = "https://ebt-corner-store-dash.prodbykctw.workers.dev";
var API_BASE = /\.github\.io$/.test(location.hostname) ? LIVE_URL : "";

var IW=853, IH=1844;          // board image dimensions
var MC=4, MW=Math.ceil(IW/MC), MH=Math.ceil(IH/MC);   // mask cells (4px)
var GC=16, GW=Math.ceil(IW/GC), GH=Math.ceil(IH/GC);  // nav cells (16px)

var PAL={pink:"#E85D9E",magenta:"#C2255C",gold:"#F5C518",cream:"#FFF3E0",coral:"#F08C4B",navy:"#1E2340"};

// x/y are each item's real shelf-front spot: walked out from the exact pixel
// position of that product's art on the board (produce apples, the snack
// bags, the meat tray, etc.) down to the nearest walkable floor cell with
// boxFree/snapToField, so the pickup floats right at the edge of ITS OWN
// shelf in ITS OWN aisle — not a shared spot in the center walkway. shelf
// is the on-board bounding box of that same product art, used to draw a
// highlight around it while it's the active pickup (see drawShelfHighlight).
// The EBT LIST panel rows are NOT fixed per item — see drawList.
var ITEMS=[
 {id:"APPLE",       x:228,y:1070, shelf:{x:175,y:963,w:108,h:52},  pts:100, icon:"apple"},
 {id:"CHIPS",       x:244,y:889,  shelf:{x:125,y:760,w:240,h:70},  pts:100, icon:"chips"},
 {id:"CHICKEN",     x:599,y:1083, shelf:{x:495,y:950,w:210,h:70},  pts:100, icon:"chicken"},
 {id:"LEMONADE",    x:239,y:699,  shelf:{x:212,y:578,w:55, h:62},  pts:100, icon:"lemonade"},
 {id:"BREAD",       x:209,y:519,  shelf:{x:125,y:395,w:170,h:65},  pts:100, icon:"bread"},
 {id:"MILK",        x:190,y:292,  shelf:{x:128,y:160,w:122,h:70},  pts:100, icon:"milk"},
 {id:"RICE & BEANS",x:612,y:280,  shelf:{x:492,y:155,w:242,h:70},  pts:200, icon:"beans"}
];
/* Pay zones, one per register, on the customer side of each counter.
   These used to sit at x=402..430 — out in the centre walkway, a good 100px
   clear of the counters, with a "PAY ->" arrow pointing at the registers you
   were not actually standing at. Now each pad hugs the counter it belongs to.

   Measured off the board art with the game's own floorish() classifier rather
   than by eye: the three counter bodies occupy x 504..712 at y 324..476,
   504..656 and 680..832. x=500 is the rightmost centre the player can occupy
   along the full height of every band (boxFree needs x+3 clear, and the
   counter edge is 504), so the pads stop there and the player ends up flush
   against the register. Sampling the band's maximum instead would give 512,
   but that only holds on the inset banner rows — the pad would reach past
   where you can stand for most of its height. */
var PADS=[[452,348,500,468],[452,528,500,648],[452,704,500,824]];
var SPAWN_P={x:415,y:1380}, SPAWN_B={x:650,y:320};
/* Bully speed curve, cut 30% across the board (was 90/205/8/253). At the old
   numbers he topped out at 253 against the player's 260 - 97% of your speed
   with a full cart, which is why a full list felt unescapable rather than
   tense. Every term is scaled by 0.70 so the whole curve slows, not just the
   opening: idle 35%->24% of player speed, base hunt 79%->55%, capped chase
   97%->68%. Raise B_CAP first if he ever needs teeth back; it is the term that
   decides how the last two pickups feel. */
/* Store-motion pass: his path used to be a staircase of 16 px grid steps and he now cuts straight across the floor
   (pathAim), which is up to ~40% shorter on a diagonal and made him arrive sooner at the same speed. The three hunt
   terms are 0.90x what they were (143 / 5.6 / 177) so he closes in at about the old pace: in the same bot runs the
   win rate went 16/100 (old), 7/60 (straight paths, old speeds), 14/120 (straight paths, these speeds). */
var PSPEED=260, B_IDLE=63, B_BASE=129, B_PER_ITEM=5.0, B_CAP=153;
// Scripted playtests (real BFS pathing, no cheating) kept ending 2-3 items
// in, 6-13s in: grabbing item #1 flips S.active straight to full hunt speed
// with zero warning, and a continue drops the player back in at the same
// instant hunt speed too - no beat to get your bearings either time. These
// don't change steady-state difficulty (by AGGRO_RAMP seconds in, speed is
// identical to before) - they only soften the two "surprise" transitions.
var AGGRO_RAMP=2.2, CONTINUE_GRACE=1.2;
/* He hunts like a person, not a homing missile (updateBully):
   - cut-offs: in sight, he heads for where you'll be B_PREDICT s from now along your line, not where you were
   - out of sight he goes to where he last saw you and looks around ("?"); after B_SEARCH s he follows his nose to you
   - spotting you again: "!" and a burst (B_BURST x speed for B_SPOT_BURST s)
   - the lunge: close (LUNGE_R px) and in the open he stops and winds up for LUNGE_WIND s (a red ring flares under
     him: your cue), then dashes LUNGE_T s at LUNGE_V px/s at where you were. Faster than you, but short: sidestep or
     turn a corner during the wind-up and it misses ("CLOSE CALL!"); then he's winded (half speed for 0.45 s) and
     can't lunge again for LUNGE_CD s. */
var B_PREDICT=0.5, B_SEARCH=1.4, B_BURST=1.22, B_SPOT_BURST=0.8;
var LUNGE_R=165, LUNGE_WIND=0.46, LUNGE_T=0.42, LUNGE_V=330, LUNGE_CD=4.2;
/* Smooth motion (docs/GAME_DESIGN.md, "Store motion: why it was choppy and what fixed it").
   - The game moves everyone in fixed 1/120 s steps (STEP) and draws them in between two steps, so speed, collisions
     and the bully's decisions are the same at 30, 60 or 120 fps, and an uneven frame can't make anyone hop or stall.
     A frame longer than MAX_FRAME (a hitch) is only caught up to MAX_FRAME.
   - Speed eases instead of snapping: the player reaches ~90% of the stick's speed in 0.09 s (P_ACCEL_T) and
     stops in about 0.075 s, drifting ~6 px (P_STOP_T); the bully turns and changes speed over B_TURN_T.
   - The drag: under STICK_DEAD px of thumb travel you stand still, then speed ramps up to full at STICK_FULL px.
   - Facing only swaps between side-on and up/down when the new axis is clearly bigger (FACE_BIAS), so a diagonal
     doesn't flicker the sprite between two directions every frame.
   - Walls: you slide along a wall at the speed of the part of your push that runs along it, and pushing (nearly)
     straight into a wall stands you still instead of shaking you side to side (SLIDE_MIN_SIN: within ~8 degrees of
     straight on). From 30 degrees off straight-on the slide is full speed, as before (SLIDE_FULL_SIN). */
var STEP=1/120, MAX_FRAME=0.1;
var P_ACCEL_T=0.04, P_STOP_T=0.025, B_TURN_T=0.08;
var STICK_DEAD=6, STICK_FULL=22;
var FACE_BIAS=1.25, FACE_HOLD=0.18, SLIDE_MIN_SIN=0.14, SLIDE_FULL_SIN=0.5;
/* The race to the store (the drive's chase): with a lead he comes in through the door that many seconds into the run;
   on your tail, right behind you. DOOR is the welcome mat, between the cart corrals. */
var DOOR={x:415,y:1590}, BULLY_IN_MIN=2, BULLY_IN_MAX=30, BULLY_IN_TAIL=1.4;
// Scoring (owner, Nov 2026: "more points for beating it before the bully even makes it inside, and a better scoring
// system"). The leaderboard checks every part of it (worker/score-rules.js validateLive3, payload v: 3).
//   items: 100 each, RICE & BEANS 200; an item grabbed within COMBO_WINDOW s of the one before is a combo: x2, then x3
//   checkout: CHECKOUT, plus the speed bonus SPEED_MAX - SPEED_PER_S per second in the store (0 from 2 minutes),
//   plus BEAT_OUT if you pay before the bully even walks in, plus NO_CATCH if he never grabbed you (continue unused)
var COMBO_WINDOW=4, COMBO_MAX=3, CHECKOUT_PTS=500, SPEED_MAX=3000, SPEED_PER_S=25, BEAT_OUT=2000, NO_CATCH=1000;
function commas(n){ return String(n).replace(/\B(?=(\d{3})+(?!\d))/g,","); }
var CATCH_R=30, PICK_R=36;
var BULLY_LINES=["HEY! YOU!","GIMME THAT!","GET BACK HERE!","THOSE ARE MINE!"];

/* ---------- state ---------- */
var S={mode:"boot",score:0,got:{},nGot:0,active:false,t:0,runT:0,muted:false,line:0};

/* ---------- haptics ----------------------------------------------------
   Every touch the player makes answers back. Patterns are deliberately
   short — a tick you feel and don't notice — except the moments that should
   land in your hand: bagging an item, the list going complete, getting caught.
   Independent of the mute button on purpose: mute is about not making noise
   in public, which is exactly when you still want the feel.
   Android: the Vibration API. iPhone: Safari has no Vibration API, but since
   iOS 17.4 toggling an <input type="checkbox" switch> plays the system haptic
   tick, so a hidden one is clicked once per pulse of the pattern (iOS only
   allows it while the page is handling a touch, so taps and drags always
   tick; events like a pickup tick when they land mid-gesture). */
var HAPTICS = typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
var hapLast = 0, hapSwitch = null;
function hapIOS(){
  if(hapSwitch===null){
    hapSwitch=false;
    try{
      var lb=document.createElement("label"), inp=document.createElement("input");
      inp.type="checkbox"; inp.setAttribute("switch",""); lb.appendChild(inp);
      lb.setAttribute("aria-hidden","true");
      lb.style.cssText="position:fixed;left:-99px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
      document.body.appendChild(lb); hapSwitch=lb;
    }catch(e){}
  }
  if(hapSwitch) try{ hapSwitch.click(); }catch(e){}
}
function haptic(pattern, minGapMs){
  var now = (typeof performance !== "undefined" ? performance.now() : Date.now());
  if(minGapMs && now - hapLast < minGapMs) return;
  hapLast = now;
  if(HAPTICS){ try{ navigator.vibrate(pattern); }catch(e){} return; }
  // iPhone: one tick per "on" segment of the pattern, spaced like the pattern
  var segs = typeof pattern==="number" ? [0,pattern] : pattern, at=0;
  for(var i=0;i<segs.length;i++){
    if(i%2===1){ if(at===0) hapIOS(); else setTimeout(hapIOS, at); }
    at+=segs[i];
  }
}
var HAP = {
  tap:      12,                    // any button
  turn:     16,                    // d-pad / joystick changes direction
  pick:     [0,22,45,22],          // item bagged
  listDone: [0,30,55,30,55,60],    // checkout just unlocked
  alert:    [0,45,70,45],          // the bully clocks you
  near:     9,                     // he is right behind you (throttled)
  caught:   [0,110,70,180],        // run over
  win:      [0,45,60,45,60,150]
};
var player=null, bully=null, bubbles=[];
var board=null, bctx=null, view=null, vctx=null;
var walk=null, field=null, nav=null;   // Uint8Array masks
var MASKINFO={specks:[],shadowCells:0};   // what buildMasks opened beyond the colour test (tests read it through __csd.mask)
var scale=1;

/* ---------- motion (GSAP) ------------------------------------------------
   Screens, buttons, pop-ups and numbers move with GSAP (inlined into this page at build time; the drive uses the
   same copy) instead of switching on and off. Motion only: art, colours and layout are untouched. Phones set to
   reduce motion get the old instant changes, and so does any copy of the page without GSAP. */
var GS=(typeof gsap!=="undefined")?gsap:null;
var MOTION=!!GS && !(typeof matchMedia==="function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
// When the phone stalls (the first sound starting up on the START DRIVE tap took ~0.4 s in testing), GSAP would count
// the stall as time passed and a 0.3 s fade would already be over on the first frame you see: a hard cut. Any gap
// over 0.2 s counts as one frame instead, so a fade always plays from its start. (One GSAP for the page: the drive
// uses this copy too.)
if(GS) GS.ticker.lagSmoothing(200,33);
// the score as drawn: counts up to S.score (draw() and the list HUD read it)
var SHOWN={v:0};
function shownScore(){ return MOTION? Math.round(SHOWN.v) : S.score; }
// the active item pops into place when it appears; the PAY spots pop in when the list is done
var REVEAL={k:1,idx:-1}, PAYIN={k:1,on:false};
// overlays: fade in while their contents rise in one after another; fade out without catching taps on the way.
// Every screen-to-screen fade in the game (overlays, the boot loader, the drive's cover, loader and exit) takes
// SCREEN_FADE seconds, so the hand-offs all move at one pace.
var SCREEN_FADE=0.3;
// coverNow: the overlay's backing is up at once (a solid how-to-play, or the title coming up under the boot loader),
// so nothing behind it shows through on the way in. contentDelay: its words and buttons wait that long to rise.
// GLIDE ("nothing just appears"): a panel opened by a button grows out of that button and shrinks back into it, and
// the plain-black how-to-play screens bring their words in from the button that opened them. MOTION ONLY: the
// state (S.mode, which overlay is up) changes exactly when it always did, and the end state of every screen is the
// same. Under reduced motion (MOTION off) none of this runs. from: the button that opened the overlay.
function glideFrom(btn){   // the button's centre in viewport pixels (the overlays fill the viewport), or null
  if(!MOTION||!btn||!btn.getBoundingClientRect) return null;
  var r=btn.getBoundingClientRect(); if(!r.width||!r.height) return null;
  var x=r.left+r.width/2, y=r.top+r.height/2;
  return {x:x,y:y,org:x+"px "+y+"px"};
}
function cineArt(o){   // the how-to-play screens' painted background (shell2.html .cn-bg): the title's own art, set when the screen first comes up
  var bg=o.querySelector(".cn-bg[data-art]"); if(!bg || bg.style.backgroundImage) return;
  var src=(typeof TITLE_ART_SRC!=="undefined")? TITLE_ART_SRC[bg.getAttribute("data-art")] : "";
  if(src && src.length>40) bg.style.backgroundImage='url("'+src+'")';
}
function cineFree(o){ var bg=o.classList.contains("cine")&&o.querySelector(".cn-bg[data-art]"); if(bg) bg.style.backgroundImage=""; }   // the painting's memory goes back once the screen is gone
function overlayIn(o,contentDelay,from,turned){
  if(o.classList.contains("cine")) cineArt(o);
  if(!MOTION){ o.classList.add("ready"); return; }
  // the film-title how-to-play screens play their own entrance (shell2.html, CSS, once per showing): nothing here moves them
  if(o.classList.contains("cine")){ GS.killTweensOf(o); GS.killTweensOf(o.children); GS.set(o,{pointerEvents:"auto",opacity:1}); o.classList.add("ready"); return; }
  GS.killTweensOf(o); GS.killTweensOf(o.children);
  GS.set(o,{pointerEvents:"auto"});
  var solid=o.hasAttribute("data-solid"), g=glideFrom(from);
  // the plain-black how-to-play screens (data-solid) cover the game at once, so nothing of it ever shows through;
  // only their words and button move
  if(g&&!solid&&turned) GS.to(o,{opacity:1,scale:1,duration:0.2,ease:"power2.out",clearProps:"transform,transformOrigin"});   // reopened while it was still shrinking away: from where it is
  else if(g&&!solid) GS.fromTo(o,{opacity:0,scale:0.55,transformOrigin:g.org},{opacity:1,scale:1,duration:0.24,ease:"power3.out",clearProps:"transform,transformOrigin"});
  else if(solid||contentDelay) GS.set(o,{opacity:1});
  else GS.fromTo(o,{opacity:0},{opacity:1,duration:SCREEN_FADE,ease:"power2.out"});
  // .ready once everything has risen: TAP TO START's pulse waits for it (shell2.html), so it never pops in early
  var ready=function(){ o.classList.add("ready"); };
  if(g&&solid){   // each line and button comes in from the button's centre (measured now, at rest, before anything moves)
    var dx=[], dy=[];
    Array.prototype.forEach.call(o.children,function(t){ var c=t.getBoundingClientRect(); dx.push(g.x-(c.left+c.width/2)); dy.push(g.y-(c.top+c.height/2)); });
    GS.fromTo(o.children,{x:function(i){ return dx[i]; },y:function(i){ return dy[i]; },opacity:0,scale:0.5},
      {x:0,y:0,opacity:1,scale:1,duration:0.38,delay:contentDelay||0,ease:"power3.out",stagger:0.05,clearProps:"transform,opacity",onComplete:ready});
  }
  else if(g) GS.fromTo(o.children,{opacity:0},{opacity:1,duration:0.24,delay:contentDelay||0,ease:"power2.out",stagger:0.04,clearProps:"opacity",onComplete:ready});
  else GS.fromTo(o.children,{y:18,opacity:0,scale:0.96},{y:0,opacity:1,scale:1,duration:0.45,delay:contentDelay||0,ease:"back.out(1.6)",stagger:0.06,clearProps:"transform,opacity",onComplete:ready});
}
function overlayOut(o){
  GS.killTweensOf(o); GS.killTweensOf(o.children);
  o._leaving=true; GS.set(o,{pointerEvents:"none"});
  var g=o.hasAttribute("data-solid")?null:glideFrom(o._from);   // back into the button it came out of
  var v={opacity:0,duration:g?0.2:SCREEN_FADE,ease:g?"power2.in":"power1.inOut",onComplete:function(){ o._leaving=false; o.classList.remove("on"); cineFree(o); GS.set(o,{clearProps:"opacity,pointerEvents,transform,transformOrigin"}); }};
  if(g){ v.scale=0.55; v.transformOrigin=g.org; }
  GS.to(o,v);
}
// buttons give under the finger and spring back (the dip matches the old CSS press: 3px for big buttons, 1px small)
function springButtons(){
  if(!MOTION) return;
  Array.prototype.forEach.call(document.querySelectorAll("button"),function(b){
    if(b.classList.contains("cn-go")) return;   // the how-to-play START tags press with CSS (shell2.html .cn-go:active): GSAP would bake their CSS grow-in into the transform
    var dip=b.classList.contains("btn")?3:1;
    b.addEventListener("pointerdown",function(){ GS.to(b,{scale:0.93,y:dip,duration:0.08,ease:"power2.out",overwrite:"auto"}); });
    var up=function(){ GS.to(b,{scale:1,y:0,duration:0.55,ease:"elastic.out(1,0.45)",overwrite:"auto"}); };
    b.addEventListener("pointerup",up); b.addEventListener("pointerleave",up); b.addEventListener("pointercancel",up);
  });
}

/* ---------- mask build ----------
   Collision geometry is measured, not guessed: a per-pixel floor
   classifier (bright + not blue-dominant, so it correctly rejects
   the storefront's blue window glass) traces natural shelf
   silhouettes, clipped against an accurately measured left/right
   wall-boundary curve (CLIP_L/CLIP_R, one sample per 4px mask row,
   read directly off the artwork — see /areas/corner-store-dash.md
   for how these were derived) so the aisles run their full true
   width instead of the old guessed wall-seal rectangles. A short
   list of explicit rects covers flat-colored props the classifier
   can't read correctly (signs, the mat, cart corrals). ---------- */
var CLIP_CY0=73;
var CLIP_L=[109,109,109,108,109,109,109,108,108,106,106,106,105,105,104,104,104,104,104,101,96,92,87,83,81,80,80,80,80,80,79,79,78,77,77,77,77,77,76,76,75,75,74,74,73,73,73,72,72,71,71,70,70,70,69,69,69,69,68,68,68,67,67,66,66,66,65,64,64,63,63,63,63,62,62,62,64,64,64,63,62,60,59,59,59,59,59,59,59,59,59,58,58,57,56,56,56,56,56,55,55,57,56,56,55,54,51,54,53,53,52,52,49,49,49,49,48,48,47,47,47,47,46,46,45,45,47,46,46,46,46,44,45,46,46,45,45,43,41,41,42,42,42,42,42,43,44,43,42,41,39,38,38,37,37,37,37,37,37,36,36,36,35,35,35,35,35,35,35,34,34,34,33,32,32,31,30,31,32,32,32,32,31,30,30,30,30,30,29,27,27,27,27,26,26,25,24,23,24,24,24,24,24,23,23,24,23,22,22,20,19,19,20,20,20,19,18,17,17,18,17,17,16,15,14,14,15,15,14,14,13,12,12,13,13,13,12,11,9,9,10,9,9,9,7,7,7,8,8,8,8,7,5,5,7,7,6,6,5,2,2,3,4,4,6,7,7,10,12,13,14,15,15,15,14,14,13,13,13,13,12,12,12,11,11,11,10,10,10,9,9,8,8,8,7,7,6,6,6,6,6,7,8,9,10,12,13,13,14,14,11,10,9];
var CLIP_R=[760,762,763,765,765,765,766,766,767,768,767,767,767,767,770,775,780,786,791,795,797,800,805,808,810,813,814,814,816,818,820,823,828,832,835,839,841,841,841,841,840,840,840,840,841,841,832,818,804,789,775,769,769,769,769,769,769,769,769,769,771,772,774,776,776,778,779,780,781,784,785,787,789,790,791,785,769,743,717,691,672,662,658,658,658,665,672,690,703,716,725,731,732,732,733,733,733,734,735,734,732,732,734,733,733,733,733,732,732,732,732,732,732,732,732,732,732,733,733,733,733,734,734,739,749,766,783,800,813,821,822,824,825,827,828,830,831,833,834,836,835,828,820,812,804,797,797,797,797,796,796,796,796,796,796,796,799,808,817,826,835,841,841,841,841,841,841,841,836,824,812,799,786,779,780,780,782,782,783,783,784,786,790,793,797,799,800,800,801,801,802,802,803,803,804,804,805,805,806,806,806,807,807,807,808,808,809,809,810,810,811,811,812,813,813,813,814,814,813,813,813,814,814,816,818,818,817,818,818,819,820,822,821,821,821,822,822,824,825,825,824,825,825,825,827,828,828,827,828,828,828,830,832,832,833,833,834,834,835,836,836,836,836,837,837,837,839,839,838,839,839,840,840,842,842,843,843,844,844,845,845,846,846,846,847,847,848,848,849,849,850,850,851,851,852,852,852,852,852,852,852,852,852,852,852,852,852,852,852,852,852,852,852];
function buildMasks(imgCanvas){
  var ctx=imgCanvas.getContext("2d");
  var data=ctx.getImageData(0,0,IW,IH).data;
  walk=new Uint8Array(MW*MH);
  function floorish(x,y){
    if(x<0||y<0||x>=IW||y>=IH) return 0;
    var i=(y*IW+x)*4, r=data[i],g=data[i+1],b=data[i+2];
    return ((r+g+b)/3>150 && b<r+40) ? 1 : 0;
  }
  for(var cy=0;cy<MH;cy++)for(var cx=0;cx<MW;cx++){
    var bx=cx*MC, by=cy*MC;
    var n=floorish(bx+1,by+1)+floorish(bx+3,by+1)+floorish(bx+1,by+3)+floorish(bx+3,by+3);
    walk[cy*MW+cx]=n>=3?1:0;
  }
  // forbid: every cell that was closed on purpose (an explicit rect or the measured wall curve). The floor-shadow
  // and floor-speck passes below only ever open cells of painted floor, never one of these.
  var forbid=new Uint8Array(MW*MH);
  function setRect(x0,y0,x1,y1,v){
    for(var y=Math.max(0,y0/MC|0);y<Math.min(MH,Math.ceil(y1/MC));y++)
      for(var x=Math.max(0,x0/MC|0);x<Math.min(MW,Math.ceil(x1/MC));x++){ walk[y*MW+x]=v; forbid[y*MW+x]=v?0:1; }
  }
  setRect(0,0,IW,95,0);
  // accurate outer-wall clip, one measured row per mask cell
  for(var i=0;i<CLIP_L.length;i++){
    var cyy=CLIP_CY0+i; if(cyy>=MH) break;
    var loCell=Math.max(0,(CLIP_L[i]-1)/MC|0), hiCell=Math.min(MW,(CLIP_R[i]/MC|0)+2);
    for(var x3=0;x3<loCell;x3++){ walk[cyy*MW+x3]=0; forbid[cyy*MW+x3]=1; }
    for(var x4=hiCell;x4<MW;x4++){ walk[cyy*MW+x4]=0; forbid[cyy*MW+x4]=1; }
  }
  setRect(0,1540,IW,IH,0);
  // --- SIGNAGE IS AN OVERLAY, NOT A WALL ---------------------------------
  // Each aisle unit is a pink header banner sitting ON TOP of the shelf. In
  // top-down terms the banner is drawn over the floor BEHIND the shelf, so
  // it must be walkable — otherwise every horizontal lane is silently
  // narrowed by ~35px and some pinch shut entirely. The color classifier
  // can't know this (pink isn't floor-colored), so the banner strips are
  // measured off the art and forced walkable here. Same for the ENTRANCE
  // sign and the corner planter: flat props you walk past, not obstacles.
  // Only real furniture (shelf bodies, counters, cart corrals) blocks.
  var BANNERS=[[136,108,372,148],[497,108,741,148],[506,327,714,363],[127,352,391,387],
               [511,508,714,543],[115,531,391,565],[506,682,716,717],[95,721,382,756],
               [481,912,724,945],[72,918,391,951],[60,1095,388,1129],[456,1100,738,1133],
               [48,1285,376,1318],[449,1285,747,1320]];
  for(var bi=0;bi<BANNERS.length;bi++){ var bn=BANNERS[bi]; setRect(bn[0],bn[1],bn[2],bn[3],1); }
  // ENTRANCE sign overlay. Left edge pulled 728 -> 710: a 10px grid read puts
  // the checkout counter's dark edge at x=707-709 and the sign's border at
  // x=730, so x 710..729 is clean tile. The classifier lost that strip to the
  // counter's shadow, leaving a visible band of floor you could not stand on
  // right where the aisle passes the sign. 710 sits tight to the counter.
  // Bottom edge 845 -> 858. The decal has a painted dark border, and its bottom
  // one occupies y=847..852. The overlay stopped at 845, so that border stayed
  // classified as not-floor and became a 5px fence running x=737..792 straight
  // across the corridor between the registers and the mat - walk down that side
  // and you stop dead at y=846. It is paint on a floor mat, not an obstacle.
  setRect(710,575,800,858,1);   // ENTRANCE mat — overlay, borders included
  // Checkout counters cast a shadow to their right that the colour classifier
  // reads as not-floor, so a ~6px band of tile beside each counter was dead.
  // The counters' dark bodies all end at x=707-709 (10px grid read), so opening
  // from 709 leaves them solid while giving the lane back its full width.
  setRect(709,326,732,575,1);   // counter shadow strip, checkout 1 + the gap
  setRect(752,272,786,402,1);   // corner planter — overlay
  // entry / welcome mat / doorway: fully open floor, only the cart corrals block.
  // The band stops at y=1610 where the storefront floor actually ends. It used
  // to run to 1650, which opened a ~30px strip of pavement BELOW the corrals —
  // outside the store, shorter than the sprite, and the thing that made the
  // welcome mat feel like it grabbed you.
  // Measured off the art: the cream interior floor ends at y~1555, the WELCOME
  // mat runs y=1560..1630, and navy street pavement starts at y=1640. So the
  // vestibule is walkable THROUGH the bottom of the mat, and the hard edge goes
  // at 1634 - the threshold, not the middle of the mat. (v2.3 cut this at 1610,
  // which sliced the mat in half and stopped you dead halfway across it. v2.2
  // cut it at 1650, which opened a strip of street below the corrals. The
  // corrals are now blocked to the same 1634 so neither pocket can come back.)
  setRect(14,1470,840,1634,1);
  // The tile runs out to the image edge here (read off the art: mean brightness 180-235 at x=0..14 from y=1360 and at
  // x=840..852 from y=1480, down to the storefront line at y~1555), but the measured wall curve (CLIP_L 8..12) and the
  // vestibule band's 14 / 840 ends closed a 10-14 px strip of it along both screen edges: floor you could see and not
  // stand on. Open it to the 4 px border guard below.
  setRect(4,1360,14,1556,1); setRect(840,1480,IW-4,1556,1);
  // Cart corrals, re-measured off the art with a 10px grid overlay rather than
  // eyeballed: both top rails start at y~1498 and the posts span x 41..227 and
  // x 600..790. The old rects started at y=1478 and ran x 18..215 / 588..808,
  // which ate a ~25px band of real tile above each corral (624 + 490 mask cells
  // of floor you could see and not walk on) while missing the posts' outer edge.
  setRect(39,1497,229,1634,0); setRect(598,1497,792,1634,0);   // cart corrals
  setRect(0,1634,IW,IH,0);
  // Top-left lane: the strip between the left wall and the Dairy shelf is real
  // floor, but a few small props sitting on it broke the color run into
  // fragments, so the flood fill dropped the whole lane and the top-left corner
  // was sealed. Props are overlays (see the ground rule above) — open the lane.
  setRect(108,100,138,300,1);
  // Board-edge guards. The store's tile genuinely runs to x=0 and x=852 along
  // the lower half, so the old 10px/8px guards were clipping real floor at both
  // edges. 4px is enough to keep the footprint off the image border.
  setRect(0,0,4,IH,0); setRect(IW-4,0,IW,IH,0);
  // The top-right wall face reads as floor to the colour classifier: it is the
  // pale painted wall under the LOW PRICES sign, drawn in perspective, not
  // ground. The measured floor edge at y=292 is x=760 and the wall leans further
  // left as it goes up, so nothing at or right of 760 in the top band is floor.
  // Blocking it kills the walkable island that sat up there.
  setRect(760,96,IW,300,0);
  // The same wall-face-reads-as-floor problem continues past y=300: the LOW
  // PRICES sign and the storefront windows below it are painted on the same
  // pale wall, and CLIP_R (plus the corner-planter overlay at x1=786) was
  // measured/opened generously enough that the player could walk onto the
  // sign itself and partway into the glass — user-reported and confirmed by
  // sampling the actual art: the sign's dark border sits at x~780-790 through
  // this range and the window glass starts at x~792-800 by y~460-500, both
  // well inside what was previously walkable (up to x~840 at y~440). This
  // runs last, after CLIP_R/the planter rect/banners, specifically so it
  // can't be re-opened by any of them. Staircased rather than per-row since a
  // wall boundary doesn't need 4px precision — each step leaves 15-20px of
  // margin before the sign/glass's actual dark edge, erring toward blocking
  // a sliver of real floor over ever standing on the glass. Past y=660 the
  // existing curve already tracks the true trim line correctly (checked
  // against the art), so this stops there.
  setRect(765,300,IW,350,0);
  setRect(768,350,IW,410,0);
  setRect(772,410,IW,470,0);
  setRect(777,470,IW,530,0);
  setRect(782,530,IW,590,0);
  setRect(788,590,IW,660,0);
  // light despeckle: fill single-cell pits only (classifier + wall clip already leave a clean edge)
  var w2=new Uint8Array(walk);
  for(var y2=1;y2<MH-1;y2++)for(var x2=1;x2<MW-1;x2++){
    if(walk[y2*MW+x2]) continue;
    var s=0;
    for(var dy=-1;dy<=1;dy++)for(var dx=-1;dx<=1;dx++){ if(dx||dy) s+=walk[(y2+dy)*MW+x2+dx]; }
    if(s>=7) w2[y2*MW+x2]=1;
  }
  walk=w2;
  // playfield = flood from player spawn
  field=new Uint8Array(MW*MH);
  var q=[((SPAWN_P.y/MC|0)*MW+(SPAWN_P.x/MC|0))];
  field[q[0]]=1;
  while(q.length){
    var c=q.pop(), cx2=c%MW, cy2=(c/MW)|0;
    var nb=[c-1,c+1,c-MW,c+MW];
    for(var i=0;i<4;i++){
      var n2=nb[i];
      if(n2<0||n2>=MW*MH) continue;
      if(i===0&&cx2===0) continue; if(i===1&&cx2===MW-1) continue;
      if(!walk[n2]||field[n2]) continue;
      field[n2]=1; q.push(n2);
    }
  }
  /* ---- painted floor the colour test could not read: shelf shadows and floor specks (milk-block fix) ----------
     The floor test above is "bright and not blue". A shelf (and a counter) throws a soft brown shadow on the tile
     in front of and beside it, 10-16 px wide, darker than the test's 150 cut-off: it was read as wall, so you
     stopped 14 px short of every shelf front (the Dairy aisle's Milk spot is right under one) with clear tile in
     front of your feet. A few small dark specks on the tile (a crumb on a pink tile at x 142..153, y 295..307, 43 px
     left of the Milk spot) were read as walls too. Neither is an obstacle, so both are opened here, after the flood
     fill, so that only floor the player can already reach is ever extended:
       shadow: a cell whose colour is the floor colour darkened (red > green > blue in floor proportions, not the
               navy of a shelf base, the saturated orange / red of products, or a wall) and that touches the floor,
               up to SHADOW_REACH cells (4 px each) out along the shadow;
       speck:  a blocked blob of at most SPECK_MAX cells that has floor on every side.
     Cells closed on purpose (forbid: the wall curve, the corrals, the wall steps, the screen edge) stay closed. */
  function shadowish(x,y){
    if(x<0||y<0||x>=IW||y>=IH) return 0;
    var i=(y*IW+x)*4, r=data[i],g=data[i+1],b=data[i+2], m=(r+g+b)/3;
    return (r>=95 && g>=0.72*r && g<=0.95*r && b>=0.55*r && b<=0.92*r && m<=170) ? 1 : 0;
  }
  var SHADOW_REACH=6, SPECK_MAX=12;
  var shCell=new Uint8Array(MW*MH);
  for(var sy0=0;sy0<MH;sy0++)for(var sx0=0;sx0<MW;sx0++){
    var sbx=sx0*MC, sby=sy0*MC;
    var sn=(floorish(sbx+1,sby+1)||shadowish(sbx+1,sby+1))+(floorish(sbx+3,sby+1)||shadowish(sbx+3,sby+1))+(floorish(sbx+1,sby+3)||shadowish(sbx+1,sby+3))+(floorish(sbx+3,sby+3)||shadowish(sbx+3,sby+3));
    shCell[sy0*MW+sx0]=(sn>=3 && !forbid[sy0*MW+sx0])?1:0;
  }
  for(var pass=0;pass<SHADOW_REACH;pass++){
    var add=[];
    for(var gy2=1;gy2<MH-1;gy2++)for(var gx2=1;gx2<MW-1;gx2++){
      var gi=gy2*MW+gx2;
      if(field[gi]||!shCell[gi]) continue;
      if(field[gi-1]||field[gi+1]||field[gi-MW]||field[gi+MW]) add.push(gi);
    }
    if(!add.length) break;
    for(var ai=0;ai<add.length;ai++){ walk[add[ai]]=1; field[add[ai]]=1; }
    MASKINFO.shadowCells+=add.length;
  }
  // specks: small blocked blobs ringed by floor (4-connected blob; every one of its 8-neighbours is floor or in it)
  var comp=new Int32Array(MW*MH), nComp=0, SPECKS=[];
  for(var ky=0;ky<MH;ky++)for(var kx=0;kx<MW;kx++){
    var ki=ky*MW+kx;
    if(field[ki]||comp[ki]) continue;
    nComp++; var blob=[ki]; comp[ki]=nComp;
    for(var bi=0;bi<blob.length;bi++){
      var bc=blob[bi], bxx=bc%MW, byy=(bc/MW)|0, nb4=[];
      if(bxx>0) nb4.push(bc-1); if(bxx<MW-1) nb4.push(bc+1); if(byy>0) nb4.push(bc-MW); if(byy<MH-1) nb4.push(bc+MW);
      for(var q4=0;q4<nb4.length;q4++){ var n4=nb4[q4]; if(!field[n4]&&!comp[n4]){ comp[n4]=nComp; blob.push(n4); } }
    }
    if(blob.length>SPECK_MAX) continue;
    var okRing=true;
    for(var bj=0;bj<blob.length&&okRing;bj++){
      var c0=blob[bj], cx0=c0%MW, cy0=(c0/MW)|0;
      if(forbid[c0]||cx0<1||cy0<1||cx0>=MW-1||cy0>=MH-1){ okRing=false; break; }
      for(var ey=-1;ey<=1&&okRing;ey++)for(var ex=-1;ex<=1;ex++){
        if(!(ex||ey)) continue;
        var n3=c0+ey*MW+ex;
        if(!field[n3]&&comp[n3]!==nComp){ okRing=false; break; }
      }
    }
    if(okRing){ for(var bj3=0;bj3<blob.length;bj3++){ walk[blob[bj3]]=1; field[blob[bj3]]=1; } SPECKS.push({cells:blob.length,x:(blob[0]%MW)*MC,y:((blob[0]/MW)|0)*MC}); }
  }
  MASKINFO.specks=SPECKS;
  // nav grid (16px): cell ok only if the actor box fits across a small
  // cross-pattern spanning most of the cell, not just its dead center. A
  // thin wall (e.g. a shelf's base trim, 1-2 mask rows thick) can sit
  // entirely inside one 16px cell and dodge a center-only sample — BFS then
  // approves a "straight through the shelf" hop that moveEntity physically
  // can't complete, so the chaser rams the trim, gets wall-slid back,
  // reads the same (wrongly-approved) hop as still the way forward, and
  // repeats forever. This is the meat-aisle stuck loop. Sampling ±6px off
  // center on both axes catches a thin obstruction hiding anywhere in the
  // cell without needing a full sub-grid scan.
  nav=new Uint8Array(GW*GH);
  var NK=6;
  for(var gy=0;gy<GH;gy++)for(var gx=0;gx<GW;gx++){
    var ncx=gx*GC+GC/2, ncy=gy*GC+GC/2;
    nav[gy*GW+gx]=(boxFree(ncx,ncy)&&boxFree(ncx-NK,ncy)&&boxFree(ncx+NK,ncy)&&boxFree(ncx,ncy-NK)&&boxFree(ncx,ncy+NK))?1:0;
  }
}
function fieldAt(x,y){
  var cx=x/MC|0, cy=y/MC|0;
  if(cx<0||cy<0||cx>=MW||cy>=MH) return 0;
  return field[cy*MW+cx];
}
/* Collision FOOTPRINT - the feet, not the body. 18px wide originally, then 14,
   then 10; now three samples across the feet plus one just in front.

   The mask (`field`) already covers the tile right up to every fixture base.
   `boxFree` asks where the player's CENTRE may sit, which is that mask inset by
   the footprint - so a fat box paints a dead gutter around every shelf, and you
   see tile you cannot stand on. The old +-9/-6/+3 box left 6px of dead tile on
   the sides of a shelf and 4-5px above and below it. This leaves 4px at the
   sides and 1-2px front and back, which is the mask's own 4px cell - you cannot
   get closer without rebuilding the masks at finer resolution.

   The centre sample matters: x-3 and x+3 straddle 6px, so without it a lone 4px
   wall cell sitting exactly at x would pass unnoticed.

   The sprite is much wider than this footprint and will overlap fixture art when
   you stand against one. That is correct for a flat-drawn top-down game - actors
   render above the board, so it reads as standing in front of the shelf. Feet
   collide; bodies overlap. Do not "fix" it by widening this back out. */
function boxFree(x,y){
  return fieldAt(x-3,y)&&fieldAt(x+3,y)&&fieldAt(x,y)&&fieldAt(x,y+1);
}
function snapToField(x,y){
  if(boxFree(x,y)) return {x:x,y:y};
  for(var r=4;r<=120;r+=4){
    for(var a=0;a<16;a++){
      var t=a/16*6.2832, nx=Math.round(x+Math.cos(t)*r), ny=Math.round(y+Math.sin(t)*r);
      if(boxFree(nx,ny)) return {x:nx,y:ny};
    }
  }
  return {x:x,y:y};
}

/* ---------- BFS path (nav grid) ---------- */
var bfsPrev=new Int32Array(GW*GH), bfsMark=new Int32Array(GW*GH), bfsGen=0, bfsQ=new Int32Array(GW*GH);
function findPath(x0,y0,x1,y1){
  var s=((y0/GC|0)*GW+(x0/GC|0)), t=((y1/GC|0)*GW+(x1/GC|0));
  if(!nav[s]||!nav[t]) { // snap endpoints to nearest nav cell
    s=nearNav(x0,y0); t=nearNav(x1,y1);
    if(s<0||t<0) return null;
  }
  bfsGen++;
  var head=0, tail=0;
  bfsQ[tail++]=s; bfsMark[s]=bfsGen; bfsPrev[s]=-1;
  while(head<tail){
    var c=bfsQ[head++];
    if(c===t) break;
    var cx=c%GW, cy=(c/GW)|0;
    var nb=[c-1,c+1,c-GW,c+GW];
    for(var i=0;i<4;i++){
      if(i===0&&cx===0) continue; if(i===1&&cx===GW-1) continue;
      var n=nb[i];
      if(n<0||n>=GW*GH||!nav[n]||bfsMark[n]===bfsGen) continue;
      bfsMark[n]=bfsGen; bfsPrev[n]=c; bfsQ[tail++]=n;
    }
  }
  if(bfsMark[t]!==bfsGen) return null;
  var path=[], c2=t;
  while(c2!==-1){ path.push(c2); c2=bfsPrev[c2]; }
  path.reverse();
  return path;
}
function nearNav(x,y){
  var gx=x/GC|0, gy=y/GC|0;
  for(var r=0;r<=6;r++)for(var dy=-r;dy<=r;dy++)for(var dx=-r;dx<=r;dx++){
    var nx=gx+dx, ny=gy+dy;
    if(nx<0||ny<0||nx>=GW||ny>=GH) continue;
    if(nav[ny*GW+nx]) return ny*GW+nx;
  }
  return -1;
}
// Sampled every ~3px — matching moveEntity's own step size (see below) —
// not the old ~8px. An 8px gap let this line-of-sight check see clean past
// a corner that moveEntity's finer stepping actually collides with: the
// bully would then drop its path (b.path=null, "I can see him, go direct"),
// slam into that same corner, get wall-slid back out, "see" the same false
// clear line again, and repeat forever — the exact meat-aisle-corner stuck
// loop this fixes. Costs more boxFree calls per frame; trivial at this grid
// size for a single chaser.
function los(x0,y0,x1,y1){
  var dx=x1-x0, dy=y1-y0, d=Math.sqrt(dx*dx+dy*dy), steps=Math.max(1,d/3|0);
  for(var i=1;i<=steps;i++){
    if(!boxFree(x0+dx*i/steps, y0+dy*i/steps)) return false;
  }
  return true;
}

/* ---------- movement ---------- */
// Corner-assist probes. With `only` (-1/+1) they look on that side alone: moveEntity passes the side the push is
// already heading, so the assist steps you around a lip the way you were going and never backs you off the wall.
function nudgeY(nx,y,only){
  for(var k=3;k<=15;k+=3){
    if(only!==1 && boxFree(nx,y-k)) return -1;
    if(only!==-1 && boxFree(nx,y+k)) return 1;
  }
  return 0;
}
function nudgeX(x,ny,only){
  for(var k=3;k<=15;k+=3){
    if(only!==1 && boxFree(x-k,ny)) return -1;
    if(only!==-1 && boxFree(x+k,ny)) return 1;
  }
  return 0;
}
function cornerSeek(e,sdx,sdy,mag){
  var ay=Math.abs(sdy), ax=Math.abs(sdx);
  if(Math.max(ax,ay) < mag*0.8) return false;          // a true diagonal: leave it to the slide
  var vert = ay>=ax, main = vert ? (sdy>0?1:-1) : (sdx>0?1:-1);
  var mx = vert ? e.x : e.x+main*mag, my = vert ? e.y+main*mag : e.y;
  if(boxFree(mx,my)) return false;                      // main direction isn't the blocked one
  var lean = vert ? sdx : sdy;
  // try the side the stick leans toward first; with no clear lean (a thumb wobbling either side of straight), keep
  // going the way this push already started, so you aren't steered left, right, left
  var pref = Math.abs(lean) > mag*SLIDE_MIN_SIN ? (lean<0?-1:1) : (e.seekSide || (lean<0?-1:1));
  var order = pref<0 ? [-1,1] : [1,-1];
  for(var k=3;k<=36;k+=3){
    for(var j=0;j<2;j++){
      var sgn=order[j], ox = vert ? e.x+sgn*k : e.x, oy = vert ? e.y : e.y+sgn*k;
      if(!boxFree(ox,oy)) continue;
      if(!boxFree(vert?ox:ox+main*mag, vert?oy+main*mag:oy)) continue;
      // the sideways run to it must be clear too
      var ok=true;
      for(var s=3;s<k&&ok;s+=3){ if(!boxFree(vert?e.x+sgn*s:e.x, vert?e.y:e.y+sgn*s)) ok=false; }
      if(!ok) continue;
      if(vert) e.x+=sgn*Math.min(mag,k); else e.y+=sgn*Math.min(mag,k);
      e.seekSide=sgn;
      return true;
    }
  }
  return false;
}
function moveEntity(e,dt){
  var dx=e.vx*dt, dy=e.vy*dt, x0=e.x, y0=e.y;
  if(e.faceHold>0) e.faceHold-=dt;
  var steps=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))/3));
  var sdx=dx/steps, sdy=dy/steps;
  var mag=Math.sqrt(sdx*sdx+sdy*sdy);
  for(var i=0;i<steps;i++){
    if(boxFree(e.x+sdx,e.y+sdy)){ e.x+=sdx; e.y+=sdy; e.seekSide=0; continue; }
    // Round the corner you clearly mean. Pushing mostly one way into a lip (the
    // EBT LIST sign juts ~20px past the left wall, so up-and-left in that lane
    // jammed you under it while the slide below bounced you back and forth):
    // look sideways up to 36px for the nearest spot where the main direction
    // opens, and walk toward it at full speed, whatever the stick's small
    // sideways lean says.
    var seek=cornerSeek(e,sdx,sdy,mag);
    if(seek){ continue; }
    // Wall slide. It used to pour the WHOLE step into whichever axis was free, so a push 85 degrees straight into a
    // shelf still shot you sideways at full speed, and a thumb wobbling a few degrees either side of straight shook
    // you left-right-left at full speed (measured: 29 direction flips in 1.5 s, net movement ~0). Now the slide
    // speed follows how much of the push runs along the wall: nothing within ~8 degrees of straight on
    // (SLIDE_MIN_SIN), rising to full speed at 30 degrees and beyond (SLIDE_FULL_SIN), as before.
    var tryY = Math.abs(sdy)>=Math.abs(sdx);
    var slid=false;
    for(var t2=0;t2<2 && !slid;t2++){
      var along = tryY ? Math.abs(sdy) : Math.abs(sdx), sk=mag? Math.min(1,Math.max(0,(along/mag-SLIDE_MIN_SIN)/(SLIDE_FULL_SIN-SLIDE_MIN_SIN))) : 0;
      if(sk>0){
        if(tryY && sdy){
          var fy=e.y+(sdy>0?mag:-mag)*sk;
          if(boxFree(e.x,fy)){ e.y=fy; slid=true; }
        } else if(!tryY && sdx){
          var fx=e.x+(sdx>0?mag:-mag)*sk;
          if(boxFree(fx,e.y)){ e.x=fx; slid=true; }
        }
      }
      tryY=!tryY;
    }
    if(slid) continue;
    // a (nearly) straight push into a wall with no opening near enough for cornerSeek: stand there. The nudges below
    // would otherwise bounce you back off the wall a few px and let you walk into it again, every step (a shudder).
    if(mag && Math.min(Math.abs(sdx),Math.abs(sdy))/mag < SLIDE_MIN_SIN) continue;
    // both axes blocked: corner-assist nudges around the lip, only ever to the side the push already leans (in a
    // pocket, nudging the other way stepped you back off the wall and the push walked you straight back in: measured
    // as a 2-3 px up-down shudder, ~40 reversals a second)
    if(sdx){
      var nx=e.x+sdx, ny1=nudgeY(nx,e.y,sdy>0?1:-1);
      if(ny1){
        var yy=e.y+ny1*(mag+1.2);
        if(boxFree(e.x,yy)){ e.y=yy; if(boxFree(nx,e.y)){ e.x=nx; } continue; }
      }
    }
    if(sdy){
      var ny=e.y+sdy, nx1=nudgeX(e.x,ny,sdx>0?1:-1);
      if(nx1){
        var xx=e.x+nx1*(mag+1.2);
        if(boxFree(xx,e.y)){ e.x=xx; if(boxFree(e.x,ny)){ e.y=ny; } }
      }
    }
  }
  // The walk cycle and facing follow where he actually went this step, not where the stick points: sliding along a
  // shelf you face along it, and pushing into a wall you stand facing it instead of running on the spot. (The old
  // cycle advanced by |vx|+|vy|, so diagonals ran the legs 41% fast and a blocked push walked in place.)
  var mx=e.x-x0, my=e.y-y0, md=Math.sqrt(mx*mx+my*my);
  e.moved=md;
  if(md>0.02) e.anim+=md/60;
  // facing: along the way he really went, unless that was only a creep along a wall he is pushing into, in which
  // case he faces the push (so it doesn't swap every time the creep stops and starts)
  // The way he went is averaged over ~0.1 s first: walking along a stepped wall goes right, down, right, down a few
  // px at a time, and facing each step would flicker between two rows.
  var want=Math.sqrt(dx*dx+dy*dy), fk=dt>0? 1-Math.exp(-dt/0.1) : 1;
  if(dt>0){ e.fvx=(e.fvx||0)+(mx/dt-(e.fvx||0))*fk; e.fvy=(e.fvy||0)+(my/dt-(e.fvy||0))*fk; }
  if(md>0.02 && md>0.35*want) faceToward(e,e.fvx,e.fvy);
  else if(want) faceToward(e,e.vx,e.vy);
}
// Facing with a little hysteresis: switch between side-on and up/down only when the new axis is clearly the bigger
// one, and flip left/right (or up/down) only on a real component that way. A diagonal used to swap the sprite
// between two rows every frame (~10 swaps a second, measured).
function faceToward(e,x,y,force){
  var ax=Math.abs(x), ay=Math.abs(y);
  if(ax<1e-6 && ay<1e-6) return;
  var side = e.face==="L"||e.face==="R", nf=e.face;
  if(side){ if(ay>ax*FACE_BIAS) nf=y>0?"D":"U"; else if(ax>0.3*ay) nf=x>0?"R":"L"; }
  else { if(ax>ay*FACE_BIAS) nf=x>0?"R":"L"; else if(ay>0.3*ax) nf=y>0?"D":"U"; }
  if(nf===e.face) return;
  // a turn that just happened isn't undone straight away: creeping along a stepped wall or round a lip used to flip
  // him between two rows several times a second (measured: up to 7 flips in 3 s on a wall push)
  if(!force && e.faceHold>0) return;
  e.face=nf; e.faceHold=FACE_HOLD;
}
/* ---------- bully AI ---------- */
// Where to head next on his path (sets b.aimX/b.aimY; false once the path is used up). The path is a chain of 16 px
// grid cells joined only up/down/left/right, so walking it cell by cell made every diagonal a staircase: up, right,
// up, right, with his sprite flipping between facing up and facing right every 16 px. Now he looks ahead along the
// path and heads straight for the farthest of the next few waypoints he can walk to in a line (string-pulling),
// so he cuts across the floor on the same route.
function pathAim(b){
  var p=b.path, n=p.length;
  if(b.pi>=n) return false;
  var c=p[b.pi], cx=(c%GW)*GC+GC/2, cy=((c/GW)|0)*GC+GC/2;
  if(Math.abs(cx-b.x)<12&&Math.abs(cy-b.y)<12){ b.pi++; if(b.pi>=n) return false; }
  for(var j=Math.min(n-1,b.pi+6); j>b.pi; j--){
    var cj=p[j], jx=(cj%GW)*GC+GC/2, jy=((cj/GW)|0)*GC+GC/2;
    if(los(b.x,b.y,jx,jy)){ b.pi=j; break; }
  }
  c=p[b.pi]; b.aimX=(c%GW)*GC+GC/2; b.aimY=((c/GW)|0)*GC+GC/2;
  return true;
}
function updateBully(dt){
  var b=bully;
  b.repath-=dt;
  if(b.noLos>0) b.noLos-=dt;
  var speed;
  if(S.active){
    var huntSpeed=Math.min(B_CAP, B_BASE + B_PER_ITEM*S.nGot);
    if(S.aggroT>0){
      speed = B_IDLE + (huntSpeed-B_IDLE)*(1-S.aggroT/AGGRO_RAMP);
      S.aggroT-=dt;
    } else speed = huntSpeed;
  } else speed = B_IDLE;
  var tx,ty, pd0=Math.hypot(player.x-b.x,player.y-b.y), arrive=false, look=false;
  if(b.burst>0){ b.burst-=dt; speed*=B_BURST; }
  if(b.stagger>0){ b.stagger-=dt; speed*=0.5; }                 // catching his breath after a lunge
  if(b.lungeCD>0) b.lungeCD-=dt;
  // ---- the lunge: wind up (he stops and tenses, a red ring flares under him), then a short dash at where you were
  if(b.lunge){
    var L=b.lunge; L.t-=dt;
    if(L.phase==="wind"){
      // he plants his feet (a quick stop, not a freeze-frame) and squares up to you
      var wk=1-Math.exp(-dt/0.04); b.vx-=b.vx*wk; b.vy-=b.vy*wk; moveEntity(b,dt);
      faceToward(b,player.x-b.x,player.y-b.y,true);
      if(L.t<=0){
        var lx=player.x+player.vx*0.12-b.x, ly=player.y+player.vy*0.12-b.y, lm=Math.hypot(lx,ly)||1;
        L.phase="dash"; L.t=LUNGE_T; L.dx=lx/lm; L.dy=ly/lm; L.closest=pd0;
        sfx.lunge(); shakeView(5);
      }
    } else {
      // the dash: explosive, but it gets up to speed over a few hundredths of a second instead of in zero time
      var dk=1-Math.exp(-dt/0.03); b.vx+=(L.dx*LUNGE_V-b.vx)*dk; b.vy+=(L.dy*LUNGE_V-b.vy)*dk; moveEntity(b,dt);
      L.closest=Math.min(L.closest, Math.hypot(player.x-b.x,player.y-b.y));
      if(L.t<=0){
        // the dash ends where it ends: he pulls up (rather than coasting on at dash speed while his velocity eases
        // down, which stretched the lunge ~25 px past its old reach)
        b.lunge=null; b.lungeCD=LUNGE_CD; b.stagger=0.45; b.vx*=0.3; b.vy*=0.3;
        if(L.closest<70 && S.mode==="play"){ bubble(player.x,player.y-96,"CLOSE CALL!",1.1); haptic(HAP.near); shakeView(3); }
      }
    }
    if(Math.hypot(player.x-b.x,player.y-b.y)<CATCH_R) caught();
    return;
  }
  if(!S.active){
    // before he's after you: he patrols the store, aisle to aisle, at an amble (not shuffling about one spot)
    if(!b.wander || b.repath<=0 || (b.path && b.pi>=b.path.length)){
      b.repath=6+Math.random()*3;
      var wp=null;
      for(var tries=0;tries<30&&!wp;tries++){ var wx=40+Math.random()*(IW-80), wy=120+Math.random()*1320; if(boxFree(wx,wy)&&Math.hypot(wx-b.x,wy-b.y)>280) wp={x:wx,y:wy}; }
      b.wander=wp||snapToField(b.x,b.y); b.path=findPath(b.x,b.y,b.wander.x,b.wander.y); b.pi=1;
    }
    if(b.path&&pathAim(b)){ tx=b.aimX; ty=b.aimY; } else { tx=b.x; ty=b.y; }
    speed=B_IDLE*1.15; arrive=true;
  } else {
    var see=!(b.noLos>0) && los(b.x,b.y,player.x,player.y);
    if(see){
      // he spots you again after losing you: a "!" and a burst of speed
      if((b.lostT||0)>1.5){ bubble(b.x,b.y-92,"!",0.7); b.burst=B_SPOT_BURST; sfx.spot(); haptic(HAP.alert,400); }
      b.lostT=0; b.lastX=player.x; b.lastY=player.y; b.lastVX=player.vx; b.lastVY=player.vy; b.asked=false;
      // he cuts you off: aim where you'll be half a second from now along your line (if he can see that spot),
      // not where you are; close in, it's straight at you
      var ax=player.x+player.vx*B_PREDICT, ay=player.y+player.vy*B_PREDICT;
      if(pd0<110 || !boxFree(ax,ay) || !los(b.x,b.y,ax,ay)){ tx=player.x; ty=player.y; } else { tx=ax; ty=ay; }
      b.path=null;
      // close and in the open: wind up a lunge (he brakes into it: see the wind phase above)
      if(S.aggroT<=0 && !(b.lungeCD>0) && pd0<LUNGE_R && pd0>CATCH_R+8 && !(b.stagger>0)){
        b.lunge={phase:"wind",t:LUNGE_WIND}; sfx.windup();
        return;
      }
    } else {
      b.lostT=(b.lostT||0)+dt;
      // lost you: first he goes to where he last saw you (a step further along the way you were going) and looks
      // around; after B_SEARCH he follows his nose straight to you, so hiding buys you a moment, not the round
      var hunch = b.lostT>B_SEARCH || b.lastX===undefined, gx2=player.x, gy2=player.y;
      if(!hunch){ gx2=b.lastX+(b.lastVX||0)*0.35; gy2=b.lastY+(b.lastVY||0)*0.35; if(!boxFree(gx2,gy2)){ gx2=b.lastX; gy2=b.lastY; } }
      if(!hunch && !b.asked && b.lostT>0.5){ b.asked=true; bubble(b.x,b.y-92,"?",0.8); }
      if(b.repath<=0||!b.path||b.pi>=b.path.length||b.goal!==hunch){
        b.repath=0.4; b.goal=hunch;
        b.path=findPath(b.x,b.y,gx2,gy2); b.pi=1;
      }
      if(b.path&&pathAim(b)){ tx=b.aimX; ty=b.aimY; arrive=!hunch && b.pi>=b.path.length-1; }
      else if(!hunch){ look=true; tx=b.x; ty=b.y; }   // at the spot: looking around
      else { tx=player.x; ty=player.y; }
    }
  }
  // Steering: he heads for (tx,ty) at `speed`, but his actual velocity eases toward that over B_TURN_T instead of
  // snapping to it, so turns are arcs and speed changes (spotting you, the burst, catching his breath) ramp. Walking
  // to a spot (a patrol point, where he last saw you) he slows into it rather than stopping dead.
  var ddx=tx-b.x, ddy=ty-b.y, d=Math.sqrt(ddx*ddx+ddy*ddy), dvx=0, dvy=0;
  if(d>=1){ var sp=arrive? Math.min(speed,d*5) : speed; dvx=ddx/d*sp; dvy=ddy/d*sp; }
  var tk=1-Math.exp(-dt/B_TURN_T);
  b.vx+=(dvx-b.vx)*tk; b.vy+=(dvy-b.vy)*tk;
  if(!dvx && !dvy && b.vx*b.vx+b.vy*b.vy<4){ b.vx=0; b.vy=0; }
  moveEntity(b,dt);
  b.wantMove = d>=1;
  if(look) b.face=(Math.floor(S.t*2)%2)?"L":"R";
  // Stuck watchdog: wedged on a corner → skip waypoint + force repath.
  // This checks NET displacement over a rolling ~0.4s window, not the
  // per-frame delta the old version used — a per-frame check can be fooled
  // by a bully that's oscillating a few px back and forth against a wall
  // every single frame (always "moving" that frame) while making zero net
  // progress for many seconds straight, which is exactly the wedge this is
  // meant to catch. Escape probes now include diagonals since a purely
  // cardinal nudge can fail to find the one open corner of a tight pocket.
  // Only while he is trying to go somewhere: standing at the last-seen spot looking around used to count as "stuck",
  // so every 0.4 s he was popped 10 px sideways and blinded for a second (a visible twitch, and he lost his search).
  if(S.active && b.wantMove){
    if(b.stuckT===undefined || b.stuckT<=0){ b.stuckRefX=b.x; b.stuckRefY=b.y; b.stuckT=0.4; }
    else{
      b.stuckT-=dt;
      if(b.stuckT<=0){
        if(Math.hypot(b.x-b.stuckRefX,b.y-b.stuckRefY) < 10){
          b.noLos=1.0;
          var side=[[0,-10],[0,10],[-10,0],[10,0],[-10,-10],[10,10],[-10,10],[10,-10]];
          for(var si=0;si<side.length;si++){
            var nx2=b.x+side[si][0], ny2=b.y+side[si][1];
            if(boxFree(nx2,ny2)){ b.x=nx2; b.y=ny2; break; }
          }
          b.repath=0; b.path=null;
        }
        b.stuckRefX=b.x; b.stuckRefY=b.y; b.stuckT=0.4;
      }
    }
  } else b.stuckT=0;
  // taunt bubbles when hunting nearby
  if(S.active){
    b.taunt-=dt;
    var pd=Math.hypot(player.x-b.x,player.y-b.y);
    if(b.taunt<=0&&pd<300){
      bubble(b.x,b.y-92,BULLY_LINES[S.line++%BULLY_LINES.length],1.1);
      b.taunt=3.5;
    }
    if(pd<CATCH_R){ caught(); }
  }
}

/* ---------- flow ---------- */
function addScore(n){ S.score+=n; if(MOTION) GS.to(SHOWN,{v:S.score,duration:0.6,ease:"power2.out",overwrite:true}); }
function bubble(x,y,text,ttl){
  var b={x:x,y:y,text:text,ttl:ttl||1.2,max:ttl||1.2,sc:1,rise:-1};
  bubbles.push(b);
  // pops out from small with a bounce, and drifts up fast then settles (drawn with the same 14px rise as before)
  if(MOTION){ b.sc=0.35; b.rise=0; GS.to(b,{sc:1,duration:0.38,ease:"back.out(2.6)"}); GS.to(b,{rise:1,duration:b.max,ease:"power2.out"}); }
}
function currentItem(){
  return (S.order && S.activeIdx<S.order.length) ? ITEMS[S.order[S.activeIdx]] : null;
}
// Each reveal shows up right at that item's own real shelf (it.sx/sy) — in
// front of the actual product art in that product's own aisle, never in the
// shared center walkway. Order is still reshuffled every run (see
// startRun), so the route can't be memorized even though each item always
// lives at the same spot on its shelf.
function pickSpawnPos(it){
  if(!it) return null;
  return {x:it.sx, y:it.sy};
}
function collect(it){
  var pickedX=S.curPos.x, pickedY=S.curPos.y;
  // a combo: this one within COMBO_WINDOW s of the last one doubles it, the next triples it, and so on at x3
  var combo=(S.lastPick!==null && S.runT-S.lastPick<=COMBO_WINDOW) ? Math.min(COMBO_MAX,(S.combo||1)+1) : 1;
  S.combo=combo; S.lastPick=S.runT;
  var pts=it.pts*combo; S.itemPts+=pts; if(combo>1) S.comboMax=Math.max(S.comboMax||1,combo);
  S.got[it.id]=1; S.nGot++; addScore(pts);
  S.activeIdx++;
  S.curPos=pickSpawnPos(currentItem());
  bubble(pickedX,pickedY-40,"+"+pts+" "+it.id+(combo>1? "  x"+combo+" COMBO!" : ""),combo>1? 1.5 : 1.2);
  sfx.pick(); haptic(HAP.pick);
  // (after the race he's outside until his time comes, so a pickup doesn't summon him; without the race, your first
  // pickup is what sets him off, as before)
  if(!S.active && !S.bullyOutside){ S.active=true; S.aggroT=AGGRO_RAMP; bubble(bully.x,bully.y-92,"HEY! MY SNACKS!",1.4); sfx.alert(); haptic(HAP.alert); }
  if(S.nGot===ITEMS.length){ bubble(player.x,player.y-96,"CHECKOUT!",1.6); sfx.register(); haptic(HAP.listDone); }
}
function caught(){
  if(S.mode!=="play") return;
  S.mode="end"; sfx.death(); haptic(HAP.caught);
  bubble(bully.x,bully.y-92,"GOTCHA!",1.6);
  setTimeout(function(){ endScreen(false); },900);
}
function useContinue(){
  S.continues--; S.lastPick=null; S.combo=1;   // getting caught ends a combo
  player.x=SPAWN_P.x; player.y=SPAWN_P.y; player.vx=0; player.vy=0;
  var bs=pickBullySpawn(); bully.x=bs.x; bully.y=bs.y; bully.home=bs; bully.vx=0; bully.vy=0;
  bully.path=null; bully.pi=0; bully.stuckT=0; bully.noLos=0; bully.taunt=2.5; bully.repath=0;
  bully.lunge=null; bully.lungeCD=2; bully.burst=0; bully.stagger=0; bully.lostT=0; bully.lastX=undefined;
  if(S.active) S.aggroT=Math.max(S.aggroT||0, CONTINUE_GRACE);
  hide("ovEnd"); S.mode="play"; last=0;
}
function goMenu(){
  endingKill();
  hide("ovEnd"); hide("ovPause"); hide("ovHow"); hide("ovDriveHow");
  S.mode="title"; storeView(true); show("ovTitle");
}
function togglePause(){
  if(S.mode==="play"){ S.mode="paused"; show("ovPause",0,el("btnPause")); }
  else if(S.mode==="paused"){ hide("ovPause"); S.mode="play"; last=0; }
}
function winCheck(){
  if(S.nGot<ITEMS.length){
    for(var h=0;h<PADS.length;h++){
      var ph=PADS[h];
      if(player.x>ph[0]-6&&player.x<ph[2]+6&&player.y>ph[1]-6&&player.y<ph[3]+6){
        if(S.t-(S.padHint||-9)>2){ S.padHint=S.t; bubble(player.x,player.y-96,"FINISH THE LIST!",1.4); }
      }
    }
    return;
  }
  for(var i=0;i<PADS.length;i++){
    var p=PADS[i];
    if(player.x>p[0]-6&&player.x<p[2]+6&&player.y>p[1]-6&&player.y<p[3]+6){
      S.mode="end";
      S.runSecs=Math.floor(S.runT); S.won=true;
      var timeBonus=Math.max(0,SPEED_MAX-S.runSecs*SPEED_PER_S);
      S.beatOut=!!S.bullyOutside;               // paid before he even walked in (only after a race: he's outside till then)
      S.noCatch=S.continues>=1;                 // he never grabbed you (your one continue is still there)
      addScore(CHECKOUT_PTS+timeBonus+(S.beatOut?BEAT_OUT:0)+(S.noCatch?NO_CATCH:0));
      S.timeBonus=timeBonus;
      if(S.beatOut) announce("OUT BEFORE HE GOT IN!  +"+commas(BEAT_OUT));
      sfx.fanfare(); haptic(HAP.win);
      endScreen(true);                          // the ending (winSeq) plays from the moment you pay
    }
  }
}
function endScreen(won){
  var canCont = !won && S.continues>0;
  el("endTitle").textContent = won? "WELCOME TO THE HALL OF FAME!" : (canCont? "CAUGHT!" : "THE BULLY GOT YOU!");
  el("endTitle").style.color = won? PAL.gold : PAL.coral;
  var nb=function(t){ return t.replace(/ /g,"\u00a0"); };   // a part never breaks inside itself on a narrow phone
  if(won){
    var sub=el("endSub"); sub.textContent="";
    var line=function(t,big){ if(sub.firstChild) sub.appendChild(document.createElement("br")); var b=document.createElement(big?"b":"span"); b.textContent=t; if(big) b.className="bonusBig"; sub.appendChild(b); };
    line([nb("ITEMS "+commas(S.itemPts)+((S.comboMax||1)>1? " (COMBO x"+S.comboMax+")" : "")), nb("CHECKOUT "+CHECKOUT_PTS), nb("SPEED BONUS +"+commas(S.timeBonus||0))].join(" · "));
    if(S.beatOut) line("BEAT HIM OUT +"+commas(BEAT_OUT),true);
    if(S.noCatch) line("NEVER CAUGHT +"+commas(NO_CATCH),true);
  } else el("endSub").textContent = canCont? "1 CONTINUE LEFT. ITEMS KEPT" : "ITEMS: "+S.nGot+" / "+ITEMS.length;
  el("finalScore").textContent=String(S.score).padStart(6,"0");
  el("ovEnd").classList.toggle("won",!!won);
  el("btnCredits").style.display=won?"":"none";
  if(won){                                   // set up now (the Hall of Fame shows it later); the victory screen plays first
    el("lbList").innerHTML=""; el("lbNote").textContent="";
    el("btnContinue").style.display="none"; el("submitRow").style.display=""; el("btnAgain").style.display="";
    winSeq(); return;
  }
  if(MOTION){
    var fs={v:0}; el("finalScore").textContent="000000";
    GS.to(fs,{v:S.score,duration:0.9,delay:0.25,ease:"power2.out",onUpdate:function(){ el("finalScore").textContent=String(Math.round(fs.v)).padStart(6,"0"); }});
  }
  el("lbList").innerHTML=""; el("lbNote").textContent="";
  el("btnContinue").style.display = canCont? "" : "none";
  el("submitRow").style.display = canCont? "none" : "";
  el("btnAgain").style.display = canCont? "none" : "";
  show("ovEnd");
  if(MOTION) GS.fromTo(el("endTitle"),{scale:1.7},{scale:1,duration:0.55,ease:"back.out(2.4)",overwrite:"auto"});
}
/* ---------- the opening: the title card assembles ----------
   On the first load the title is not just there: black, then the dimmed store fades up, the card frame slams in,
   EBT PRESENTS, CORNER STORE drops in letter by letter, DASH lands, and TAP TO START pops in and glows (about 2.3 s);
   then the card floats a little. Motion only: the same card, words, colours and layout as the finished title.
   A tap while it assembles skips to the finished card and does NOT start the game (TITLE.skipped swallows that
   tap's click). Reduced motion / no GSAP: the title simply appears, as before. */
var TITLE={done:true,tl:null,skipped:false,idle:[]};
function titleFontReady(cb){
  var done=false, go=function(){ if(!done){ done=true; cb(); } };
  setTimeout(go,1500);
  try{ if(document.fonts&&document.fonts.load) document.fonts.load("40px 'Sedgwick Ave Display'").then(go,go); else go(); }catch(e){ go(); }
}
function titleAssemble(){
  var o=el("ovTitle"), card=o.querySelector(".card"), eye=o.querySelector(".eyebrow"), ttl=o.querySelector(".title"),
      main=el("ttMain"), dash=ttl.querySelector("small"), btn=el("btnTitle"), cr=o.querySelector(".credits"), ld=el("loading");
  var word=main.textContent; main.textContent="";
  var letters=word.split("").map(function(ch){
    var sp=document.createElement("span"); sp.textContent=ch; sp.style.display="inline-block"; sp.style.whiteSpace="pre"; main.appendChild(sp); return sp; });
  TITLE.done=false; TITLE.skipped=false;
  // the dimmed store is on at once under the black loader (so it never shows undimmed); the pieces wait
  o._leaving=false; o.classList.remove("ready"); o.classList.add("on"); GS.killTweensOf(o); GS.set(o,{opacity:1,pointerEvents:"auto"});
  if(driveAvailable() && !noPrep()) TitleScene.signWait();   // the sign says CORNER STORE until the drive and the store are loaded behind the title (titleReady)
  TitleScene.start({intro:true,assemble:true,sprites:{player:playerImg,bully:bullyImg}});   // the painted street behind the card (titlescene.js); assemble: the store sign starts flashing when this assembly ends (finish -> signGo)
  ld.style.color="transparent";   // the black plate still fades off over the street, but its LOADING… word is gone at once (it showed faintly over the sky)
  GS.set([card],{opacity:0,scale:0.15,rotation:-5}); GS.set([eye,dash,btn,cr],{opacity:0}); GS.set(letters,{opacity:0});
  var tl=GS.timeline({onComplete:finish});
  tl.to(ld,{opacity:0,duration:0.55,ease:"power1.inOut",onComplete:function(){ ld.style.display="none"; }},0)   // the plate comes up out of black
    .to(card,{opacity:1,scale:1,rotation:0,duration:0.5,ease:"back.out(1.9)"},0.35)                             // the frame slams in
    .fromTo(eye,{y:-10,letterSpacing:".03em"},{opacity:0.9,y:0,letterSpacing:".03em",duration:0.4,ease:"power2.out"},0.85)   // EBT PRESENTS
    .fromTo(letters,{y:-46,opacity:0},{y:0,opacity:1,duration:0.45,ease:"bounce.out",stagger:0.035},1.15)        // CORNER STORE drops in
    .fromTo(dash,{scale:2.6,opacity:0,y:-6},{scale:1,opacity:1,y:0,duration:0.32,ease:"back.out(2.2)"},1.7)      // DASH
    .fromTo(btn,{scale:0.3,opacity:0},{scale:1,opacity:1,duration:0.4,ease:"back.out(2.4)"},2.0)                 // TAP TO START
    .fromTo(cr,{opacity:0},{opacity:0.5,duration:0.4},2.1);
  TITLE.tl=tl;
  function finish(){
    if(TITLE.done) return; TITLE.done=true;
    GS.killTweensOf([card,eye,dash,btn,cr,ld].concat(letters));
    main.textContent=word; GS.set([card,eye,dash,btn,cr],{clearProps:"all"}); ld.style.display="none";
    o.classList.add("ready"); TitleScene.signGo();
    if(!TITLE.skipped) storyPlay();   // the loading cutscene (story below): both games build behind it
    // idle: the card floats and sways a little, the button glows (with the painted street the button is the invisible hit area over the store sign: no glow box; the sign's own light pulses in titlescene.js)
    TITLE.idle=[GS.to(card,{y:-4,rotation:0.35,duration:2.2,ease:"sine.inOut",yoyo:true,repeat:-1})];
    if(!o.classList.contains("art")) TITLE.idle.push(GS.fromTo(btn,{boxShadow:"0 4px 0 #1E2340, 0 0 0 rgba(245,197,24,0)"},{boxShadow:"0 4px 0 #1E2340, 0 0 20px rgba(245,197,24,.85)",duration:0.8,ease:"sine.inOut",yoyo:true,repeat:-1}));
  }
  TITLE.finish=function(){ if(TITLE.tl) TITLE.tl.progress(1); finish(); TitleScene.settle(); };
  o.addEventListener("pointerdown",function skip(){ if(TITLE.done){ o.removeEventListener("pointerdown",skip); return; }
    TITLE.skipped=true; setTimeout(function(){ TITLE.skipped=false; },700); TITLE.finish(); },true);
}
/* ---------- the loading cutscene ----------
   Dec 27 2026, owner: "while the game loads we can be playing a cutscene": he jumps out of a girl's apartment window, the bully's waiting,
   thinks he's got money for the corner store, but all he's got is the EBT card. Six comic panels (public/story/, rendered in Blender from
   the game's own characters by tools-story/build_panels.py + finish.py) over the title, played once after the title card assembles, which is
   when the drive starts building behind it (schedulePrepare waits for TITLE.done). A tap anywhere, or SKIP, goes to the title; at the end the
   title is underneath and its sign turns to TAP TO START when both games are ready (titleReady), as before. Only timers and CSS run here,
   so the build behind it isn't starved. Panels that don't load in time: the story is skipped. ?nostory turns it off. */
var STORY={on:false,i:-1,t:null,ms:[3400,2600,3200,3300,2900,3800]};
function storyBase(){ return DRIVE_URL.replace(/drive\/drive\.js$/,"story/"); }
function storyPlay(){
  var o=el("ovStory"); if(!o || STORY.on || /[?&]nostory\b/.test(location.search) || S.mode!=="title") return;
  var panels=o.querySelectorAll(".st-panel"), imgs=o.querySelectorAll(".st-panel img"), base=storyBase(), left=imgs.length, bad=false, started=false;
  var go=function(){ if(started) return; started=true; if(bad || S.mode!=="title" || !el("ovTitle").classList.contains("on")) return;
    STORY.on=true; o.classList.add("out"); o.hidden=false;                                     // fades in over the title (0.6 s), never a hard cut
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ if(STORY.on) o.classList.remove("out"); }); });
    setTimeout(function(){ if(STORY.on) TitleScene.cover(true); },650); next(); };
  Array.prototype.forEach.call(imgs,function(im,k){
    im.onload=function(){ if(--left===0) go(); };
    im.onerror=function(){ bad=true; go(); };
    im.src=base+im.getAttribute("data-src"); });
  setTimeout(function(){ if(left>0){ bad=true; go(); } },2500);   // slow network: straight to the title, as before
  function next(){
    if(!STORY.on) return;
    var k=++STORY.i; if(k>=panels.length){ storyEnd(); return; }
    panels[k].classList.add("on"); if(k>0) setTimeout(function(){ panels[k-1].classList.remove("on"); },520);
    STORY.t=setTimeout(next,STORY.ms[k]);
  }
  if(!o._wired){ o._wired=true;
    o.addEventListener("pointerdown",function(e){ if(STORY.on){ e.preventDefault(); storyEnd(); } });   // (.out has pointer-events:none: during the first 0.6 s fade-in a tap goes to the title underneath, which is ready)
    o.querySelector(".st-skip").addEventListener("click",function(){ storyEnd(); });
    document.addEventListener("keydown",function(e){ if(STORY.on && (e.key==="Escape"||e.key==="Enter"||e.key===" ")){ e.preventDefault(); storyEnd(); } }); }
}
function storyEnd(quiet){
  var o=el("ovStory"); if(!STORY.on) return; STORY.on=false; clearTimeout(STORY.t);
  if(!quiet){ TITLE.skipped=true; setTimeout(function(){ TITLE.skipped=false; },700); }   // the tap that skipped the story must not also start the game
  TitleScene.cover(false); o.classList.add("out"); setTimeout(function(){ o.hidden=true; Array.prototype.forEach.call(o.querySelectorAll(".st-panel"),function(p){ p.classList.remove("on"); });
    Array.prototype.forEach.call(o.querySelectorAll("img"),function(im){ im.removeAttribute("src"); }); },650);   // the panels' memory goes back
}
function titleIdleOff(){ TITLE.idle.forEach(function(t){ t.kill(); }); TITLE.idle=[]; var o=el("ovTitle"); GS&&GS.set([o.querySelector(".card"),el("btnTitle")],{clearProps:"transform,boxShadow"}); }
/* ---------- the ending (you win the store run): victory -> Hall of Fame -> credits ----------
   1. winSeq: the screen freezes and the dark victory screen fades in softly (no flash: nothing in the game flashes), the fanfare plays, YOU WIN! slams in, you pop up
      standing behind a shopping cart, hands on the handle (hopping), then the score fills in part by part like an EXP bar.
   2. hofIn: the Hall of Fame card (you pushing the cart, in a frame with a shine); the initials entry, SAVE SCORE and the
      leaderboard live on this screen (ovEnd, as before).
   3. creditsIn: the credits roll while you push the cart across the bottom; it ends on RUN IT BACK / MAIN MENU.
   A tap on the victory screen skips to its next beat; a tap on the credits skips to their end. With reduced motion (or no
   GSAP) there are no rolls or counting: the victory screen is one still page and the credits are a static list.
   The cart art (cartp.b64 / carts.b64) comes from standalone/tools/bake_cart_ride.py: 3 portrait frames (3/4 front view: lean,
   hop, settle: the bounce) and 8 side-view frames (a calm walk, hands on the handle; the wheels turn 3/8 of a turn per frame
   so the 4-spoke cross closes the loop). He stands BEHIND the cart and pushes it. */
var CART_PN=3, CART_SN=8, cartPImg=new Image(), cartSImg=new Image(), cartPOk=false, cartSOk=false;
cartPImg.onload=function(){ cartPOk=true; }; cartPImg.src=CARTP_SRC;
cartSImg.onload=function(){ cartSOk=true; }; cartSImg.src=CARTS_SRC;
var END={stage:"",tl:null,bounce:null,ride:null,rows:[],tot:null,sparkTl:null,tOut:[]};
function drawCartP(cv,f){
  if(!cartPOk||!cv) return;
  var fw=Math.round(cartPImg.width/CART_PN), fh=cartPImg.height;
  if(cv.width!==fw||cv.height!==fh){ cv.width=fw; cv.height=fh; }
  var g=cv.getContext("2d"); g.clearRect(0,0,fw,fh); g.drawImage(cartPImg,f*fw,0,fw,fh,0,0,fw,fh);
}
// the portrait's bounce: arms V -> arms up -> V -> arms wide, on every portrait canvas that is showing
function startBounce(ms){
  stopBounce(); var i=0, seq=[0,1,0,2];
  var tick=function(){ drawCartP(el("winCart"),seq[i%4]); drawCartP(el("hofCart"),seq[i%4]); i++; };
  tick(); END.bounce=setInterval(tick,ms||140);
}
function stopBounce(){ if(END.bounce){ clearInterval(END.bounce); END.bounce=null; } }
function endRows(){
  var rows=[], base=0; ITEMS.forEach(function(it){ base+=it.pts; });
  rows.push({k:"ITEMS"+((S.comboMax||1)>1?" (COMBO x"+S.comboMax+")":""), v:S.itemPts||0, cap:Math.max(base,S.itemPts||1)});
  if(S.driveBonus) rows.push({k:"DRIVE BONUS", v:S.driveBonus, cap:S.driveBonus});
  rows.push({k:"CHECKOUT", v:CHECKOUT_PTS, cap:CHECKOUT_PTS});
  rows.push({k:"SPEED BONUS", v:S.timeBonus||0, cap:SPEED_MAX});
  if(S.beatOut) rows.push({k:"BEAT HIM OUT", v:BEAT_OUT, cap:BEAT_OUT, big:true});
  if(S.noCatch) rows.push({k:"NEVER CAUGHT", v:NO_CATCH, cap:NO_CATCH, big:true});
  var sum=0; rows.forEach(function(r){ sum+=r.v; });
  if(sum!==S.score) rows.push({k:"OTHER", v:S.score-sum, cap:Math.max(1,Math.abs(S.score-sum))});   // never: the parts add up; this keeps the total honest if one is ever added
  return rows;
}
function buildExp(){
  var box=el("expBox"); box.textContent=""; END.rows=endRows();
  END.rows.forEach(function(r){
    var d=document.createElement("div"); d.className="expRow"+(r.big?" big":"");
    var a=document.createElement("span"), b=document.createElement("span"), bar=document.createElement("div"), fill=document.createElement("i");
    a.textContent=r.k; b.className="exv"; b.textContent="+0"; bar.className="exb"; bar.appendChild(fill);
    d.appendChild(a); d.appendChild(b); d.appendChild(bar); box.appendChild(d);
    r.el=d; r.vEl=b; r.fill=fill; r.frac=Math.max(0,Math.min(1,r.v/(r.cap||1)));
  });
  var t=document.createElement("div"); t.className="expRow tot";
  var ta=document.createElement("span"), tb=document.createElement("span"); ta.textContent="TOTAL"; tb.className="exv"; tb.textContent="000000";
  t.appendChild(ta); t.appendChild(tb); box.appendChild(t); END.tot=tb; END.totRow=t;
}
function setTot(v){ END.tot.textContent=String(Math.round(v)).padStart(6,"0"); }
// every part and the total at their final values (a skip, or reduced motion)
function fillExp(){
  var run=0; END.rows.forEach(function(r){ r.el.style.opacity="1"; r.el.style.transform=""; r.vEl.textContent="+"+commas(r.v); r.fill.style.width=(r.frac*100)+"%"; run+=r.v; });
  END.totRow.style.opacity="1"; setTot(S.score);
}
/* ---------- the ending cutscene ----------
   Dec 27 2026, owner: instead of only him hopping behind the cart, the win "should zoom out into him ... checking out with his stuff and running out
   the store"; a cashier checks him out, the ceiling leaks into a mop bucket and the bully slips on the wet floor, and he gets away. Five panels
   (public/story/e1..e5.webp, tools-story/build_ending.py + finish.py e) over the frozen store, then YOU WIN and the score as before. A tap or SKIP
   goes straight on; panels that don't load in 2.5 s are skipped; reduced motion (no GSAP motion) skips it; ?nostory turns it off too. */
var OUTRO={on:false,t:null,ms:[3000,3400,2800,2600,3200],done:null};
function outroPlay(done){
  var o=el("ovOutro");
  if(!o || !MOTION || /[?&]nostory\b/.test(location.search)){ done(); return; }
  var panels=o.querySelectorAll(".st-panel"), imgs=o.querySelectorAll("img"), base=storyBase(), left=imgs.length, started=false, i=-1;
  OUTRO.done=done;
  var go=function(ok){ if(started) return; started=true; if(!ok){ outroEnd(); return; }
    OUTRO.on=true; o.classList.add("out"); o.hidden=false;
    requestAnimationFrame(function(){ requestAnimationFrame(function(){ if(OUTRO.on) o.classList.remove("out"); }); }); next(); };
  Array.prototype.forEach.call(imgs,function(im){ im.onload=function(){ if(--left===0) go(true); }; im.onerror=function(){ go(false); }; im.src=base+im.getAttribute("data-src"); });
  setTimeout(function(){ if(left>0) go(false); },2500);
  function next(){ if(!OUTRO.on) return; var k=++i; if(k>=panels.length){ outroEnd(); return; }
    panels[k].classList.add("on"); if(k>0) setTimeout(function(){ panels[k-1].classList.remove("on"); },520); OUTRO.t=setTimeout(next,OUTRO.ms[k]); }
  if(!o._wired){ o._wired=true;
    o.addEventListener("pointerdown",function(e){ if(OUTRO.on){ e.preventDefault(); e.stopPropagation(); outroEnd(); } });
    o.querySelector(".st-skip").addEventListener("click",function(e){ e.stopPropagation(); outroEnd(); });
    document.addEventListener("keydown",function(e){ if(OUTRO.on && (e.key==="Escape"||e.key==="Enter"||e.key===" ")){ e.preventDefault(); outroEnd(); } }); }
}
function outroEnd(){
  var o=el("ovOutro"), d=OUTRO.done; OUTRO.done=null; OUTRO.on=false; clearTimeout(OUTRO.t);
  if(o && !o.hidden){ o.classList.add("out"); setTimeout(function(){ o.hidden=true; Array.prototype.forEach.call(o.querySelectorAll(".st-panel"),function(p){ p.classList.remove("on"); });
    Array.prototype.forEach.call(o.querySelectorAll("img"),function(im){ im.removeAttribute("src"); }); },650); }
  if(d) setTimeout(d, o && !o.hidden ? 300 : 0);   // YOU WIN fades in as the last panel fades out
}
function winSeq(){ outroPlay(winSeqMain); }
function winSeqMain(){
  if(!S.ending && S.mode!=="end") return;   // (the player left during the cutscene)
  endingKill(true);
  S.ending=true;
  var o=el("ovWin"); buildExp(); startBounce(150);
  el("winSkip").textContent="TAP TO SKIP";
  var cart=el("winCart"); cart.style.height="";
  if(announceEl){ if(GS) GS.killTweensOf(announceEl); announceEl.style.opacity="0"; }
  if(!MOTION){                                   // reduced motion: one still page, no fade, no counting
    o.classList.add("on","ready"); END.stage="done";
    END.rows.forEach(function(r){ r.el.style.opacity="1"; }); END.totRow.style.opacity="1"; fillExp();
    cart.style.height="min(150px,20vh)"; el("winSkip").textContent="TAP TO CONTINUE"; return;
  }
  END.stage="victory";
  var title=el("winTitle");
  GS.set(title,{opacity:0}); GS.set(cart,{opacity:0}); GS.set(el("winSkip"),{opacity:0});
  END.rows.forEach(function(r){ GS.set(r.el,{opacity:0}); }); GS.set(END.totRow,{opacity:0});
  o.classList.add("on","ready"); GS.set(o,{opacity:0,pointerEvents:"auto"});
  var tl=GS.timeline();
  // no flashing (WCAG 2.3.1, the owner has epilepsy): the dark victory screen simply fades in over the frozen store, once, 0.7 s, eased
  tl.to(o,{opacity:1,duration:0.7,ease:"sine.inOut"},0.05);
  tl.fromTo(title,{opacity:0,scale:2.4},{opacity:1,scale:1,duration:0.3,ease:"back.out(2)"},0.82)
    .call(function(){ winShake(10); haptic(HAP.win); },null,0.84)
    .fromTo(cart,{opacity:0,scale:0,y:60},{opacity:1,scale:1,y:0,duration:0.6,ease:"back.out(1.9)"},1.25)
    .call(function(){ winBounce(); },null,1.85)
    .to(el("winSkip"),{opacity:0.55,duration:0.3},1.4)
    .call(function(){ expStart(); },null,2.7);        // the fanfare is done: the score fills
  END.tl=tl;
}
function winShake(px){   // one soft thump (down and back, 0.6 s), not a 20 Hz jitter of the whole screen (WCAG 2.3.1)
  var o=el("ovWin"); GS.killTweensOf(o,"x,y"); GS.timeline().to(o,{y:px*0.6,duration:0.2,ease:"sine.out"}).to(o,{y:0,duration:0.4,ease:"sine.inOut"});
}
function winBounce(){   // the cart hops while it waits
  GS.killTweensOf(el("winCart"),"y"); GS.to(el("winCart"),{y:-10,duration:0.6,ease:"sine.inOut",yoyo:true,repeat:-1});
}
function expStart(){
  if(END.stage!=="victory") return; END.stage="exp"; if(END.tl) END.tl.kill();
  var cart=el("winCart"); GS.killTweensOf(cart); GS.to(cart,{y:0,duration:0.15,overwrite:true});
  GS.to(cart,{height:Math.min(150,innerHeight*0.2),duration:0.45,ease:"power2.inOut"});
  var tl=GS.timeline({onComplete:function(){ END.stage="done"; GS.delayedCall(1.4,function(){ if(END.stage==="done") hofIn(); }); }});
  var T={v:0}, t=0.55, tickAt=0;
  END.rows.forEach(function(r){
    var from=T.v, to=from+r.v, dur=r.big?1.3:0.8, P={k:0};
    tl.fromTo(r.el,{opacity:0,y:10},{opacity:1,y:0,duration:0.22,ease:"power2.out"},t);
    tl.to(P,{k:1,duration:dur,ease:"power1.inOut",onUpdate:function(){
        r.vEl.textContent="+"+commas(Math.round(r.v*P.k)); r.fill.style.width=(r.frac*P.k*100)+"%"; setTot(from+(to-from)*P.k);
        var step=Math.floor(P.k*12); if(step!==tickAt){ tickAt=step; sfx.tick(P.k); }
      }},t+0.2);
    tl.call(function(){ tickAt=0; },null,t+0.2+dur);
    if(r.big){   // beat him out / never caught: extra flair
      tl.call(function(){ sfx.bonus(); winShake(6); },null,t+0.2+dur)
        .fromTo(r.el,{scale:1.35,color:"#ffffff"},{scale:1,color:"#F5C518",duration:0.5,ease:"back.out(3)",transformOrigin:"0 50%"},t+0.2+dur);
      t+=0.2+dur+0.55;
    } else t+=0.2+dur+0.18;
    T.v=to;   // (set at build time too: the next row starts from here)
  });
  tl.fromTo(END.totRow,{opacity:0,y:10},{opacity:1,y:0,duration:0.25},t);
  tl.to(END.totRow,{scale:1.06,duration:0.14,yoyo:true,repeat:1,transformOrigin:"50% 50%"},t+0.25);
  tl.call(function(){ sfx.bonus(); },null,t+0.25);
  END.tl=tl; // (the tick sound uses 12 steps per row)
}
// tap on the victory screen: skip to the next beat
function winTap(){
  if(END.stage==="victory"){ if(END.tl) END.tl.kill(); var o=el("ovWin"); GS.set(o,{opacity:1,x:0,y:0}); GS.set(el("winTitle"),{opacity:1,scale:1}); GS.set(el("winCart"),{opacity:1,scale:1,y:0}); GS.set(el("winSkip"),{opacity:0.55}); END.stage="victory"; expStart(); }
  else if(END.stage==="exp"){ if(END.tl) END.tl.kill(); fillExp(); GS.set(el("winCart"),{height:Math.min(150,innerHeight*0.2)}); END.stage="done"; hofIn(); }
  else if(END.stage==="done") hofIn();
}
function hofIn(){
  if(END.stage==="hof"||END.stage==="credits") return; END.stage="hof";
  if(END.tl) END.tl.kill();
  var o=el("ovWin"), fs={v:0};
  startBounce(220);
  if(MOTION){
    GS.killTweensOf(el("winCart")); GS.to(o,{opacity:0,duration:0.4,ease:"power1.inOut",onComplete:function(){ o.classList.remove("on","ready"); GS.set(o,{clearProps:"opacity,pointerEvents,x,y"}); }});
    GS.set(o,{pointerEvents:"none"});
    show("ovEnd");
    el("finalScore").textContent="000000";
    GS.to(fs,{v:S.score,duration:1.0,delay:0.5,ease:"power2.out",onUpdate:function(){ el("finalScore").textContent=String(Math.round(fs.v)).padStart(6,"0"); }});
    GS.fromTo(el("hofCard"),{scale:0.6,opacity:0},{scale:1,opacity:1,duration:0.55,delay:0.15,ease:"back.out(1.8)",clearProps:"transform,opacity"});
    hofShine();
  } else { o.classList.remove("on","ready"); show("ovEnd"); }
  sfx.start();
}
function hofShine(){
  var sh=el("hofShine"), fr=el("hofFrame"); if(END.sparkTl) END.sparkTl.kill();
  var tl=GS.timeline({repeat:-1,repeatDelay:1.4});
  tl.fromTo(sh,{left:"-45%"},{left:"125%",duration:0.9,ease:"power1.inOut"},0.6);
  for(var i=0;i<5;i++){
    var sp=fr.querySelector(".spk"+i); if(!sp){ sp=document.createElement("i"); sp.className="spk spk"+i; fr.appendChild(sp); }
    sp.style.left=(10+Math.random()*78)+"%"; sp.style.top=(8+Math.random()*70)+"%";
    tl.fromTo(sp,{opacity:0,scale:0.2,rotation:0},{opacity:0.8,scale:1.15,rotation:45,duration:0.6,yoyo:true,repeat:1,ease:"sine.inOut"},0.7+i*0.5);   // one slow twinkle (1.2 s) per sparkle, one after another: never more than one cycle a second
  }
  END.sparkTl=tl;
}
// ROLL CREDITS: the credits text is the title screen's own credits line (one source) plus the title
function creditsIn(){
  if(END.stage==="credits") return; END.stage="credits"; stopBounce(); if(END.sparkTl){ END.sparkTl.kill(); END.sparkTl=null; }
  var o=el("ovCredits"), roll=el("crRoll"), end=el("crEnd");
  roll.textContent="";
  var add=function(cls,html){ var d=document.createElement("div"); d.className=cls; d.innerHTML=html; roll.appendChild(d); return d; };
  add("crE","EBT PRESENTS");
  add("crT","CORNER STORE<small>DASH</small>");
  var src=document.querySelector("#ovTitle .credits");
  if(src) src.innerHTML.split(/<br\s*\/?>/i).forEach(function(line){ add("crL",line); });
  o.classList.toggle("still",!MOTION);
  end.classList.remove("on"); end.style.opacity="0";
  var gl=glideFrom(el("btnCredits"));   // measured before the end screen starts to leave
  o.classList.add("on","ready"); hide("ovEnd");
  var cv=el("crCart"), W=innerWidth;
  var drawS=function(f){
    if(!cartSOk) return; var fw=Math.round(cartSImg.width/CART_SN), fh=cartSImg.height;
    if(cv.width!==fw||cv.height!==fh){ cv.width=fw; cv.height=fh; }
    var g=cv.getContext("2d"); g.clearRect(0,0,fw,fh); g.drawImage(cartSImg,f*fw,0,fw,fh,0,0,fw,fh);
  };
  drawS(0);
  var cw=Math.round(112*(cv.width/cv.height||1));
  if(!MOTION){ end.style.opacity="1"; end.classList.add("on"); cv.style.transform="translateX("+Math.round((W-cw)/2)+"px)"; return; }
  GS.set(o,{opacity:0}); GS.to(o,{opacity:1,duration:0.4});
  if(gl) GS.fromTo(o,{scale:0.6,transformOrigin:gl.org},{scale:1,duration:0.4,ease:"power3.out",clearProps:"transform,transformOrigin"});   // the credits grow out of ROLL CREDITS
  // the cart faces left in the art; mirrored it rolls to the right, wheels turning
  var f=0; END.ride=setInterval(function(){ f=(f+1)%CART_SN; drawS(f); },100);
  GS.killTweensOf(cv); GS.set(cv,{x:-cw-20,scaleX:-1,y:0});
  GS.to(cv,{x:W+20,duration:Math.max(5,W/60),ease:"none",repeat:-1,repeatDelay:0.4});
  GS.to(cv,{y:-2,duration:0.6,ease:"sine.inOut",yoyo:true,repeat:-1});
  var Hv=el("crView").clientHeight, Hr=roll.offsetHeight;
  GS.set(roll,{y:Hv});
  END.tl=GS.to(roll,{y:-Hr-20,duration:(Hv+Hr)/52,ease:"none",delay:0.4,onComplete:creditsEnd});
}
function creditsEnd(){
  var end=el("crEnd"); end.classList.add("on"); GS.to(end,{opacity:1,duration:0.5});
}
function creditsTap(){ if(END.stage==="credits" && END.tl && END.tl.progress()<1){ END.tl.progress(1); } }
// everything the ending started, off (a new run, the menu); `quiet`: called as a new ending starts
function endingKill(quiet){
  stopBounce(); if(END.ride){ clearInterval(END.ride); END.ride=null; }
  if(END.tl){ END.tl.kill(); END.tl=null; } if(END.sparkTl){ END.sparkTl.kill(); END.sparkTl=null; }
  if(GS){ GS.killTweensOf([el("winCart"),el("ovWin"),el("crCart"),el("crRoll"),el("crEnd"),el("hofCard")]); }
  ["ovWin","ovCredits"].forEach(function(id){ var o=el(id); o.classList.remove("on","ready"); o.style.opacity=""; o.style.pointerEvents=""; o.style.transform=""; });
  el("winCart").style.height=""; el("crEnd").style.opacity="0"; el("crEnd").classList.remove("on");
  END.stage=""; S.ending=false;
}
/* ---------- the drive: 70 s rear-view drive to the store, before the first run ----------
   Lives in /drive/ and loads on demand, so this single-file game gets no bigger. If it can't load
   (opened from disk, offline, or an old copy with no /drive/ next to it) you go straight to the store's how-to-play. */
var DRIVE_URL="./drive/drive.js";
function driveAvailable(){ return /^https?:$/.test(location.protocol) && !/[?&]nodrive\b/.test(location.search); }
// Cover the screen the instant START is tapped: the drive's code (three.js + modules) takes a moment to
// arrive, and its own loading screen only exists once it has. It is a copy of the drive's loader, bar and all
// (drive.css .drive-loading: same font, sizes, gap and a bar at the 5% the drive starts it at), so when it lifts
// onto the real one nothing moves. In order: its dark backing fades up over the how-to-play (the how-to-play stays
// put under it, then goes), then AUBURN AVE fades in on a clean screen (the two screens' words never mix), and it
// lifts once that's done and the drive's screen is up and styled (or at once if the drive fails).
function driveCover(mount){
  var c=document.createElement("div");
  c.setAttribute("style","position:fixed;inset:0;z-index:60;background:#101318;display:grid;place-content:center;text-align:center;color:#fff;font-family:system-ui,-apple-system,'Segoe UI',sans-serif");
  c.innerHTML='<div style="display:grid;gap:8px"><b style="font:900 34px/1 system-ui,sans-serif;letter-spacing:.03em;color:#ffd400">AUBURN AVE</b><span style="opacity:.75">Get to the corner store</span>'
    +'<i style="display:block;height:5px;width:5%;background:#ffd400;border-radius:3px;margin:8px auto 0;max-width:260px"></i></div>';
  document.body.appendChild(c);
  var ready=!MOTION, styled=false;
  // once the backing is fully up: whatever screen it came from goes, and the drive (kept invisible in its mount until
  // now, so its own loader can't show through the cover's fade) is let out underneath
  var under=function(){ ["ovTitle","ovDriveHow","ovHow"].forEach(hideNow); mount.style.visibility=""; };
  if(MOTION) GS.timeline({onComplete:function(){ ready=true; if(styled) lift(); }})
    .fromTo(c,{opacity:0},{opacity:1,duration:SCREEN_FADE,ease:"power1.inOut",onComplete:under})
    .fromTo(c.firstChild,{opacity:0},{opacity:1,duration:0.2,ease:"power1.out"});
  else under();
  var t=setInterval(function(){ var d=document.querySelector(".drive-root"); if(d&&getComputedStyle(d).position==="fixed"){ styled=true; if(ready) lift(); } },50);
  function lift(){ clearInterval(t); if(GS) GS.killTweensOf([c,c.firstChild]); if(c.parentNode) c.parentNode.removeChild(c); }
  return lift;
}
// an overlay off at once, no fade (it's already covered)
function hideNow(id){
  var o=el(id); if(!o.classList.contains("on")) return;
  if(GS){ GS.killTweensOf(o); GS.killTweensOf(o.children); GS.set(o,{clearProps:"opacity,pointerEvents"}); GS.set(o.children,{clearProps:"transform,opacity"}); }
  o._leaving=false; o.classList.remove("on"); cineFree(o);
}
function startWithDrive(){
  if(!driveAvailable()){ showStoreHow(null); return; }
  if(S.mode==="drive") return;                         // a second tap while it loads
  S.mode="drive"; storeView(false);
  fetchStore3D();                                       // the 3D store's code and layout download during the drive
  // the first start of a page is the prepared drive (below); every later one (RESTART, BUSTED, a second run after the store) builds as it always did
  if(!prepUsed && !noPrep()){ prepUsed=true; startPrepared(); return; }
  startFreshDrive();
}
function startFreshDrive(){
  // the drive mounts in here: an empty, unpositioned box (the drive's own screen is position:fixed, so it lays out and
  // stacks exactly as if it were in <body>), hidden until the cover is fully up
  var mount=document.createElement("div"); mount.style.visibility="hidden"; document.body.appendChild(mount);
  var unmount=function(){ if(mount.parentNode) mount.parentNode.removeChild(mount); };
  var lift=driveCover(mount);   // (it takes the how-to-play off once it's covered it)
  import(DRIVE_URL).then(function(m){
    return m.startDrive({ mount: mount, muted: !!S.muted, onDone: function(r){
      unmount();
      if(r && (r.busted||r.restart)){ S.mode=""; startWithDrive(); return; }   // hit a cop (jail) or RESTART on the pause menu: back to the start of the drive
      showStoreHow(r);                                  // you're at the store: its how-to-play first, then the run
    }});
  }).catch(function(e){
    console.warn("drive unavailable, going to the store:", e);
    unmount();   // never leave a half-built drive over the store
    lift(); showStoreHow(null);
  });
}
/* The drive built in the background (docs/DRIVE.md "Prepared start"). A few seconds after the title has settled, `prepareDrive()` (drive.js) builds the whole drive behind the screens, hidden and
   frozen: the city, cars, people, crowd, shaders, the first frame on the GPU, no sound, nothing moving. START DRIVE then only reveals it and sets it going (instant), or, if it is tapped
   before the build is done, shows the usual loader over the SAME build (never a second one). Only the first start of a page is prepared; a restart, BUSTED or a second run build fresh, as they did.
   If the prepare fails (error, GL context lost) the tap builds the drive the old way. */
var PREP=null, prepUsed=false, titleAt=0;
function noPrep(){ return /[?&]noprepare\b/.test(location.search) || !!(navigator.connection && navigator.connection.saveData); }   // ?noprepare: the drive builds on the START tap, as before (QA)
function beginPrepare(m, mount){
  if(PREP) return PREP;
  if(!mount){ mount=document.createElement("div"); mount.style.visibility="hidden"; document.body.appendChild(mount); }   // an empty box; the drive's own screen is position:fixed (hidden until START)
  var P=PREP=m.prepareDrive({ mount: mount }); P.mount=mount;
  P.done.catch(function(e){ console.warn("prepared drive failed:", e); });
  P.ready.then(function(){ LOADED.drive=true; storeEarly(); titleReady(); });   // (ready(false) when it failed: the tap builds it the old way; the sign must not wait for it)
  return P;
}
var PREP_M=null;   // drive.js once it has loaded (prefetchDrive)
function schedulePrepare(m){
  if(noPrep()) return;
  PREP_M=m;
  (function tick(){
    if(PREP || prepUsed || S.mode==="drive") return;
    // as soon as the title card has assembled (Dec 9 2026: was 3 s after that; every second counts on a phone), or at once if the player has already
    // tapped through to the drive's how-to-play (prepOnHow); not while the tab is hidden
    if(document.hidden || !titleAt || !TITLE.done || performance.now()-titleAt<300){ setTimeout(tick,200); return; }
    beginPrepare(m);
  })();
}
/* The drive's how-to-play is a still screen: once its glide-in is over (~0.7 s), the prepared build may take longer turns between frames (40 ms
   instead of 8: steps.js pace.ms), about 1.6x as much building a second, with nothing on screen to stutter. */
function prepOnHow(){
  if(noPrep() || prepUsed || !PREP_M) return;
  var P=PREP || beginPrepare(PREP_M);
  setTimeout(function(){ var o=el("ovDriveHow"); if(P===PREP && !prepUsed && o && o.classList.contains("on") && P.pace) P.pace(40); }, 700);
}
function startPrepared(){
  var P=PREP, tried=false;
  if(P && P.failed){ try{ if(P.dispose) P.dispose(); }catch(e){} if(P.mount.parentNode) P.mount.parentNode.removeChild(P.mount); PREP=P=null; }
  var mount=P?P.mount:null, lift=null;
  function unmount(){ if(mount&&mount.parentNode) mount.parentNode.removeChild(mount); PREP=null; }
  function fallback(e){   // the prepared drive failed: one go at the old build, then the store
    console.warn("prepared drive unavailable:", e);
    try{ if(P&&P.dispose) P.dispose(); }catch(x){}
    unmount(); if(lift) lift();
    if(!tried){ tried=true; startFreshDrive(); } else showStoreHow(null);
  }
  var hand={ muted: !!S.muted, onDone: function(r){
    unmount();
    if(r && (r.busted||r.restart)){ S.mode=""; startWithDrive(); return; }   // hit a cop (jail) or RESTART on the pause menu: back to the start of the drive (a fresh build)
    showStoreHow(r);
  }};
  function run(){
    var r=P.start(hand);
    if(r.instant){ ["ovTitle","ovDriveHow","ovHow"].forEach(hideNow); mount.style.visibility=""; }   // built and drawn already: the drive is simply shown
    else lift=driveCover(mount);                                                                     // still building: the loader over the same build
    P.done.catch(fallback);
  }
  if(P){ run(); return; }
  // tapped before the prepare began (title tapped through at once): begin it now, under the usual cover
  mount=document.createElement("div"); mount.style.visibility="hidden"; document.body.appendChild(mount);
  lift=driveCover(mount);
  import(DRIVE_URL).then(function(m){ P=beginPrepare(m, mount); P.start(hand); P.done.catch(fallback); }).catch(fallback);
}
// Once you get to the store (the drive is over, or there is no drive): the store's how-to-play, on its own plain
// screen. START RUN starts the run, then banks the drive's bonus on top of the fresh score.
var arrival=null;
function showStoreHow(r,from){ arrival=r||null; S.mode="how"; storeView(false); hide("ovTitle"); hide("ovDriveHow"); show("ovHow",0,from); buildStore3D(480); store3dGate(); }   // (?store=3d only: built once the how-to-play has come up)
/* The store only shows on its own turn: dimmed behind the title card, then the run and its pause / end screens. From
   the drive's how-to-play until START RUN (the drive, its loading screens, the store's how-to-play) it is hidden and
   not drawn at all, so no fade or hand-off can ever flash it, and a phone isn't drawing a hidden store under the drive. */
var storeHidden=false;
function storeView(on){
  storeHidden=!on; var v=on?"":"hidden";
  if(view) view.style.visibility=v;
  if(actorCv) actorCv.style.visibility=v;   // the characters' layer sits beside the board canvas, so it hides with it
  if(S3.cv && !on) S3.cv.style.visibility="hidden";   // (the 3D store: shown again by store3dFrame on its own turn)
  var sb=document.querySelector(".sideBtns"); if(sb) sb.style.visibility=v;   // the store's pause / mute go with it
}
function startStoreRun(){
  var r=arrival; arrival=null;
  startRun();
  S.drive=r||null;   // the leaderboard sends the drive's numbers so the server can check the bonus
  if(r && r.bonus){ addScore(r.bonus); S.driveBonus=r.bonus;
    bubble(player.x, player.y-96, (r.cleanPark? "CLEAN PARK +" : "DRIVE BONUS +")+r.bonus+(r.tokens? "  ·  "+r.tokens+" EBT":""), 2.2); }
  // the race to the store decides when the bully gets here: your lead in seconds, or right behind you if he caught up
  if(r && r.bully){
    S.bullyOutside=true;
    S.bullyIn = r.bully.caughtUp ? BULLY_IN_TAIL : Math.max(BULLY_IN_MIN, Math.min(BULLY_IN_MAX, r.bully.lead||0));
    S.bullyTail=!!r.bully.caughtUp;
    bully.x=DOOR.x; bully.y=DOOR.y; bully.vx=0; bully.vy=0;
  }
}
// he walks in through the door: straight onto your trail, no loitering
function bullyEnters(){
  S.bullyOutside=false;
  var dp=boxFree(DOOR.x,DOOR.y)? DOOR : snapToField(DOOR.x,DOOR.y);
  bully.x=dp.x; bully.y=dp.y; bully.vx=0; bully.vy=0; bully.home=dp; bully.path=null; bully.repath=0; bully.face="U";
  bully.lostT=0; bully.lastX=player.x; bully.lastY=player.y; bully.lungeCD=1.5;
  S.active=true; S.aggroT=AGGRO_RAMP; if(S.bullyTail){ S.aggroT=0.6; bully.burst=1.4; }   // on your tail: he comes in hot
  bubble(bully.x,bully.y-92, S.bullyTail? "YOU CAN’T OUTRUN ME!" : "THERE YOU ARE!",1.5);
  sfx.door(); sfx.alert(); haptic(HAP.alert); shakeView(6);
  announce(S.bullyTail? "HE FOLLOWED YOU IN!" : "HE’S IN THE STORE!");
}
// warm the drive's code while the title screen is up, so START feels instant
// ...and its files: warm.js asks for every model / texture / sound / data file of the drive at once, so
// they download while the player reads the title and the drive how-to-play instead of after START DRIVE; drive.js's warmDrive() adds the weather.
// Only network: nothing is parsed or built, so the drive starts exactly as before. (Docs: docs/DRIVE.md "Loading".)
function prefetchDrive(){ if(driveAvailable()) setTimeout(function(){
  // the code first (its ~30 small files would queue behind 8 MB of data otherwise), then the data
  import(DRIVE_URL).then(function(m){ if(m.warmDrive) m.warmDrive(); if(m.prepareDrive) schedulePrepare(m); else { LOADED.drive=true; titleReady(); } })
    .catch(function(){ LOADED.drive=true; storeEarly(); titleReady(); });   // no drive to wait for: the sign does not hold
}, 1200); }
/* Both games load behind the title (Dec 10 2026, owner: "the driving game should be loading while the main screen is on, so by the time the start button changes from
   CORNER STORE to START you can hit start; the store game used to be instant"). The drive is prepared first (above); the moment it is ready the 3D store builds too
   (storeEarly: its geometry, textures and people, on the CPU), and only when both are done does the sign turn to TAP TO START (titleReady -> TitleScene.signReady).
   The store goes onto the GPU (shaders, first frame) only after the drive has ended (store3dGpuOk), as before, so a phone never holds both scenes on the GPU.
   Tapped before the store is built: its build pauses while the drive is on screen and goes on once the arrival camera has landed (S3.arrived), as it did before. */
var LOADED={drive:false};
function titleReady(){
  if(!LOADED.drive) return;
  if(store3dWanted() && S3.state && S3.state!=="failed" && !S3.ms.built) return;   // the store is still building
  TitleScene.signReady();
}
function storeEarly(){ if(store3dWanted() && !S3.state && S.mode!=="drive" && !prepUsed) buildStore3D(0); else titleReady(); }

/** a different corner of the store every run: any open floor at least ~560px from the entrance (so he never starts
 *  on top of you), and not right on the checkout pads. He loiters around that spot until the first pickup. */
function pickBullySpawn(){
  for(var tries=0;tries<400;tries++){
    var x=20+Math.random()*(IW-40), y=110+Math.random()*1300;
    if(!boxFree(x,y)) continue;
    if(Math.hypot(x-SPAWN_P.x,y-SPAWN_P.y)<560) continue;
    if(x>700&&y>300&&y<760) continue;                     // the checkout lanes
    return {x:Math.round(x),y:Math.round(y)};
  }
  return {x:SPAWN_B.x,y:SPAWN_B.y};
}
function startRun(){
  endingKill(); el("ovEnd").classList.remove("won");
  hide("ovEnd"); hide("ovTitle"); hide("ovHow"); hide("ovDriveHow");
  S3.use=S3.state==="ready"; S3.a={}; S3.lk=0; S3.lastT=null;   // the 3D store, if it is built (the START RUN button waited for it: store3dGate)
  S.mode="play"; storeView(true); S.intro=INTRO_SHOW+INTRO_ZOOM; S.score=0; S.got={}; S.nGot=0; S.active=false; S.aggroT=0; S.runT=0; S.runSecs=0; S.won=false; S.drive=null; S.timeBonus=0; S.line=0; S.continues=1; S.padHint=-9; S.itemPts=0; S.combo=1; S.comboMax=1; S.lastPick=null; S.beatOut=false; S.noCatch=false;
  S.bullyOutside=false; S.bullyIn=0; S.bullyTail=false;
  if(GS) GS.killTweensOf(SHOWN); SHOWN.v=0; REVEAL.idx=-1; PAYIN.on=false;   // motion state starts fresh with the run
  // one item live on the board at a time, in a fresh random order each run —
  // you can't memorize a route, and the bully's position matters more.
  S.order=ITEMS.map(function(_,i){return i;});
  for(var oi=S.order.length-1; oi>0; oi--){ var oj=Math.floor(Math.random()*(oi+1)); var ot=S.order[oi]; S.order[oi]=S.order[oj]; S.order[oj]=ot; }
  S.activeIdx=0;
  S.curPos=pickSpawnPos(currentItem());
  player={x:SPAWN_P.x,y:SPAWN_P.y,vx:0,vy:0,face:"U",anim:0};
  var bs=pickBullySpawn();
  bully={x:bs.x,y:bs.y,home:bs,vx:0,vy:0,face:"D",anim:0,repath:0,path:null,pi:0,taunt:2,wander:null};
  bubbles=[];
  try{ ac().resume(); }catch(e){}
  startMusic();
}

/* ---------- input ---------- */
var keys={u:0,d:0,l:0,r:0}, drag=null;
// thumb travel (px) -> share of full speed: 0 at STICK_DEAD, eased up to 1 at STICK_FULL
function stickK(m){ var t=Math.max(0,Math.min(1,(m-STICK_DEAD)/(STICK_FULL-STICK_DEAD))); return t*(2-t); }
function inputVec(){
  if(S.testVec) return S.testVec;
  var x=(keys.r?1:0)-(keys.l?1:0), y=(keys.d?1:0)-(keys.u?1:0);
  if(drag&&drag.on){ x=drag.x; y=drag.y; }
  var m=Math.hypot(x,y);
  if(m>1){ x/=m; y/=m; }
  return {x:x,y:y};
}
document.addEventListener("keydown",function(ev){
  var k=ev.key;
  if(k==="p"||k==="P"||k==="Escape"){ togglePause(); return; }
  if(k==="ArrowUp"||k==="w"||k==="W"){keys.u=1;if(S.mode==="play")ev.preventDefault();}
  if(k==="ArrowDown"||k==="s"||k==="S"){keys.d=1;if(S.mode==="play")ev.preventDefault();}
  if(k==="ArrowLeft"||k==="a"||k==="A"){keys.l=1;if(S.mode==="play")ev.preventDefault();}
  if(k==="ArrowRight"||k==="d"||k==="D"){keys.r=1;if(S.mode==="play")ev.preventDefault();}
});
document.addEventListener("keyup",function(ev){
  var k=ev.key;
  if(k==="ArrowUp"||k==="w"||k==="W")keys.u=0;
  if(k==="ArrowDown"||k==="s"||k==="S")keys.d=0;
  if(k==="ArrowLeft"||k==="a"||k==="A")keys.l=0;
  if(k==="ArrowRight"||k==="d"||k==="D")keys.r=0;
});
function bindTouch(){
  /* The whole screen is the controller: put a thumb down anywhere that isn't a
     button and drag the way you want to walk. A ring appears where you
     touched and the knob follows your thumb (44px of travel, a 10px dead
     zone, and the ring drifts along if you keep pulling so you never run
     out of room). Every touch on the play area is claimed (non-passive,
     preventDefault), so a held finger is always gameplay: no text
     selection, no iOS Copy / Look Up / magnifier, no double-tap zoom. */
  var ring=el("stick"), knob=ring&&ring.firstElementChild;
  function claim(t){ return !(t&&t.closest&&t.closest("button,input,textarea,a,.ov")); }
  function showStick(){
    if(!ring) return;
    ring.style.transform="translate("+(drag.ax-48)+"px,"+(drag.ay-48)+"px)";
    knob.style.transform="translate("+(drag.cx-drag.ax)+"px,"+(drag.cy-drag.ay)+"px)";
    ring.classList.add("on");
  }
  function hideStick(){ if(ring) ring.classList.remove("on"); }
  function find(list){ if(!drag) return null; for(var i=0;i<list.length;i++) if(list[i].identifier===drag.id) return list[i]; return null; }
  document.addEventListener("touchstart",function(ev){
    if(!claim(ev.target)) return;
    ev.preventDefault();
    if(drag||S.mode!=="play") return;
    var t=ev.changedTouches[0];
    drag={on:false,ax:t.clientX,ay:t.clientY,cx:t.clientX,cy:t.clientY,x:0,y:0,id:t.identifier};
    haptic(HAP.tap); showStick();
  },{passive:false});
  document.addEventListener("touchmove",function(ev){
    var t=find(ev.changedTouches);
    if(!t) { if(claim(ev.target)) ev.preventDefault(); return; }
    ev.preventDefault();
    drag.cx=t.clientX; drag.cy=t.clientY;
    var dx=drag.cx-drag.ax, dy=drag.cy-drag.ay, m=Math.hypot(dx,dy);
    if(m>44){ drag.ax=drag.cx-dx/m*44; drag.ay=drag.cy-dy/m*44; dx=drag.cx-drag.ax; dy=drag.cy-drag.ay; m=44; }
    // speed follows how far the thumb is from where it went down: nothing under STICK_DEAD px, full from STICK_FULL px
    // (it used to be full speed the moment you passed 10 px, which made small corrections lurch)
    if(m>STICK_DEAD){
      var q=(Math.abs(dx)>Math.abs(dy)) ? (dx>0?"R":"L") : (dy>0?"D":"U");
      if(m>10 && (!drag.on || drag.q!==q)){ drag.q=q; haptic(HAP.turn,60); }
      var sk=stickK(m); drag.on=true; drag.x=dx/m*sk; drag.y=dy/m*sk;
    }
    else drag.on=false;
    showStick();
  },{passive:false});
  function end(ev){
    if(find(ev.changedTouches)){ drag=null; hideStick(); }
    if(claim(ev.target)) ev.preventDefault();
  }
  document.addEventListener("touchend",end,{passive:false});
  document.addEventListener("touchcancel",end,{passive:false});
  // desktop: click-and-drag on the board works the same way (keys too)
  view.addEventListener("mousedown",function(ev){
    if(S.mode!=="play") return;
    drag={on:false,ax:ev.clientX,ay:ev.clientY,cx:ev.clientX,cy:ev.clientY,x:0,y:0,id:"mouse"}; showStick();
  });
  window.addEventListener("mousemove",function(ev){
    if(!drag||drag.id!=="mouse") return;
    drag.cx=ev.clientX; drag.cy=ev.clientY;
    var dx=drag.cx-drag.ax, dy=drag.cy-drag.ay, m=Math.hypot(dx,dy);
    if(m>44){ drag.ax=drag.cx-dx/m*44; drag.ay=drag.cy-dy/m*44; dx=drag.cx-drag.ax; dy=drag.cy-drag.ay; m=44; }
    if(m>STICK_DEAD){ var sk=stickK(m); drag.on=true; drag.x=dx/m*sk; drag.y=dy/m*sk; } else drag.on=false;
    showStick();
  });
  window.addEventListener("mouseup",function(){ if(drag&&drag.id==="mouse"){ drag=null; hideStick(); } });
}

/* ---------- sprites ---------- */
function drawGridPx(g,rows,pal,ox,oy,sc,flip){
  var w=rows[0].length;
  for(var y=0;y<rows.length;y++){
    var r=rows[y];
    for(var x=0;x<r.length;x++){
      var c=r[x]; if(c==="."){continue;}
      var col=pal[c]; if(!col) continue;
      var px=flip? (w-1-x):x;
      g.fillStyle=col; g.fillRect(ox+px*sc,oy+y*sc,sc,sc);
    }
  }
}
var P_PAL={k:"#14100E",s:"#7A4E2B",w:"#F2F0EA",t:"#D8D4CC",p:"#23283E",h:"#101010"};
var B_PAL={c:"#181820",s:"#8A5A32",r:"#A62633",m:"#7E1C28",p:"#2C2118",h:"#0E0E0E",e:"#FFFFFF",k:"#14100E"};
// Player sprite sheet: 3 rows (D=front, U=back, R=right; L is R mirrored at draw time) x
// 8 walk-cycle columns (standalone/tools/bake_characters.py), baked from the 3D character model (see
// corner-store-dash-character/character.blend). pD/pU/pR pixel-grids below are now unused
// by the player (kept only because bD/bR still reference the shared SP table / drawGridPx).
var PLAYER_CELL=96, PLAYER_COLS=8, PLAYER_DISPLAY=84;
var PLAYER_ROWS={D:0,U:1,R:2};
var playerImg=new Image(), playerReady=false;
// Bully sprite sheet: the same rigged model and walk cycle as the player, recoloured (red hoodie, black pants,
// black kicks) by standalone/tools/compose_sheets.py and drawn bigger, so he walks as well as the player does.
// (The separate bully model's rig had no walk and its auto-rig couldn't lower his arms.)
var BULLY_CELL=96, BULLY_COLS=8, BULLY_DISPLAY=96;
var BULLY_ROWS={D:0,U:1,R:2};
var bullyImg=new Image(), bullyReady=false;
// Item/cart atlas: high-res 3D renders (AutoSprite), packed left-to-right,
// bottom-aligned, each already scaled to its real-world size relative to the
// others (see corner-store-dash-character/items_sheet.json for the recipe).
// Replaces the old hand-drawn 5x5 pixel ICONS + solid yellow pulse-circle.
var itemsImg=new Image(), itemsReady=false;
var ITEM_ATLAS={
  apple:   {x:2,  y:36, w:20, h:22},
  chips:   {x:24, y:24, w:23, h:34},
  chicken: {x:49, y:28, w:36, h:30},
  lemonade:{x:87, y:18, w:23, h:40},
  bread:   {x:112,y:28, w:14, h:30},
  milk:    {x:128,y:22, w:22, h:36},
  beans:   {x:152,y:28, w:35, h:30},
  cart:    {x:189,y:0,  w:32, h:58}
};
var SP={
 pD:[ "....kkkkkkk....","...kkkkkkkkk...","...kkkkkkkkk...","...kssssssnk...".replace("n","s"),
      "...ksskssksk...","...kssssssk....","....ssssss.....","...wwwwwwww....",
      "..wwwwwwwwww...","..wwwtwwtwww...","..wwwwwwwwww...","..twwwwwwwwt...",
      "..s.wwwwww.s...","....wwwwww.....","....pppppp.....","....pppppp.....",
      "....pp..pp.....","....pp..pp.....","....hh..hh....."],
 pU:[ "....kkkkkkk....","...kkkkkkkkk...","...kkkkkkkkk...","...kkkkkkkkk...",
      "...kkkkkkkkk...","...kkkkkkkk....","....kkkkkk.....","...wwwwwwww....",
      "..wwwwwwwwww...","..wwwwwwwwww...","..wwwwwwwwww...","..twwwwwwwwt...",
      "..s.wwwwww.s...","....wwwwww.....","....pppppp.....","....pppppp.....",
      "....pp..pp.....","....pp..pp.....","....hh..hh....."],
 pR:[ "....kkkkkkk....","...kkkkkkkkk...","...kkkkkkkkk...","....ksssssk....",
      "....ksskssk....","....kssssss....","....ssssss.....","...wwwwwww.....",
      "..wwwwwwwww....","..wwwwwwwww....","..wwwwwwwwws...","..twwwwwwww....",
      "....wwwwww.....","....wwwwww.....","....pppppp.....","....pppppp.....",
      "....pp..pp.....","....pp..pp.....","....hh..hh....."],
 bD:[ "....ccccccccc....","...ccccccccccc...","...ccccccccccc...","...cssssssssc....",
      "...cseskksesc....".replace(/e/g,"s"),"...kssksskssk....","...kssskksssk....","....ssssssss.....",
      "...rrrrrrrrrr....","..rrrrrrrrrrrr...","..rrmrrrrrrmrr...","..rrrrrrrrrrrr...",
      "..srrrrrrrrrrs...","..s.rrrrrrrr.s...","....rrrrrrrr.....","....pppppppp.....",
      "....ppp..ppp.....","....ppp..ppp.....","....hhh..hhh....."],
 bR:[ "....ccccccccc....","...ccccccccccc...","...ccccccccccc...","....cssssssc.....",
      "....csskkssc.....","....kssssssk.....","....ssssssss.....","...rrrrrrrrr.....",
      "..rrrrrrrrrrr....","..rrrrrrrrrrrs...","..rrrrrrrrrrr....","..mrrrrrrrrrr....",
      "..s.rrrrrrrr.....","....rrrrrrrr.....","....pppppppp.....","....pppppppp.....",
      "....ppp..ppp.....","....ppp..ppp.....","....hhh..hhh....."]
};
// Both characters are the same rigged model walking its real walk cycle (standalone/tools/bake_characters.py):
// 8 frames per direction, paced by distance walked so the feet don't skate (one full stride cycle every
// STRIDE px). The bully is that model recoloured (red hoodie, black pants and kicks) and drawn bigger.
var STRIDE=88;
function drawSheet(g,e,isBully){
  var img=isBully?bullyImg:playerImg, ready=isBully?bullyReady:playerReady;
  var w=isBully?BULLY_DISPLAY:PLAYER_DISPLAY, h=w, CELL=isBully?BULLY_CELL:PLAYER_CELL;
  var ROWS=isBully?BULLY_ROWS:PLAYER_ROWS, COLS=isBully?BULLY_COLS:PLAYER_COLS;
  // drawn on the actor layer in its device pixels (see drawActors): same box as on the board, w x h board px with the
  // feet 4 px above the bottom, placed between his last two steps (rpos) and snapped to whole device pixels
  var r=rpos(e), k=DPR*scale, fx=toDevX(r.x), fy=toDevY(r.y);
  g.fillStyle="rgba(20,16,20,0.25)";                       // shadow: (x - w/2 + 6, y - 2), w - 12 by 6 board px
  var shx=Math.round(fx+(6-w/2)*k), shy=Math.round(fy-2*k), shw=Math.round((w-12)*k), shh=Math.round(6*k);
  g.fillRect(shx,shy,shw,shh); markDirty(shx,shy,shw,shh);
  if(!ready) return;
  var row = e.face==="U" ? ROWS.U : (e.face==="D" ? ROWS.D : ROWS.R);
  var moving=(e.moved||0)>0.05;                            // walking only while he actually covers ground
  var frame = moving ? Math.floor(e.anim*60/STRIDE*COLS)%COLS : 0;
  var sx=frame*CELL, sy=row*CELL;
  var dw=Math.round(w*k), dh=Math.round(h*k), dx=Math.round(fx-dw/2), dy=Math.round(fy+(4-h)*k);
  if(e.face==="L"){
    g.save(); g.translate(dx+dw,dy); g.scale(-1,1);
    g.drawImage(img, sx, sy, CELL, CELL, 0, 0, dw, dh);
    g.restore();
  } else g.drawImage(img, sx, sy, CELL, CELL, dx, dy, dw, dh);
  markDirty(dx,dy,dw,dh);
}
var ICONS={
 APPLE:[".rrr.","rrrrr","rrrrr",".rrr.","..g.."],
 CHIPS:["yyyyy","yryry","yyyyy","yryry","yyyyy"],
 CHICKEN:["..bb.",".bbbb","bbbb.","wb...","w...."],
 LEMONADE:[".yy..","yyyy.","yyyy.","yyyy.",".yy.."],
 BREAD:[".ooo.","ooooo","ooooo","ooooo","....."],
 MILK:[".www.","wwwww","wbwbw","wwwww","wwwww"],
 RICE:[".www.","wwwww","wrwrw","wwwww",".www."],
 BEANS:[".mmm.","mmmmm","mrmrm","mmmmm",".mmm."]
};
var ICON_PAL={r:"#D0342C",g:"#2F9E44",y:"#F5C518",b:"#B4763B",w:"#F5F2EA",o:"#C98235",m:"#8A2A2A"};

// One shared glow for the active pickup and its shelf: a slow, smooth 0..1 swell
// (0.7 a second, a plain sine: no flashing, WCAG 2.3.1, the owner has epilepsy) so the
// floating item and the products it came from brighten in step and read as one
// signal — "that item, that shelf". Reduced motion: held halfway, no pulse.
function strobe(t){ return MOTION? 0.5+0.5*Math.sin(t*4.4) : 0.5; }
// Lights up the active pickup's real product art on the shelf — e.g. while
// CHIPS is live, the chip bags themselves strobe with a gold glow — so the
// floating item below reads as "that shelf spot" rather than a disconnected
// icon. Drawn straight onto the board, before any actor/UI layer.
function drawShelfHighlight(g,t){
  var it=currentItem();
  if(!it || !it.shelf) return;
  var b=it.shelf, s=strobe(t);
  // brighten the products themselves: an additive gold wash over the art
  g.save();
  g.globalCompositeOperation="lighter";
  g.fillStyle="rgba(255,225,120,"+(0.06+0.16*s).toFixed(2)+")";
  g.fillRect(b.x,b.y,b.w,b.h);
  g.restore();
  // and a glowing frame that flares with the same strobe
  g.save();
  g.shadowColor="rgba(245,197,24,"+(0.5+0.3*s).toFixed(2)+")";
  g.shadowBlur=10+10*s;
  g.strokeStyle="rgba(245,197,24,"+(0.5+0.4*s).toFixed(2)+")";
  g.lineWidth=4;
  g.strokeRect(b.x-5,b.y-5,b.w+10,b.h+10);
  g.restore();
}
// The EBT LIST panel is baked into the board art in one fixed order, but
// every run reshuffles the pickup order (S.order). So the rows get repainted
// in THIS run's order and the list doubles as a key: top to bottom is the
// order the items will appear. Gold = the one that's live right now,
// green + struck through = bagged, white = still to come. RICE & BEANS is
// one pickup that keeps its two lines. Only the rows are repainted; the
// panel frame and the EBT LIST title stay as drawn on the board.
var LIST_ROWS=[160,188,215,243,271,299,327,355];
var LIST_FONT="bold 16px ui-monospace,Menlo,monospace";
function drawList(g){
  if(!S.order) return;
  g.fillStyle="#020204";
  g.fillRect(16,146,80,224);
  g.font=LIST_FONT;
  var r=0;
  for(var oi=0;oi<S.order.length;oi++){
    var it=ITEMS[S.order[oi]];
    var lines=it.id.split(" & ");
    var done=!!S.got[it.id], live=(oi===S.activeIdx);
    for(var li=0;li<lines.length && r<LIST_ROWS.length;li++,r++){
      var ry=LIST_ROWS[r];
      g.fillStyle=done?"#3ADB76":(live?PAL.gold:"#FFFFFF");
      g.fillText(lines[li],18,ry+6);
      if(done){
        g.strokeStyle="#3ADB76"; g.lineWidth=3;
        g.beginPath(); g.moveTo(12,ry); g.lineTo(92,ry); g.stroke();
        g.font="bold 20px 'KCTW Pixel',ui-monospace,monospace";
        g.fillText("\u2713",95,ry+7);
        g.font=LIST_FONT;
      }
    }
  }
}
/* ---------- render ---------- */
/* The phone can wipe the graphics memory of a running page (short of memory, or coming back from another app). The 3D store's context and the
   `board` canvas are both in it, so both went at once and the store was a black room (owner's screenshot, Dec 22 2026). The board is opaque
   everywhere, so a see-through pixel means it was wiped: from then on it is drawn from the picture itself, which the phone can always decode again. */
var boardImg=null, boardProbe=null, boardAt=0;
function boardCheck(now){
  if(board===boardImg || !boardImg || now-boardAt<700) return; boardAt=now;
  try{
    if(!boardProbe){ var c=document.createElement("canvas"); c.width=c.height=1; boardProbe=c.getContext("2d",{willReadFrequently:true}); }
    boardProbe.clearRect(0,0,1,1); boardProbe.drawImage(board,IW>>1,IH>>1,1,1,0,0,1,1);
    if(boardProbe.getImageData(0,0,1,1).data[3]<250) board=boardImg;
  }catch(e){ board=boardImg; }
}
function draw(){
  boardCheck(performance.now());
  var g=vctx;
  g.imageSmoothingEnabled=false;
  if(store3dOn()){ draw3DOverlay(g); return; }   // 3D store: the store itself is the 3D canvas under this one
  g.drawImage(board,0,0);
  if(S.mode==="play"||S.mode==="end") drawShelfHighlight(g,S.t);
  // score
  g.font="bold 30px 'KCTW Pixel',ui-monospace,Menlo,monospace";
  g.fillStyle=PAL.gold;
  g.fillText(String(shownScore()).padStart(4,"0"), 118, 42);
  // EBT list, in this run's pickup order, with checkmarks
  drawList(g);
  if(S.mode==="play"||S.mode==="end"){
    // the one active pickup: a real floating 3D item that bobs and glows —
    // a soft ground shadow sells "floating", and a gold glow that swells in
    // step with its shelf (see strobe()) sells "this is the one".
    var t=S.t;
    var it2=currentItem();
    if(it2 && itemsReady && S.curPos){
      var reg=ITEM_ATLAS[it2.icon];
      var bob=Math.sin(t*2.2)*3, s=strobe(t);
      var cx=S.curPos.x, baseY=S.curPos.y+bob, midY=baseY-reg.h/2;
      // a newly live item pops into place (growing from its spot on the floor), then bobs and glows as before
      if(S.activeIdx!==REVEAL.idx){ REVEAL.idx=S.activeIdx; if(MOTION){ REVEAL.k=0; GS.killTweensOf(REVEAL); GS.to(REVEAL,{k:1,duration:0.5,ease:"back.out(2.2)"}); } else REVEAL.k=1; }
      var rk=REVEAL.k; if(rk!==1){ g.save(); g.translate(cx,S.curPos.y); g.scale(rk,rk); g.translate(-cx,-S.curPos.y); }
      g.fillStyle="rgba(10,10,14,0.30)";
      g.beginPath(); g.ellipse(cx,S.curPos.y+reg.h*0.42,reg.w*0.42,reg.w*0.16,0,0,6.2832); g.fill();
      var glowR=Math.max(reg.w,reg.h)*(0.9+0.2*s);
      var glow=g.createRadialGradient(cx,midY,0,cx,midY,glowR);
      glow.addColorStop(0,"rgba(255,225,120,"+(0.20+0.25*s).toFixed(2)+")");
      glow.addColorStop(0.6,"rgba(255,225,120,"+(0.06+0.10*s).toFixed(2)+")");
      glow.addColorStop(1,"rgba(255,225,120,0)");
      g.fillStyle=glow;
      g.beginPath(); g.arc(cx,midY,glowR,0,6.2832); g.fill();
      var ix=Math.round(cx-reg.w/2), iy=Math.round(baseY-reg.h);
      // the item itself: a gold rim glow that swells with the glow...
      g.save();
      g.shadowColor="rgba(245,197,24,"+(0.5+0.3*s).toFixed(2)+")";
      g.shadowBlur=10+10*s;
      g.drawImage(itemsImg, reg.x,reg.y,reg.w,reg.h, ix, iy, reg.w, reg.h);
      g.restore();
      // ...and a faint additive swell of the sprite so the item brightens a little, not just its halo
      g.save();
      g.globalCompositeOperation="lighter";
      g.globalAlpha=0.15*s;
      g.drawImage(itemsImg, reg.x,reg.y,reg.w,reg.h, ix, iy, reg.w, reg.h);
      g.restore();
      g.font="bold 17px 'KCTW Pixel',ui-monospace,monospace";
      g.fillStyle="#FFFFFF"; g.strokeStyle=PAL.navy; g.lineWidth=4;
      var tw=g.measureText(it2.id).width;
      g.strokeText(it2.id,cx-tw/2,baseY-reg.h-14);
      g.fillText(it2.id,cx-tw/2,baseY-reg.h-14);
      if(rk!==1) g.restore();
    }
    // checkout pads
    if(S.nGot===ITEMS.length){
      // the moment the list is done the PAY spots pop in at their registers, then glow slowly
      if(!PAYIN.on){ PAYIN.on=true; if(MOTION){ PAYIN.k=0; GS.killTweensOf(PAYIN); GS.to(PAYIN,{k:1,duration:0.55,ease:"back.out(2)"}); } else PAYIN.k=1; }
      var pk=PAYIN.k;
      for(var p3=0;p3<PADS.length;p3++){
        var pd=PADS[p3], pv=MOTION? 0.5+0.5*Math.sin(S.t*4.4) : 0.5, pcx=(pd[0]+pd[2])/2, pcy=(pd[1]+pd[3])/2;
        if(pk!==1){ g.save(); g.translate(pcx,pcy); g.scale(pk,pk); g.translate(-pcx,-pcy); g.globalAlpha=Math.max(0,Math.min(1,pk)); }
        g.fillStyle="rgba(58,219,118,"+(0.28+0.16*pv).toFixed(2)+")";   // a slow swell (0.7 a second), not a blink
        g.fillRect(pd[0],pd[1],pd[2]-pd[0],pd[3]-pd[1]);
        g.strokeStyle="#3ADB76"; g.lineWidth=3;
        g.strokeRect(pd[0],pd[1],pd[2]-pd[0],pd[3]-pd[1]);
        // one label per register rather than a single arrow pointing across the
        // floor — with three live pads, "which one" should not need an arrow
        g.font="bold 20px 'KCTW Pixel',ui-monospace,monospace";
        g.lineWidth=4;
        var lw=g.measureText("PAY").width, lx=pcx-lw/2, ly=pcy+7;
        g.strokeStyle=PAL.navy; g.strokeText("PAY",lx,ly);
        g.fillStyle="#3ADB76"; g.fillText("PAY",lx,ly);
        if(pk!==1) g.restore();
      }
    }
    // actors: draw upper first for overlap.
    // the lunge's wind-up: a red ring flares and tightens under him, your cue to sidestep
    if(bully && bully.lunge && bully.lunge.phase==="wind" && !S.bullyOutside){
      var wk=1-Math.max(0,bully.lunge.t)/LUNGE_WIND, rb=rpos(bully);
      g.save(); g.strokeStyle="rgba(230,30,40,"+(0.5+0.5*wk).toFixed(2)+")"; g.lineWidth=4+4*wk;
      g.beginPath(); g.ellipse(rb.x,rb.y,46-18*wk,17-6*wk,0,0,6.2832); g.stroke(); g.restore();
    }
    // the characters and the speech bubbles are drawn on the actor layer, over this board: see drawActors()
    // (the joystick is the #stick overlay, drawn by the page: see bindTouch)
  }
}
/* ---------- actor layer ----------
   The board canvas is the store at its own 853 x 1844 pixels, scaled up by the page (about 2.4 phone pixels per
   board pixel) and moved by the camera. Characters drawn on it could only stand on whole board pixels, so they
   moved in 2-3 phone-pixel jumps that never lined up with the camera's. They are drawn here instead: a screen-sized
   canvas at the phone's own resolution laid over the board, with the same camera, so they move one phone pixel at
   a time. The sprites, shadows and bubbles are the same art at the same size and place as before: sprites are
   sampled straight from the sheets (no smoothing, as before), and each bubble is drawn at board resolution once and
   scaled up, so it keeps the same blocky look. */
var actorCv=null, actx=null, DPR=1, VX=0, VY=0, actorDirty=[];
function makeActorLayer(){
  actorCv=document.createElement("canvas"); actorCv.id="actors"; actorCv.setAttribute("aria-hidden","true");
  actorCv.style.cssText="position:fixed;left:0;top:0;z-index:1;pointer-events:none";
  view.parentNode.insertBefore(actorCv, view.nextSibling);
  if(storeHidden) actorCv.style.visibility="hidden";
  actx=actorCv.getContext("2d");
}
function sizeActorLayer(){
  if(!actorCv) return;
  var vw=window.innerWidth||390, vh=window.innerHeight||780;
  DPR=Math.min(3, window.devicePixelRatio||1);
  actorCv.width=Math.round(vw*DPR); actorCv.height=Math.round(vh*DPR);
  actorCv.style.width=vw+"px"; actorCv.style.height=vh+"px";
  actorDirty.length=0;
}
function drawActors(){
  if(!actx) return;
  var g=actx;
  // wipe only what was drawn last frame (cheaper than clearing the whole phone-resolution layer)
  g.setTransform(1,0,0,1,0,0);
  for(var i=0;i<actorDirty.length;i++){ var r=actorDirty[i]; g.clearRect(r[0]-2,r[1]-2,r[2]+4,r[3]+4); }
  actorDirty.length=0;
  if(!(S.mode==="play"||S.mode==="end") || !player) return;
  g.imageSmoothingEnabled=false;
  var two=!S.bullyOutside && bully, pFirst=!two || rpos(player).y<=rpos(bully).y;   // the one higher up the screen first
  if(store3dOn()){}   // 3D store: the people are drawn in 3D; this layer keeps only the bubbles
  else if(pFirst){ drawSheet(g,player,false); if(two) drawSheet(g,bully,true); }
  else { drawSheet(g,bully,true); drawSheet(g,player,false); }
  for(var b2=0;b2<bubbles.length;b2++) drawBubble(g,bubbles[b2]);
}
// board px -> this layer's device px
function toDevX(x){ return DPR*(VX+x*scale); }
function toDevY(y){ return DPR*(VY+y*scale); }
function markDirty(x,y,w,h){ actorDirty.push([Math.floor(x),Math.floor(y),Math.ceil(w)+1,Math.ceil(h)+1]); }
var bubbleCv=null;
function drawBubble(g,bb){
  var al=Math.min(1,bb.ttl/0.25);
  if(!bb.img){
    // rendered once at board resolution exactly as it used to be drawn on the board, then scaled up like the board is
    if(!bubbleCv) bubbleCv=document.createElement("canvas").getContext("2d");
    bubbleCv.font="bold 22px 'KCTW Pixel',ui-monospace,monospace";
    var tw=Math.ceil(bubbleCv.measureText(bb.text).width+16);
    var c=document.createElement("canvas"); c.width=tw; c.height=32;
    var cg=c.getContext("2d"); cg.font="bold 22px 'KCTW Pixel',ui-monospace,monospace";
    cg.fillStyle="#FFFFFF"; cg.fillRect(0,0,tw,32); cg.fillStyle=PAL.navy; cg.fillText(bb.text,8,24);
    bb.img=c; bb.w=tw;
  }
  var by=bb.y-((bb.rise>=0? bb.rise : 1-bb.ttl/bb.max)*14), sc=bb.sc;
  // same box as before: (bb.x - w/2, by - 24) to w x 32, scaled by sc about (bb.x, by - 8)
  var x0=bb.x+(-bb.w/2)*sc, y0=(by-8)+(-16)*sc, k=DPR*scale;
  var dx=Math.round(toDevX(x0)), dy=Math.round(toDevY(y0)), dw=Math.round(bb.w*sc*k), dh=Math.round(32*sc*k);
  if(dw<1||dh<1) return;
  g.globalAlpha=al; g.drawImage(bb.img,0,0,bb.w,32,dx,dy,dw,dh); g.globalAlpha=1;
  markDirty(dx,dy,dw,dh);
}

/* ---------- the 3D store (the default; ?store=2d keeps the painted board) ----------
   The store run is drawn in real-time 3D (public/store3d/: the same shelves, items, PAY spots and walls,
   built on the layout of this board) on a WebGL canvas UNDER the board canvas. Nothing about the game changes: the same 1/120 s steps,
   collision mask, bully, scoring, PADS, items and leaderboard payload; the 3D scene is only told each frame where everyone is
   (store3dFrame). The board canvas then draws only what sits on top of the store: the header band, the score, the EBT LIST panel and
   the live item's name (draw3DOverlay); the actor layer draws only the bubbles. The 3D code and files are fetched during the drive
   (fetchStore3D) and built during the store how-to-play (buildStore3D); a run uses it only if it was READY when START RUN was tapped, so
   START never waits for it. Anything failing (no WebGL, a file, a lost GL context) leaves the painted board, exactly as without the switch. */
var S3={state:"",st:null,cv:null,use:false,files:null,lk:0,lw:0,a:{},err:null,ms:{}};
var S3_HEAD=64, S3_LIST=[8,100,98,278];   // the board's header band (rows 0..S3_HEAD) and the EBT LIST panel box, drawn over the 3D store
var FACE_YAW3={U:Math.PI,D:0,L:-Math.PI/2,R:Math.PI/2};
// The 3D store is what every player gets. ?store=2d (or painted / off / 0) keeps the painted board; ?store=3d is the same 3D store with its
// loading result spelled out under START RUN (for checking a device). Any failure, or a build over the time limit, is the painted board.
function store3dWanted(){ return !/[?&]store=(2d|painted|off|0)\b/.test(location.search) && /^https?:$/.test(location.protocol); }
function store3dExplicit(){ return /[?&]store=3d\b/.test(location.search); }
function runMode(){ return S.mode==="play"||S.mode==="paused"||S.mode==="end"; }
function store3dOn(){ return S3.use && !!S3.st && runMode(); }
function fetchStore3D(){   // network only (code + layout): during the drive
  if(!store3dWanted()||S3.state) return;
  S3.state="fetching"; S3.ms.fetch0=performance.now();
  // Loading three.js makes objects (and draws from Math.random for their ids) as its code runs. The drive has usually loaded it
  // already; when it hasn't (no drive), that first run of its code is answered by a private generator, so the store's shared
  // Math.random (the item order, the bully's spawn) is the same with or without the 3D store. Not while the drive runs: its
  // traffic draws from the shared one, as it always has.
  var unguard=S.mode==="drive"? function(){} : store3dGuard();
  S3.files=Promise.all([import("./store3d/store3d.js"), fetch("./store3d/layout.json").then(function(r){ if(!r.ok) throw new Error("layout.json "+r.status); return r.json(); }),
    // the floor's lamp shadows, worked out ahead of time (store3d/lampbake.js); optional: without it the build works them out itself
    fetch("./store3d/lampvis.json").then(function(r){ return r.ok? r.json() : null; }).catch(function(){ return null; })]);
  S3.files.then(function(){ unguard(); S3.ms.fetched=performance.now(); }, function(e){ unguard(); store3dFail(e); });
}
function store3dGuard(){   // until the returned function is called: calls to Math.random from /drive/ or /store3d/ code get a private generator
  var real=Math.random, s=0x3d5eed;
  var iso=function(){ s|=0; s=(s+0x6D2B79F5)|0; var t=Math.imul(s^(s>>>15),1|s); t=(t+Math.imul(t^(t>>>7),61|t))^t; return ((t^(t>>>14))>>>0)/4294967296; };
  var g=function(){ var st=(new Error().stack||"").split("\n").slice(2).join("\n"); return /\/(store3d|drive)\//.test(st)? iso() : real.call(Math); };
  Math.random=g; return function(){ if(Math.random===g) Math.random=real; };
}
/* Arrived: once the drive's arrival camera has swung down to the storefronts it holds still for ~1.5 s, then the drive fades out; that and the
   store's how-to-play are time the player spends looking, so the 3D store starts building then (Dec 9 2026: "lightning fast") and is usually
   ready when START RUN can be tapped. Not at the park itself: the build's longest pieces (up to ~1 s on a phone) would stutter the camera swing.
   (The drive is still running: store3d.js's random guard leaves the drive's own draws on the shared stream.) */
window.addEventListener("drive:arrived",function(){ S3.arrived=true; if(store3dWanted() && (!S3.state || S3.state==="fetching")) buildStore3D(0); });
// the store's shaders and first frame go on the GPU only once the drive is over (its how-to-play or a run is up and the drive has handed its GPU memory back)
function store3dGpuOk(){ return (S.mode==="how" || runMode()) && !window.__drive; }
function buildStore3D(delay){   // the build (geometry, textures, the people, shaders): during the store how-to-play
  fetchStore3D(); if(S3.state!=="fetching") return;
  S3.state="waiting";
  setTimeout(function(){
    if(S3.state!=="waiting") return; S3.state="building"; S3.ms.build0=performance.now();
    S3.files.then(function(a){
      if(S3.state!=="building") return;
      var cv=document.createElement("canvas"); cv.id="store3d"; cv.setAttribute("aria-hidden","true");
      cv.style.cssText="position:fixed;left:0;top:0;z-index:0;pointer-events:none;visibility:hidden";
      document.body.insertBefore(cv, view); S3.cv=cv;
      cv.addEventListener("webglcontextlost",function(e){ e.preventDefault(); if(boardImg) board=boardImg; store3dFail(new Error("WebGL context lost")); store3dAgain(); });
      var coarse=typeof matchMedia==="function" && matchMedia("(pointer: coarse)").matches;
      var st=new a[0].Store3D(cv,{layout:a[1], mobile:coarse, lampVis:a[2], hold:function(){ return S.mode==="drive" && !S3.arrived; }});   // (started on the title: it waits out the drive until the arrival shot)
      return st.init().then(function(){
        if(S3.state!=="building") return;
        st.resize(window.innerWidth||390, window.innerHeight||780);
        // the hidden warm-up frame shows the whole store, as the run's first frame does (the intro starts on the full view), so every
        // mesh and texture is on the GPU before START
        var vw=window.innerWidth||390, vh=window.innerHeight||780;
        st.setView({scale:fitScale,tx:(vw-IW*fitScale)/2,ty:(vh-IH*fitScale)/2}); S3.ms.built=performance.now(); titleReady();
        // every shader compiled before the run (in parallel where the browser can), then one hidden frame. These put the store on the GPU, so
        // when the build started under the drive's arrival shot they wait for the drive to be gone (it hands its GPU memory back as it ends):
        // the phone never holds both scenes on the GPU at once
        var driveGone=new Promise(function(ok){ (function chk(){ if(store3dGpuOk() || S3.state!=="building") ok(); else setTimeout(chk,100); })(); });
        return driveGone.then(function(){ if(S3.state!=="building") return;
          return (st.renderer.compileAsync? st.renderer.compileAsync(st.scene,st.camera) : Promise.resolve()); }).then(function(){
          if(S3.state!=="building") return;
          S3.ms.compiled=performance.now(); st.render(0,MOTION,0);
          S3.st=st; S3.state="ready"; S3.ms.ready=performance.now();
        });
      });
    }).catch(store3dFail);
  }, delay||0);
}
// START RUN waits for the 3D store instead of quietly starting the painted one: the button reads LOADING STORE while it builds (at most
// S3_WAIT_MS, then the painted store). With ?store=3d the wait is longer and the result, or the reason it failed, is written under the button.
var S3_WAIT_MS=25000, S3_WAIT_EXPLICIT_MS=60000;
function store3dPending(){ return store3dWanted() && S3.state!=="ready" && S3.state!=="failed" && S3.state!==""; }
function store3dGate(){
  if(!store3dWanted()) return;
  var b=el("btnStart"); if(!b) return;
  var ex=store3dExplicit(), note=el("s3note");
  if(ex && !note){ note=document.createElement("div"); note.id="s3note"; note.style.cssText="margin-top:10px;font:12px ui-monospace,Menlo,monospace;color:#9aa;text-align:center;max-width:300px;margin-left:auto;margin-right:auto"; b.parentNode.insertBefore(note,b.nextSibling); }
  if(S3.state==="ready"){ b.textContent="START RUN"; b.style.opacity=""; if(note) note.textContent="3D store ready"; }
  else if(S3.state==="failed"){ b.textContent="START RUN"; b.style.opacity=""; if(note) note.textContent="3D store could not load on this device, so this run uses the painted store. Reason: "+(S3.err||"unknown"); }
  else if(S3.state){ b.textContent="LOADING STORE"; b.style.opacity="0.55"; if(note) note.textContent=""; }
  if(S3.state!=="ready" && S3.state!=="failed"){
    if(!S3.gate0) S3.gate0=performance.now();
    var lim=ex?S3_WAIT_EXPLICIT_MS:S3_WAIT_MS;
    if(performance.now()-S3.gate0>lim){ store3dFail(new Error("took longer than "+Math.round(lim/1000)+" seconds (stopped at: "+S3.state+")")); }   // never leaves START stuck
    setTimeout(store3dGate,200);
  }
}
// after a wipe: this run goes on in the painted store; the 3D one is built again, once, when no run is on, for the next run
function store3dAgain(){
  if(S3.again) return; S3.again=true; var idle=0;
  var t=setInterval(function(){
    idle=(S.mode==="play"||S.mode==="paused"||S.mode==="drive"||document.hidden)? 0 : idle+1;
    if(idle<5) return; clearInterval(t); if(S3.state!=="failed") return;
    S3.state=""; S3.err=""; S3.gate0=0; S3.a={}; buildStore3D(0);
  },1000);
}
function store3dFail(e){
  if(S3.state==="failed") return;
  setTimeout(titleReady,0);   // (the sign never waits on a store that will not come)
  try{ console.warn("3D store unavailable, the painted board is used:", e); }catch(x){}
  S3.state="failed"; S3.use=false; S3.err=String(e&&e.message||e);
  try{ if(S3.st) S3.st.renderer.dispose(); }catch(x){}
  S3.st=null; if(S3.cv&&S3.cv.parentNode) S3.cv.parentNode.removeChild(S3.cv); S3.cv=null;
}
// what the board canvas draws while the 3D store is under it: the header band, the score, the EBT LIST panel, the live item's name
function draw3DOverlay(g){
  g.clearRect(0,0,IW,IH);
  g.drawImage(board,0,0,IW,S3_HEAD,0,0,IW,S3_HEAD);
  g.drawImage(board,S3_LIST[0],S3_LIST[1],S3_LIST[2],S3_LIST[3],S3_LIST[0],S3_LIST[1],S3_LIST[2],S3_LIST[3]);
  g.font="bold 30px 'KCTW Pixel',ui-monospace,Menlo,monospace"; g.fillStyle=PAL.gold;
  g.fillText(String(shownScore()).padStart(4,"0"), 118, 42);
  drawList(g);
  var it2=currentItem();
  if(it2 && S.curPos){
    if(S.activeIdx!==REVEAL.idx){ REVEAL.idx=S.activeIdx; if(MOTION){ REVEAL.k=0; GS.killTweensOf(REVEAL); GS.to(REVEAL,{k:1,duration:0.5,ease:"back.out(2.2)"}); } else REVEAL.k=1; }
    var cx=S.curPos.x, rk=REVEAL.k, top=S3.st.itemTop(it2.id,S.t,MOTION)*48*rk, ty=S.curPos.y-top-14;
    if(rk!==1){ g.save(); g.translate(cx,S.curPos.y); g.scale(rk,rk); g.translate(-cx,-S.curPos.y); ty=S.curPos.y-top/Math.max(rk,0.01)-14; }
    g.font="bold 17px 'KCTW Pixel',ui-monospace,monospace"; g.fillStyle="#FFFFFF"; g.strokeStyle=PAL.navy; g.lineWidth=4;
    var tw=g.measureText(it2.id).width; g.strokeText(it2.id,cx-tw/2,ty); g.fillText(it2.id,cx-tw/2,ty);
    if(rk!==1) g.restore();
  }
}
// one person in 3D: where the game draws them this frame (rpos), facing (turned smoothly to the game's U/D/L/R), walking by how far they went
function actor3d(which,e,dt){
  var r=rpos(e), x=r.x, y=r.y, A=S3.a[which];
  if(!A) A=S3.a[which]={yaw:FACE_YAW3[e.face]||0,mv:0};
  var d=(FACE_YAW3[e.face]||0)-A.yaw; d=Math.atan2(Math.sin(d),Math.cos(d));
  A.yaw+=d*(dt>0? 1-Math.exp(-dt/0.07) : 1);
  A.mv+=(((e.moved||0)>0.05?1:0)-A.mv)*(dt>0? 1-Math.exp(-dt/0.08) : 1);
  var sp=Math.min(1,Math.hypot(e.vx||0,e.vy||0)/PSPEED), a3=S3.st.actors[which];
  S3.st.setActor(which,x,y,A.yaw,A.mv,(e.anim||0)*60/STRIDE*(a3?a3.dur:1),sp);
}
function store3dFrame(dt,force){
  if(S3.hold && !force) return;   // tests: only __csd.step draws (software GL can't keep up with every frame)
  var on=store3dOn() && !storeHidden;
  if(S3.cv){ var vis=on?"visible":"hidden"; if(S3.cv.style.visibility!==vis) S3.cv.style.visibility=vis; }
  if(!on){ S3.pausedDrawn=false; return; }
  if(S.mode==="paused"){ if(S3.pausedDrawn) return; S3.pausedDrawn=true; } else S3.pausedDrawn=false;   // paused: one frame, then nothing
  var st=S3.st;
  // the easing below runs on the game's own clock (S.t), so it is the same however the frames fall (and in __csd.step)
  dt=S3.lastT==null? 0 : Math.max(0,Math.min(0.1,S.t-S3.lastT)); S3.lastT=S.t;
  st.setView({scale:scale,tx:VX,ty:VY});
  if(player) actor3d("player",player,dt); else st.hideActor("player");
  if(bully && !S.bullyOutside) actor3d("bully",bully,dt); else st.hideActor("bully");
  var it=currentItem(); st.setItems(it&&S.curPos? it.id : null, S.curPos); st.setItemScale(REVEAL.k);
  st.setHighlight(it&&it.shelf? it.shelf : null, it? strobe(S.t) : 0);
  st.setPay(S.nGot===ITEMS.length);
  // the lunge cue: eased in and out (about 0.1 s each way), steady while he winds up
  var wind=!!(bully && bully.lunge && bully.lunge.phase==="wind" && !S.bullyOutside);
  S3.lk+=((wind?1:0)-S3.lk)*(dt>0? 1-Math.exp(-dt/0.05) : 1);
  if(wind) S3.lw=1-Math.max(0,bully.lunge.t)/LUNGE_WIND;
  if(bully){ var rb=rpos(bully); st.setLunge(rb.x,rb.y,S3.lk,S3.lw||0); } else st.setLunge(0,0,0,0);
  st.render(0,MOTION,S.t);
}
/* ---------- audio ---------- */
var AC=null, musicTimer=null, mStep=0;
function ac(){ if(!AC){ AC=new (window.AudioContext||window.webkitAudioContext)(); } return AC; }
function tone(f0,f1,dur,type,gain,when){
  if(S.muted) return;
  try{
    var a=ac(),o=a.createOscillator(),g=a.createGain(),t0=a.currentTime+(when||0);
    o.type=type||"square"; o.frequency.setValueAtTime(f0,t0);
    if(f1) o.frequency.exponentialRampToValueAtTime(Math.max(1,f1),t0+dur);
    g.gain.setValueAtTime(gain||0.08,t0);
    g.gain.exponentialRampToValueAtTime(0.0001,t0+dur);
    o.connect(g); g.connect(a.destination); o.start(t0); o.stop(t0+dur+0.02);
  }catch(e){}
}
var sfx={
  pick:function(){ tone(880,1320,0.1,"square",0.08); },
  alert:function(){ tone(220,440,0.18,"sawtooth",0.1); tone(220,440,0.18,"sawtooth",0.08,0.2); },
  register:function(){ tone(1200,0,0.06,"square",0.09); tone(1600,0,0.1,"square",0.09,0.08); },
  death:function(){ tone(500,55,0.85,"sawtooth",0.1); },
  win:function(){ [0,4,7,12,16].forEach(function(s,i){ tone(392*Math.pow(2,s/12),0,0.12,"square",0.08,i*0.09); }); },
  start:function(){ tone(392,0,0.1,"square",0.06); tone(523,0,0.12,"square",0.06,0.12); },
  // the ending: a bright 8-bit victory fanfare (2.4 s: three quick notes and a held one, twice a step lower, then a held C chord
  // over a bass), the EXP-bar tick, and the bonus flourish. Levels sit at the other sfx's 0.05-0.09.
  fanfare:function(){
    var n=function(semi,t,d,g,type){ tone(523.25*Math.pow(2,semi/12),0,d,type||"square",g,t); };
    [[4,0],[4,0.1],[4,0.2]].forEach(function(a){ n(a[0],a[1],0.09,0.07); }); n(7,0.3,0.3,0.075);
    [[2,0.68],[2,0.78],[2,0.88]].forEach(function(a){ n(a[0],a[1],0.09,0.07); }); n(5,0.98,0.3,0.075);
    n(12,1.34,1.0,0.07); n(0,1.34,1.0,0.045); n(4,1.34,1.0,0.045); n(7,1.34,1.0,0.045);
    tone(65.4,0,0.28,"triangle",0.12,0); tone(87.3,0,0.28,"triangle",0.12,0.68); tone(65.4,0,1.0,"triangle",0.13,1.34);
  },
  tick:function(k){ tone(900+700*(k||0),0,0.035,"square",0.045); },
  bonus:function(){ [0,4,7,12,16].forEach(function(st,i){ tone(659*Math.pow(2,st/12),0,0.1,"square",0.07,i*0.07); }); tone(329,0,0.4,"triangle",0.1,0); },
  spot:function(){ tone(660,990,0.08,"square",0.09); tone(990,0,0.1,"square",0.07,0.09); },          // "!" he sees you
  windup:function(){ tone(110,330,LUNGE_WIND,"sawtooth",0.09); },                                     // he tenses
  lunge:function(){ tone(260,70,0.3,"sawtooth",0.12); tone(80,40,0.25,"triangle",0.15); },           // the dash
  beat:function(k){ tone(62,40,0.09,"sine",0.18*k); tone(58,36,0.09,"sine",0.14*k,0.14); },          // heartbeat, near him
  door:function(){ tone(196,98,0.4,"square",0.08); tone(130,65,0.5,"sawtooth",0.07,0.12); }          // he barges in
};
var BASS=[0,0,3,5,0,0,7,5], BASS_HOT=[12,10,8,7,12,10,7,5], ROOT=98;
function startMusic(){
  if(musicTimer) return;
  musicTimer=setInterval(function(){
    if(S.mode!=="play") return;
    var hot = bully && player && Math.hypot(player.x-bully.x,player.y-bully.y)<280 && S.active && !S.bullyOutside;
    // he is on you: a low pulse in the hand, throttled so it reads as tension
    // rather than a buzz. Deliberately outside the mute check.
    if(hot && Math.hypot(player.x-bully.x,player.y-bully.y)<190) haptic(HAP.near,620);
    if(S.muted) return;
    // and a heartbeat that speeds up and gets louder the closer he is
    if(hot){ var hd=Math.hypot(player.x-bully.x,player.y-bully.y), every=hd<120?3:hd<200?4:6; if(mStep%every===0) sfx.beat(Math.min(1,(300-hd)/200)); }
    var pat=hot?BASS_HOT:BASS, st=pat[mStep%pat.length];
    tone(ROOT*Math.pow(2,st/12),0,hot?0.09:0.12,"triangle",0.05);
    if(mStep%4===0) tone(ROOT*2*Math.pow(2,st/12),0,0.05,"square",0.02);
    mStep++;
  },170);
}

/* ---------- leaderboard ---------- */
var localLB=[], LETTERS="ABCDEFGHIJKLMNOPQRSTUVWXYZ", initials=["E","B","T"];
function cycleInit(slot,delta){
  var i=(LETTERS.indexOf(initials[slot])+delta+26)%26;
  initials[slot]=LETTERS[i]; el("init"+slot).textContent=initials[slot];
}
function renderBoard(rows,mine,note){
  // built with textContent (never innerHTML): rows can come from the network
  var list=el("lbList");
  function row(a,b,me){
    var li=document.createElement("li"), s1=document.createElement("span"), s2=document.createElement("span");
    if(me) li.className="me";
    s1.textContent=a; s2.textContent=b; li.appendChild(s1); li.appendChild(s2); return li;
  }
  list.textContent="";
  rows.slice(0,10).forEach(function(r,i){
    var me=!!(mine&&r.initials===mine.initials&&r.score===mine.score);
    list.appendChild(row((i+1)+". "+String(r.initials),String(r.score).padStart(6,"0"),me));
  });
  if(!list.children.length) list.appendChild(row("NO SCORES YET","------",false));
  el("lbNote").textContent=note||"";
  if(MOTION) GS.from(el("lbList").children,{x:-16,opacity:0,duration:0.3,stagger:0.05,ease:"power2.out",clearProps:"transform,opacity"});
}
function submitScore(){
  var entry={initials:initials.join(""),score:S.score};
  var d=S.drive||{};
  var body={v:3,name:entry.initials,score:S.score,items:S.nGot,run_seconds:S.runSecs||0,won:!!S.won,
    items_points:S.itemPts||0,beat_out:!!(S.won&&S.beatOut),no_catch:!!(S.won&&S.noCatch),
    drive:{bonus:d.bonus||0,time_left:Math.round((d.timeLeft||0)*100)/100,tokens:d.tokens||0,near_misses:d.nearMisses||0}};
  el("submitRow").style.display="none";
  el("lbNote").textContent="SAVING\u2026";
  function offline(){
    localLB.push(entry); localLB.sort(function(a,b){return b.score-a.score;});
    renderBoard(localLB,entry,"OFFLINE. SAVED ON THIS DEVICE ONLY");
  }
  // the server answered "no" (a 4xx: the score failed its checks, or too many tries): that is not being offline
  function rejected(status,j){
    try{ console.warn("score not accepted",status,j&&j.error); }catch(e){}
    if(status===429){ el("submitRow").style.display=""; el("lbNote").textContent="TOO MANY TRIES. TRY AGAIN IN A MINUTE"; }
    else renderBoard(localLB,null,"SCORE NOT ACCEPTED. NOT SAVED");
  }
  fetch(API_BASE+"/api/scores",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})
    .then(function(r){ return r.json().catch(function(){return null;}).then(function(j){
      if(!r.ok && r.status>=400 && r.status<500){ rejected(r.status,j); return null; }
      if(!r.ok || !j) throw j;
      return j;
    }); })
    .then(function(res){
      if(!res) return;
      return fetch(API_BASE+"/api/scores?limit=10").then(function(r){return r.json();}).then(function(top){
        var rows=(top.scores||[]).map(function(x){return {initials:String(x.name),score:Number(x.score)};});
        var inTop=rows.some(function(x){return x.initials===entry.initials&&x.score===entry.score;});
        renderBoard(rows,entry,"YOU RANKED #"+res.rank+(inTop?"":". TOP 10 SHOWN"));
      });
    })
    .catch(offline);
}

/* ---------- boot / loop ---------- */
function el(id){ return document.getElementById(id); }
/* keyboard focus: move it into a screen when it opens and back to the opener when it closes, but only if the last
   input was a key, so mouse and touch players see nothing change */
var KBD=false;
document.addEventListener("keydown",function(){ KBD=true; },true);
document.addEventListener("pointerdown",function(){ KBD=false; },true);
function focusIn(o,id){
  if(!KBD||id==="ovPause") return;   // (pause resumes on any tap; its first button leaves the run, so Enter must not land on it)
  var bs=o.querySelectorAll("button");
  for(var i=0;i<bs.length;i++){ if(bs[i].offsetParent!==null){ try{ bs[i].focus({preventScroll:true}); }catch(e){} return; } }
}
function show(id,contentDelay,from){   // from: the button that opened it (the panel grows out of it and closes back into it)
  var o=el(id);
  if(o.classList.contains("on")&&!o._leaving) return;   // already up (a fade-out in progress is turned back around)
  var turned=o._leaving; o._from=from||null;
  o._leaving=false; o.classList.remove("ready"); o.classList.add("on"); overlayIn(o,contentDelay,from,turned);
  focusIn(o,id);
  if(id==="ovTitle") TitleScene.start({intro:true,sprites:{player:playerImg,bully:bullyImg}});   // (intro only plays the first time)
}
function hide(id){
  var o=el(id);
  if(!o.classList.contains("on")||o._leaving) return;
  var back=KBD&&o.contains(document.activeElement)?o._from:null;
  if(MOTION) overlayOut(o); else { o.classList.remove("on"); cineFree(o); }
  if(back){ try{ back.focus({preventScroll:true}); }catch(e){} }
}
/* Follow camera. The board used to be shrunk to fit the whole store on screen, which made everyone tiny on a
   phone. Now it's shown bigger (about 1.8x on a phone, never below fit-to-screen) and scrolls to keep the player
   centred, clamped at the store's walls. The canvas stays full resolution and is only moved/scaled by CSS, so the
   pixel art stays crisp and nothing in the game's own coordinates changes. The score and the EBT LIST are mirrored into a small HUD
   so they're always readable. */
var cam={x:0,y:0,init:false}, fitScale=1, zoomScale=1, sizedAt=0;
// entering the store: the whole layout first (INTRO_SHOW s), then the camera zooms in on you (INTRO_ZOOM s),
// and the run starts once it has (update() holds everyone still until then)
var INTRO_SHOW=1.6, INTRO_ZOOM=1.0;
function fit(){
  var vw=window.innerWidth||390, vh=window.innerHeight||780;
  fitScale=Math.min(vw/IW, vh/IH);
  zoomScale=Math.max(fitScale, Math.min(0.8, vw/480));
  sizeActorLayer();
  if(S3.st) S3.st.resize(vw,vh);
  cam.init=false; placeView(0);
}
function placeView(dt){
  if(!view) return;
  // how zoomed: full store on the menus and during the intro's first beat, easing into the follow zoom
  var z=0;
  if(S.mode==="play"||S.mode==="paused"||S.mode==="end"){
    var it=S.intro||0;
    if(it<=0) z=1; else if(it<INTRO_ZOOM){ var k=1-it/INTRO_ZOOM; z=k*k*(3-2*k); }
  }
  scale=fitScale+(zoomScale-fitScale)*z;
  if(Math.abs(scale-sizedAt)>1e-4){ sizedAt=scale; view.style.width=(IW*scale)+"px"; view.style.height=(IH*scale)+"px"; }
  var vw=window.innerWidth||390, vh=window.innerHeight||780, W=IW*scale, H=IH*scale;
  // follows where the player is DRAWN this frame (between steps), so he sits still on screen while the store scrolls
  var rp=player?rpos(player):null, fx=rp?rp.x:IW/2, fy=rp?rp.y:IH/2;
  // target: player centred (a touch below centre, so you see more of what's ahead), clamped to the board
  var tx=W<=vw ? (vw-W)/2 : Math.min(0, Math.max(vw-W, vw/2-fx*scale));
  var ty=H<=vh ? (vh-H)/2 : Math.min(0, Math.max(vh-H, vh*0.52-fy*scale));
  if(!cam.init||!dt||(S.intro||0)>0){ cam.x=tx; cam.y=ty; cam.init=true; }   // (the intro zoom is exact, no lag)
  else { var k=1-Math.exp(-8*dt); cam.x+=(tx-cam.x)*k; cam.y+=(ty-cam.y)*k; }   // same follow as before, any frame rate
  // Shake: it used to jump to a new random offset every frame (a buzz, harsher the higher the frame rate). Now it
  // sways on two quick mixed sine waves at the same size and the same fast fade.
  var sx=0, sy=0;
  SHAKE.t+=dt||0;
  if(SHAKE.a>0.2 && S.mode==="play"){
    var st=SHAKE.t;
    sx=SHAKE.a*(0.6*Math.sin(st*57)+0.4*Math.sin(st*89+2.1)); sy=SHAKE.a*(0.6*Math.sin(st*63+1.2)+0.4*Math.sin(st*81+4.0));
  }
  SHAKE.a=Math.max(0,SHAKE.a-(dt||0)*22);
  // moved in whole PHONE pixels (it was whole CSS pixels: 3 phone pixels a step on most phones), which keeps the
  // board's pixels crisp and the scroll fine-grained; the actor layer uses the same numbers (VX/VY)
  var dpr=DPR||1;
  VX=Math.round((cam.x+sx)*dpr)/dpr; VY=Math.round((cam.y+sy)*dpr)/dpr;
  var tr="translate("+VX+"px,"+VY+"px)";
  if(tr!==view._tr){ view._tr=tr; view.style.transform=tr; }
  drawListHud(); drawThreat(dt||0);
}
// the screen kicks when he lunges or nearly gets you (px of shake, decays fast)
var SHAKE={a:0,t:0};
function shakeView(px){ if(MOTION) SHAKE.a=Math.max(SHAKE.a,px); }
/* Threat on screen: the edges glow red as he closes in on you (only while he's hunting and you're in his sight or
   within 200 px), and while he's still outside after the race, a pill at the top counts down to when he walks in. */
var threatEl=null, outsideEl=null, arrowEl=null, announceEl=null, threatK=0;
// a big line across the screen for a moment (he walked in), whatever the camera is looking at
function announce(text){
  if(!announceEl) return;
  announceEl.textContent=text;
  if(MOTION){ GS.killTweensOf(announceEl); GS.timeline().fromTo(announceEl,{opacity:0,scale:1.6},{opacity:1,scale:1,duration:0.35,ease:"back.out(2.4)"}).to(announceEl,{opacity:0,duration:0.4,delay:1.2}); }
  else { announceEl.style.opacity="1"; setTimeout(function(){ announceEl.style.opacity="0"; },1600); }
}
function drawThreat(dt){
  if(!threatEl){
    threatEl=document.createElement("div"); threatEl.setAttribute("aria-hidden","true");
    threatEl.style.cssText="position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;background:radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(200,20,30,.55) 100%)";
    document.body.appendChild(threatEl);
    outsideEl=document.createElement("div"); outsideEl.setAttribute("aria-hidden","true");
    outsideEl.style.cssText="position:fixed;top:max(10px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);z-index:5;display:none;align-items:center;gap:8px;padding:5px 12px 5px 5px;border-radius:15px 11px 17px 10px;background:rgba(10,12,18,.82);border:2px solid #d62634;color:#fff;font:900 15px/1 ui-monospace,Menlo,monospace;letter-spacing:.04em;pointer-events:none;white-space:nowrap";
    // his head is the drive's race-bar icon (next to drive.js, wherever this copy loads the drive from)
    outsideEl.innerHTML='<i style="width:34px;height:34px;border-radius:50%;background:url('+DRIVE_URL.replace(/drive\.js$/,"heads.png")+') 100% 0/200% 100% no-repeat"></i><span></span>';
    document.body.appendChild(outsideEl);
    arrowEl=document.createElement("div"); arrowEl.setAttribute("aria-hidden","true");
    arrowEl.style.cssText="position:fixed;left:0;top:0;width:48px;height:48px;z-index:5;display:none;pointer-events:none";
    arrowEl.innerHTML='<b style="position:absolute;inset:0;display:block"><i style="position:absolute;right:-9px;top:15px;width:0;height:0;border-top:9px solid transparent;border-bottom:9px solid transparent;border-left:13px solid #ff3040"></i></b>'
      +'<i style="position:absolute;inset:5px;border-radius:50%;border:3px solid #ff3040;background:url('+DRIVE_URL.replace(/drive\.js$/,"heads.png")+') 100% 0/200% 100% no-repeat;box-shadow:0 0 10px rgba(255,40,60,.7)"></i>';
    document.body.appendChild(arrowEl);
    announceEl=document.createElement("div"); announceEl.setAttribute("aria-hidden","true");
    announceEl.style.cssText="position:fixed;left:0;right:0;top:30%;z-index:6;text-align:center;pointer-events:none;font:900 34px/1.05 ui-monospace,Menlo,monospace;color:#ff3b47;text-shadow:0 3px 0 #000,0 0 18px rgba(0,0,0,.7);letter-spacing:.04em;opacity:0";
    document.body.appendChild(announceEl);
  }
  var k=0;
  if(S.mode==="play" && bully && player && S.active && !S.bullyOutside){
    var d=Math.hypot(player.x-bully.x,player.y-bully.y);
    k=Math.max(0,Math.min(1,(230-d)/170));
    if(bully.lunge) k=1;
  }
  threatK+=(k-threatK)*(1-Math.exp(-6*dt));
  var top=threatK<0.002? "0" : (threatK*(MOTION? 0.88+0.12*Math.sin(S.t*4.4) : 0.94)).toFixed(3);
  if(top!==threatEl._op){ threatEl._op=top; threatEl.style.opacity=top; }   // (no style write while it stays clear)
  // off screen while he's hunting you: a red arrow with his head on the edge of the screen, pointing at him
  var arrowOn=false;
  if(S.mode==="play" && bully && S.active && !S.bullyOutside && view){
    var rb=rpos(bully), vw=window.innerWidth||390, vh=window.innerHeight||780, bx=VX+rb.x*scale, by=VY+(rb.y-48)*scale, m=34;
    if(bx<-10||bx>vw+10||by<-10||by>vh+10){
      var cx=vw/2, cy=vh/2, dx=bx-cx, dy=by-cy, kx=dx? (vw/2-m)/Math.abs(dx) : 1e9, ky=dy? (vh/2-m-40)/Math.abs(dy) : 1e9, kk=Math.min(kx,ky);
      var ax=cx+dx*kk, ay=cy+dy*kk, ang=Math.atan2(dy,dx);
      arrowEl.style.transform="translate("+Math.round(ax-24)+"px,"+Math.round(ay-24)+"px)";
      arrowEl.firstElementChild.style.transform="rotate("+ang.toFixed(3)+"rad)";
      var dd=Math.hypot(player.x-bully.x,player.y-bully.y); arrowEl.style.opacity=(dd<420? 1 : 0.6).toString();
      arrowOn=true;
    }
  }
  var ad=arrowOn?"block":"none"; if(arrowEl.style.display!==ad) arrowEl.style.display=ad;
  var out=S.mode==="play" && S.bullyOutside;
  var od=out?"flex":"none"; if(outsideEl.style.display!==od) outsideEl.style.display=od;
  if(out){
    var left=Math.max(0,S.bullyIn-S.runT), txt=left>0? "HE’S COMING  "+Math.ceil(left)+"s" : "HE’S HERE!";
    var sp=outsideEl.lastElementChild; if(sp.textContent!==txt) sp.textContent=txt;
    if(left<4){ var bk=MOTION? 0.5+0.5*Math.sin(S.t*4.4) : 0.5; outsideEl.style.borderColor="rgb("+Math.round(214+41*bk)+","+Math.round(38+39*bk)+","+Math.round(52+25*bk)+")"; }   // a slow colour swell (0.7 a second), not a blink
    else outsideEl.style.borderColor="#d62634";
  }
}
var listHud=null;
function drawListHud(){
  if(!listHud){
    listHud=document.createElement("canvas"); listHud.id="listHud"; listHud.width=104; listHud.height=280;
    listHud.setAttribute("aria-hidden","true"); document.body.appendChild(listHud);
  }
  var zoomed=scale>fitScale*1.05 && S.mode!=="boot";
  if(zoomed && listHud.style.display!=="block" && MOTION) GS.fromTo(listHud,{opacity:0,x:-14},{opacity:1,x:0,duration:0.35,ease:"power2.out"});   // slides in as the camera zooms in
  var disp=zoomed?"block":"none"; if(listHud.style.display!==disp) listHud.style.display=disp;
  if(!zoomed){ listHud._key=""; return; }
  // only repainted when what it shows changes (it was copied off the board every frame)
  var key=shownScore()+"|"+S.activeIdx+"|"+S.nGot+"|"+(S.order?S.order.join(","):"");
  if(key===listHud._key) return;
  listHud._key=key;
  var g=listHud.getContext("2d"); g.imageSmoothingEnabled=false;
  g.fillStyle="#020204"; g.fillRect(0,0,104,280);
  g.font="bold 24px 'KCTW Pixel',ui-monospace,Menlo,monospace"; g.fillStyle=PAL.gold; g.textAlign="center";
  g.fillText(String(shownScore()).padStart(4,"0"), 52, 26); g.textAlign="left";                // the score (counting up)
  g.drawImage(view, 0,132,104,246, 0,34,104,246);   // the list panel, straight off the rendered board
}
var last=0;
// One fixed simulation step (STEP s; the test hook may pass other sizes). Each actor's position before the step is
// kept (ox/oy) so draw() can place him between the last two steps (see loop()).
function update(dt){
  if(player){ player.ox=player.x; player.oy=player.y; }
  if(bully){ bully.ox=bully.x; bully.oy=bully.y; }
  if(S.mode==="play"&&S.intro>0){ S.intro=Math.max(0,S.intro-dt); S.t+=dt; return; }   // the store reveal: nobody moves yet
  if(S.mode==="play"){
    S.t+=dt; S.runT+=dt;
    var v=inputVec();
    // the stick sets the speed you're heading for; your actual speed eases to it (quicker to stop than to start)
    // (a sharp change of direction, like a sidestep or a turn-back, takes half the time: dodging stays snappy)
    var tvx=v.x*PSPEED, tvy=v.y*PSPEED, tau=(tvx||tvy)?P_ACCEL_T:P_STOP_T;
    if((tvx||tvy) && (player.vx||player.vy)){
      var cs=(tvx*player.vx+tvy*player.vy)/(Math.hypot(tvx,tvy)*Math.hypot(player.vx,player.vy));
      if(cs<0.5) tau*=0.5;
    }
    var pk=1-Math.exp(-dt/tau);
    player.vx+=(tvx-player.vx)*pk; player.vy+=(tvy-player.vy)*pk;
    if(!tvx && !tvy && player.vx*player.vx+player.vy*player.vy<9){ player.vx=0; player.vy=0; }
    moveEntity(player,dt);
    var curIt=currentItem();
    if(curIt && S.curPos && Math.hypot(player.x-S.curPos.x,player.y-S.curPos.y)<PICK_R) collect(curIt);
    winCheck();
    if(S.bullyOutside){ if(S.runT>=S.bullyIn && S.mode==="play") bullyEnters(); }
    else if(!S.freezeBully) updateBully(dt);
    for(var b3=bubbles.length-1;b3>=0;b3--){ bubbles[b3].ttl-=dt; if(bubbles[b3].ttl<=0) bubbles.splice(b3,1); }
  } else {
    S.t+=dt;
    for(var b4=bubbles.length-1;b4>=0;b4--){ bubbles[b4].ttl-=dt; if(bubbles[b4].ttl<=0) bubbles.splice(b4,1); }
  }
}
/* The game used to move everyone by however long the last frame took (capped at 0.05 s) and draw them rounded to
   whole board pixels. On a phone, frame times wander (8, 16, 33 ms, the odd 50+), so each frame's step was a
   different size, and rounding made a steady walk alternate 4 and 5 px moves: the judder. Now: fixed STEP updates
   (catching up after a slow frame, up to MAX_FRAME), and the drawing places each actor ALPHA of the way between his
   last two steps, at whole device pixels on the actor layer (drawActors), so motion is even at any frame rate. */
var acc=0, ALPHA=1;
function loop(ts){
  requestAnimationFrame(loop);
  if(!last){ last=ts; acc=0; }
  var fdt=Math.min(MAX_FRAME,(ts-last)/1000); last=ts;
  acc+=fdt;
  var n=0;
  while(acc>=STEP && n<24){ update(STEP); acc-=STEP; n++; }
  if(n>=24) acc=0;
  ALPHA=Math.min(1,acc/STEP);
  if(S.mode!=="boot" && !storeHidden) draw();   // hidden under the drive and its how-to-play: nothing to draw
  placeView(fdt);
  if(!storeHidden) drawActors();
  if(S3.cv) store3dFrame(fdt);
}
// where an actor is drawn this frame: between his last two steps. (A big jump, like a continue putting you back at
// the door, is drawn at once rather than slid across the store.)
function rpos(e){
  var x=e.x, y=e.y;
  if(e.ox!==undefined && Math.abs(e.x-e.ox)<40 && Math.abs(e.y-e.oy)<40){ x=e.ox+(e.x-e.ox)*ALPHA; y=e.oy+(e.y-e.oy)*ALPHA; }
  RP.x=x; RP.y=y; return RP;
}
var RP={x:0,y:0};
function init(){
  // a held finger is gameplay: no long-press menu or text selection anywhere in the game (except text fields)
  ["contextmenu","selectstart"].forEach(function(ev){ document.addEventListener(ev,function(e){ if(!/^(INPUT|TEXTAREA)$/.test(e.target&&e.target.tagName)) e.preventDefault(); }); });
  view=el("view"); vctx=view.getContext("2d");
  view.width=IW; view.height=IH;
  makeActorLayer();
  var img=new Image();
  var boardReady=false;
  function tryStart(){
    if(!boardReady||!playerReady||!bullyReady||!itemsReady) return;
    // the title's dimmed backing is up at once under the loader (so the store never shows undimmed), the loader
    // fades off it, and only then do the card and TAP TO START rise (they used to rise through the fading LOADING)
    S.mode="title"; titleAt=performance.now();
    // the painted title's lettering is Sedgwick Ave Display (inlined, shell2.html): the assembly waits for it (about 1.5 s at most), under the loader
    titleFontReady(function(){
      if(MOTION){ titleAssemble(); return; }
      show("ovTitle",0); el("loading").style.display="none";
    });
  }
  img.onload=function(){
    boardImg=img; board=document.createElement("canvas"); board.width=IW; board.height=IH;
    board.getContext("2d").drawImage(img,0,0);
    buildMasks(board);
    var sp=snapToField(SPAWN_P.x,SPAWN_P.y); SPAWN_P=sp;
    var sb=snapToField(SPAWN_B.x,SPAWN_B.y); SPAWN_B=sb;
    ITEMS.forEach(function(it){ var s2=snapToField(it.x,it.y); it.sx=s2.x; it.sy=s2.y; });
    player={x:SPAWN_P.x,y:SPAWN_P.y,vx:0,vy:0,face:"U",anim:0};
    bully={x:SPAWN_B.x,y:SPAWN_B.y,vx:0,vy:0,face:"D",anim:0,repath:0,path:null,pi:0,taunt:2,wander:null};
    boardReady=true; tryStart();
  };
  img.src=BOARD_SRC;
  playerImg.onload=function(){ playerReady=true; tryStart(); };
  playerImg.src=PLAYER_SRC;
  bullyImg.onload=function(){ bullyReady=true; tryStart(); };
  bullyImg.src=BULLY_SRC;
  itemsImg.onload=function(){ itemsReady=true; tryStart(); };
  itemsImg.src=ITEMS_SRC;
  fit();
  window.addEventListener("resize",fit);
  setTimeout(fit,300); setTimeout(fit,1000);
  // TAP TO START -> the drive's how-to-play -> START DRIVE -> the drive -> at the store, the store's how-to-play
  // -> START RUN -> the run. With no drive (opened from disk, ?nodrive) it goes straight to the store's.
  el("btnTitle").addEventListener("click",function(){ if(TITLE.skipped){ TITLE.skipped=false; return; } if(!TITLE.done) return; storyEnd(true); titleIdleOff(); hide("ovTitle"); if(driveAvailable()){ storeView(false); show("ovDriveHow",0,el("btnTitle")); prepOnHow(); } else showStoreHow(null,el("btnTitle")); });
  el("btnDrive").addEventListener("click",function(){ sfx.start(); startWithDrive(); });
  el("btnStart").addEventListener("click",function(){ if(store3dPending()) return; sfx.start(); startStoreRun(); });   // (the button waits for the 3D store, store3dGate)
  springButtons();
  prefetchDrive();
  // repeat visits load the game's files from the phone (public/sw.js: each file kept under the hash of its content, so never a stale one); ?nosw to test without
  if("serviceWorker" in navigator && /^https?:$/.test(location.protocol) && !/[?&]nosw\b/.test(location.search)) navigator.serviceWorker.register("sw.js").catch(function(){});
  el("btnAgain").addEventListener("click",startRun);
  el("btnCredits").addEventListener("click",creditsIn);
  el("cAgain").addEventListener("click",startRun);
  el("cMenu").addEventListener("click",goMenu);
  el("ovWin").addEventListener("pointerdown",function(){ winTap(); });
  el("ovCredits").addEventListener("pointerdown",function(ev){ if(!(ev.target.closest&&ev.target.closest("button"))) creditsTap(); });
  el("btnContinue").addEventListener("click",useContinue);
  el("btnMenu").addEventListener("click",goMenu);
  el("btnPause").addEventListener("click",function(ev){ ev.stopPropagation(); togglePause(); });
  el("btnMenu2").addEventListener("click",function(ev){ ev.stopPropagation(); goMenu(); });
  el("btnSubmit").addEventListener("click",submitScore);
  // one delegated tick for every button: on press where vibration exists
  // (Android); on the tap itself on iPhone, where the switch tick needs a click
  document.addEventListener(HAPTICS?"pointerdown":"click",function(ev){
    var t=ev.target&&ev.target.closest&&ev.target.closest("button");
    if(t) haptic(HAP.tap);
  },{passive:true,capture:true});
  el("btnMute").addEventListener("click",function(){ S.muted=!S.muted; el("btnMute").textContent=S.muted?"\uE101":"\uE100";
    el("btnMute").setAttribute("aria-label",S.muted?"Unmute sound":"Mute sound"); });
  [0,1,2].forEach(function(s){
    el("up"+s).addEventListener("click",function(){cycleInit(s,1);});
    el("dn"+s).addEventListener("click",function(){cycleInit(s,-1);});
  });
  document.addEventListener("visibilitychange",function(){
    if(document.hidden&&S.mode==="play"){ S.mode="paused"; show("ovPause",0,el("btnPause")); }
  });
  el("ovPause").addEventListener("click",function(){ hide("ovPause"); if(S.mode==="paused"){S.mode="play"; last=0;} });
  bindTouch();
  // iPhone Safari pinch-zooms the page whatever the viewport tag says: a game screen never zooms (two fingers on the
  // store's drag area or a menu would otherwise scale the whole game and leave it off-centre)
  document.addEventListener("gesturestart",function(e){ e.preventDefault(); },{passive:false});
  // iPhone: since iOS 26.5 only a REAL tap on a switch's label plays the haptic (a scripted label.click() no longer
  // buzzes), so every button gets an invisible label + switch laid over it: your tap flips it and the phone ticks.
  if(!HAPTICS) Array.prototype.forEach.call(document.querySelectorAll("button"),function(b){
    var lb=document.createElement("label"), inp=document.createElement("input");
    lb.className="hapl"; lb.setAttribute("aria-hidden","true"); inp.type="checkbox"; inp.setAttribute("switch",""); inp.tabIndex=-1;
    inp.addEventListener("click",function(e){ e.stopPropagation(); });   // the label's own click is the one the button hears
    lb.appendChild(inp); b.appendChild(lb);
  });
  requestAnimationFrame(loop);
}
window.__csd={ get S(){return S;}, get player(){return player;}, get bully(){return bully;}, get items(){return ITEMS;},
  fieldAt:function(x,y){return fieldAt(x,y);}, boxFree:function(x,y){return boxFree(x,y);},
  path:function(){ var p=findPath(bully.x,bully.y,player.x,player.y); return p?p.length:-1; },
  step:function(dt,n){ n=n||1; for(var i=0;i<n;i++) update(dt); ALPHA=1; draw(); placeView(0); drawActors(); if(S3.cv) store3dFrame(0,true); },
  get store3d(){ return S3; },
  tp:function(x,y){ var s=snapToField(x,y); player.x=s.x; player.y=s.y; return [s.x,s.y]; },
  freeze:function(v){ S.freezeBully=!!v; },
  setInput:function(x,y){ S.testVec=(x===null)?null:{x:x,y:y}; },
  get mask(){ return MASKINFO; },
  arrive:function(r){ arrival=r; } };   // tests: what the drive hands over (so the store side of the race can be tested without driving)
if(document.readyState==="loading"){ document.addEventListener("DOMContentLoaded",init); } else { init(); }
