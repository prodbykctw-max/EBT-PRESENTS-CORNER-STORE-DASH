# Drive level: "Get to the Store"

A 70-second drive through real downtown Atlanta, seen from behind the car (rear third-person), where
◀ ▶ steer the car (hold to turn, let go and it straightens). It ends at the EBT Corner Store and hands straight off to the
store level. It lives in
the same game rather than as a separate app.

## Route (approved)

About 1.1 km of real streets, routed on OpenStreetMap data with one-ways respected:

**Luckie St → Auburn Ave (full length) → store**

The drive starts on Luckie St. The original Centennial Olympic Park start (1.5 km) was measured
too tight for 60 s. Speed-profile lap times with no traffic (grip-limited cornering plus
accel/brake passes over the route):

| Driver | Time from Centennial Olympic Park | Time from Luckie St |
| --- | --- | --- |
| Expert | 50 s | 34 s |
| Good | 60 s | 41 s |
| Casual | 71 s | 48 s |

With traffic, crashes and parking adding roughly 10–15 s, a good player finishes with a few seconds
spare and an expert banks about 20 s of bonus. The full-route autopilot in QA arrives with 23 s
left and no crashes.

Along the way you pass Apex Museum, Big Bethel AME, the John Lewis "Hero" mural, and the
underpass beneath the I-75/85 Downtown Connector. The hero row is fictional and stands on the **south side of Auburn Ave between Fort St and
Hilliard St**, facing north. Seen from the street, left to right, it runs in the intro's order:
Susie's Hair Care, Laundromat, EBT Corner Store, JJ's Fish & Chicken, then the **"FORT ST / AUBURN
AVE" corner sign kept from the intro**. The store is on JJ's left. You come out from under the
Connector and the row is right there.

**We never build over landmarks.** The north side of this block is the SCLC headquarters and the
Prince Hall Masonic Building, and Ebenezer Baptist and the King Center are just east. All of them stay
as they are, and the hero row only replaces an ordinary commercial lot (a credit union).
`blender_hero_row.py` prints every OSM lot it clears; check that list after any placement change.

The route is only the suggested line. The arrow points at the store, and the player can cut
through Edgewood Ave or side streets.

Map: `drive/route_v1.png`. To regenerate it, run `node drive/tools/route.mjs` and
`node drive/tools/routemap.mjs`.

## Game design: "Temple Run with cars"

You drive it: GAS and BRAKE set your speed, and ◀ ▶ steer the car across the road to get around what's in
your way (see Controls). Everything runs in route space (s = metres along the route, d = metres across it), so lanes,
obstacles and collisions line up exactly with what's painted on the road.

- **Road:** one continuous two-lane road is drawn along the whole route (unbroken double-yellow,
  white edges). Your lane is the right one, and on two-way stretches the left one carries oncoming
  traffic.
- **Obstacles** (hitting one costs speed; big hits also cost 1 s):
  - **Slow cars** (20–29 mph) in your lane. Pass them when the oncoming lane is clear.
  - **Oncoming traffic**: a car or a small platoon every 200–520 m of road (`50–130 m / TRAFFIC`; it was 50–130 m, about every 5–9 s). It is never spawned so that it meets you beside a blocker.
  - **Parked cars** at the curb.
  - **Construction:** a ROAD WORK sign 38 m ahead, a cone taper, cones along the lane line and a
    barricade. The right lane is closed.
  - **Panhandlers** working the lane line at the lights. **HORN** sends them back to the curb.
    Nobody gets hurt: if you clip one, he jumps clear and you just lose the moment.
- **Scenery** (can't be hit): a procedural crowd on both sidewalks (see below), cyclists along the
  curb, and city buses and cars on the cross streets, which wait at the intersections while you pass.
- **Streets at real width:** curb-to-curb is measured from OSM's mapped sidewalks every 10 m (10–14 m on
  Auburn). There are two travel lanes, plus a 2.4 m curbside parking lane each side where the width allows,
  with parked cars (~60 % full) clear of junctions, crosswalks, work zones and the P space. The P space is
  in the parking lane at the store.
- **Atlanta Streetcar** (`tram.js`): real OSM track (`railway=tram`) is set into the pavement as steel rails
  with flangeway grooves.
  - The car (a generic 3-section, ~25 m S70-class; no logos) runs **westbound on Auburn, toward the player
    in the oncoming lane**, as the real one does.
  - It dwells 7–10 s at the real MARTA platforms (shelters, with riders waiting) and stops for anything on
    its track, ringing its bell (synthesised) at the player.
  - Oncoming traffic queues behind it.
  - Each section sits on the track itself, so it bends through curves.
- **Traffic signals** (`signals.js`): every OSM-signalised intersection on the route (8) runs a real cycle.
  - Auburn green (20–27 s) → yellow 3 s → all-red 1 s → cross green (8–10 s) → yellow → all-red.
  - The corridor is a green wave at ~21 m/s: keep pace and you mostly meet greens; get held up and you meet
    reds.
  - Our direction, oncoming traffic and the streetcar stop at their stop lines (at the edge of the
    junction/crosswalk zone). On yellow they only stop if they comfortably can.
  - Cross traffic moves on its own green, and a vehicle already in the junction clears it.
  - The mast lamps really light (lit lamp plus glow, dark others). A HUD light on the left shows the next
    signal and its distance, since lamps are small from overhead.
  - Running a red means meeting cross traffic.
- **Work zones** run alternating one-lane traffic (see "The work-zone flagger" below): one direction goes at a time, the
  other waits at its end of the cones, and the turn changes when the cars on the road have cleared.
- **Crowd** (`crowd.js`): one parametric low-poly person (~200 tris), drawn as a single InstancedMesh.
  - **Variety:** each person has their own height, build, skin tone, top, bottoms, and hair, cap,
    locs, backpack or hood.
  - **Animation:** the walk cycle (legs and arms swinging, a bob on each step) runs in the vertex
    shader, with no skeletons. Colours come from palette indices, keeping the draw within WebGL's
    16-attribute limit.
  - **Density:** the whole route is populated from the start, one person per ~5 m of sidewalk
    (6.5 m on phones).
  - **Groups:** they walk in groups of 1–3, talk in circles, wait at bus shelters, and hang out at
    the corner store. Some check their phones.
  - **Sidewalk band:** they keep between the curb or roadway and the building line, step round
    trees, lamps, benches and shelters (single file if they must), and keep right for oncoming groups.
  - **The corral** (`corral.js`, built once at load, read through `crowd.bandAt` / `limits` / `reach` / `pin`): for every 0.5 m of
    each side, `[lo, hi]` = where a body may be. `hi` is the real distance to the nearest wall (the buildings' wall segments, and
    the hand-built row's meshes sliced at body height), minus 0.45 m (arms reach ~0.38). Where another road runs along the
    pavement the cells it covers are cut out (a street that merely crosses it is a *mouth*: people cross it straight, nobody stands
    or waits there). Where a wall leaves no room for a body, groups (and dogs, `World.relocateDogs`) placed there are moved along the route to the nearest place that
    has room (never removed) and walking groups turn back at its mouth; a body that still ends up in such a column is held on the street's own edge (`hw - 0.25`), never in the wall. The hero row's standing room starts at the curb's inner edge (its slab lies under the road up to `hw`). A walking group waits at the edge of a side street's mouth, 6 s at most, while a moving vehicle is driving through it (`crowd.mouthBusy`); the cars themselves are untouched. Cyclists ride the bike lane 0.55 m past the curb line and turn back where the walls leave no room for that (`World.bikeRoom`), never into the parking lane; one that starts in such a stretch is moved out at load (`relocateDogs`). After the springs, `pin` puts anyone who still ended up
    outside back (`crowd.clamps` counts how often it had to; it should stay near 0). Heights: people, dogs, sellers and bikes also
    stand on the curbs, crosswalk paint, lawns and the hero row's slab along the route (`footAt` in `drive.js`: a second height field from only the triangles within ~20 m of the route, about 36k, built in ~50 ms; the player's and the bully's feet, and wheels, do not read it). A group that turns round at a dead end starts in the lane its look-ahead would give it (`settle`).
    The old 2 m band (`crowd.band`) is still built, unchanged, because the player's and the bully's run lines read it.
  - **Pedestrians (realistic look): everyone is a B body, with shoes.** The owner looked at the A+B crowd, disliked the hand-built A people and liked the MakeHuman B ones but not that they had no shoes, and chose "all B, with shoes".
    With no URL param every person is a B body (`people-alt.js`, `people-b.js`, `people-real/` (`people2.json` + `people2.bin`; the older `people.json` + `people.bin` stay unchanged so a tab still running older cached code finds matching data, and `build()` throws on a wrong version or a short file so the box people come back): six MakeHuman body types, 12 baked walk frames plus the phone and hands-up poses, hair / cap / bag / hood / skirt baked into the same mesh);
    `people-a.js` is not requested at all (`?people=A` / `?people=AB` load it for QA; `?people=none` gives the box people). Body type, hair, outfit and shoe are a hash of the person's index (`traitsFor`, never `Math.random`),
    and a person never has the same body type as the person before, nor the same outfit except two hooded people in a row (the hood forces the hoodie), so a group's neighbours differ. The people count, positions and the `Math.random` stream through the Crowd constructor are as on main
    (410 people, same first 40 positions, 6868 draws then the same next draw, on the phone and desktop seeds tested).
    **Shoes:** three real shoes, CC0 MakeHuman clothes (`people-real/CREDITS.txt`): a sneaker (`shoes02`), a lace-up dress shoe (`shoes01`) and an ankle boot (`toigo_ankle_boots_male`). `drive/tools/people/shoes.py` fits each to every body with its `.mhclo`
    recipe, cuts the system shoes' long sock tube at 15 cm, decimates it (Blender, 280 / 300 / 320 triangles for both feet), and skins it with the weights of the nearest body vertices, so it is baked into the same vertex-animation
    textures as the body and moves with the feet in the walk, the phone pose and the hands-up pose (the body's own feet and ankles under a shoe are dropped, so no skin or toes show through). Each person wears one of them (mask bits `BIT.sneaker / dress / boot`, like the hair):
    sneakers on most, dress shoes and boots more on the older bodies, the business jackets and with dresses and skirts; colours white / black / red / blue / grey / navy / sand / brown by kind. The paint (`pedShoe` in `people-alt.js`) comes from the height above the sole and the
    distance from the heel baked into each shoe vertex (crisp at any triangle count): rubber sole, toe cap, laces, heel tab; polish on the dress shoes. Above the collar the shoe's tube is a white or dark sock (shorts, skirts, tights) or the trouser leg falling over the shoe (long trousers);
    boots under long trousers get the trouser colour over their top 5 cm. No brand marks. The far level of detail has one 70-triangle shoe shape that everyone wears.
    Cost: about 3.6k triangles per person near (3.1k before, the three shoes are all in the mesh and the unworn ones collapse), 0.82k far (0.85k before).
  - **Animals (realistic look): the dogs and the pigeons are real models** (`animals.js`, `animals/`: `animals.json`, `animals.bin`, `dog.webp`, `dog_n.webp`, `pigeon.webp`, credits in `animals/CREDITS.txt`, built by `drive/tools/animals/build_animals.py` + `build_pigeon.py` from two CC BY 4.0 Sketchfab models: "PitBull" by Joseph AYYAD and "Pigeon" by kenchoo after NMC BC; the title screen credits line names them).
    Like the people and the cars they are an optional download made after the realistic look has loaded (`animalsReady` in `drive.js`, inside the same 8 s `within` wait as the cars and people); if they fail or are late the props.glb dogs and birds are drawn, and the comic look and `?animals=none` never request them.
    Nothing is skinned on the CPU: every pose of every clip is baked into a bone-matrix texture and the vertex shader skins each instance from two frames of one clip (four when fading from one clip into another), like the pedestrians. Everything three.js makes is built under `withoutRandom` (`animals.js` has its own private generator), so the shared `Math.random` stream is unchanged.
    **Dogs** (`World.render` draws them through `animals.dog()`; the props.glb `dog_a` / `dog_b` swap is untouched and is still what the comic look draws): one pitbull mesh (about 12k triangles, one level, the model's own smooth normals), body length 1.24 m like the old dog, drawn 1.5x as before (`HAZARD_SCALE`). **Coat:** the model's own 2048 px diffuse texture and its normal map (`dog_n.webp`, the muscle and skin folds; both are plain RGB images, and `anim_view.html?drop=albedo|normal|both` renders the dog with each removed to show each one is used). A dark `COATS` colour (`0x2a2420`, `0x4a3b30`) draws the coat exactly as authored. A lighter one re-maps the same texture in the fragment shader (`FRAG_COAT`) after pulling the painted `COATS` colour about 40 percent toward grey and 10 percent darker (a natural tan, not a painted orange): every fur texel keeps how light or dark it is against the texture's typical fur, passes through the new colour with extra contrast and a deeper tone where it is dark, so the grain and shading stay. On a light coat the texture's white markings become the coat's own colour (they only ever showed where a leg joins the body, as pale patches and outlines); a dark coat keeps its white markings as authored. Nose, eyes and tongue keep their own colour. The source body is one closed mesh, but it has deep pockets (armpits, groin, the crease down the chest) that the texture paints pale, which read as holes when a leg moved: `crease_ao` in `build_animals.py` bakes how deep each vertex sits below the smoothed coat into a per-vertex shade (`aAO`) that the shader multiplies in. `World.dog()` also keeps `e.gp` (metres walked), `e.gw` (gait 0 standing, 1 trotting, 2 running, eased) and `e.sniff` (stopped); the clip is chosen from them (idle / sniff / walk / run, `Eat` is the sniff). **Gaits:** the source Run clip curls the hind legs into hooks (the bake was checked frame by frame against the source played in three.js: it is the source's pose, not a bake error) and the source Walkl is a short shuffle whose front and back feet disagree, so both gaits are a trot built from the Walkl clip by `drive/tools/animals/gait.py`: each leg reads the clip at its own time offset so the legs move in diagonal pairs, the swing of the rump and hip is scaled (the front legs 1.3x for the walk and 1.7x for the run, `FRONT_WALK` / `FRONT_RUN` in `build_animals.py`: the most that keeps the shoulder from opening; the knee, ankle and toes keep the source's own swing so the lower leg does not fold into a hook), the back legs' scale is solved so their planted feet slide back at the same speed as the front ones, and the body is lifted or lowered each frame so the lowest foot is on the ground. Measured on the baked frames: planted feet slide at a mean of 0.49 / 0.49 / 0.53 / 0.46 m/s (walk, source scale; the first set of numbers was with larger scales and has changed with the new caps, re-measure with `gait.py`) and the speed within one stance stays within about 8 to 9 percent on average. The cycle position is advanced by the metres walked over the stride of the gait it is in (`dog()` keeps it on the dog's own record `e.ap` / `e.ad`, because the stride changes while the gait eases between walk and run), so the feet keep pace with the ground at any speed: at the dogs' 1.0 to 1.6 m/s about 1.2 cycles a second, a crossing dog (3.3 m/s) about 1.9, a bolt (6 m/s) about 3.5. Known limits: a faint pale line still shows down the chest on a light coat, a dark coat's white inner-thigh and chest markings flash as pale patches when a leg swings, and the hind paw tucks up high at the top of the swing.
    **Pigeons** (`Birds.update`): the pigeon model for all three species. There is no realistic crow model, so crows and grackles are the same pigeon model tinted nearly black (a stand-in). Two levels of detail (3000 tris + wings below 16 m, 900 + wings beyond), drawn within 170 m of the camera. Ground flocks stand in the source model's idle and bend over to peck (`dipOf` is the old `sin(...) > 0.55` window as a smooth bump); lifting off, the wings grow out of the shoulders over 0.3 s and beat at the bird's own `rate`, with the old flap-and-glide bursts; crossing flocks beat and glide the same way. The source has no wings (they are painted on a folded body), so the two wings are new flat geometry on four new joints (build_pigeon.py).
  - **Phones (realistic look):** the crowd casts no sun shadow there (`castShadow: !mobile`), so each person drawn gets a soft round contact shadow on the ground instead (`ContactBlobs` in `contact.js`: one instanced mesh of flat quads, a radial-fade texture, no depth write, 10 cm above the person's ground height `m.z` because the drawn slabs rise above the walked height in places and at 4 cm they hid the blob along their seams; no shadow-map cost, one extra draw call). It is drawn after the ground but before the people (opaque queue, `renderOrder` 1; the crowd meshes get 2), so the people paint over it and their shoes are not darkened. `AltPeople.render` (either kind, either LOD) and `Crowd.render` (`?people=none`) both feed it; it shrinks to nothing between 40 m and 70 m from the camera and is built under a private random generator so the shared `Math.random` stream is unchanged. `drive.js` imports `contact.js` only on phones in the realistic look and passes the class to the Crowd (the comic look and desktop never request it). Off on desktop (real sun shadow) and in the comic look. At a curb the flat disc is faint where it overhangs and was not visible at the game camera, so it is not shrunk there.
  - **Reactions:** they flinch back and put their hands up when you run close to their curb or honk. On foot they see
    you and the bully coming and step out of the way (see "The street sees you coming" under The chase).
  - **Cost:** only people near the car or on camera are simulated. Only those the camera can see
    are drawn, with a margin that grows with distance, so nobody ever pops in. Phones skip crowd
    shadows.
- **Pickups:** EBT tokens in lines and weaves (+25). Each token is a gold "E.B.T" credit card (`ebtCard` in `runner.js`: one canvas texture, one rounded slab, the title card's gold / pink / navy), 0.72 m long (`CARD_LONG` in `runner.js`; it was 1.5 m, sized to the old 1.1 m coin, and was cut to a GTA-pickup size on Nov 11 2026: about 28 px wide face-on at the chase camera's usual distance instead of 58), turning about its vertical axis but lingering face-on to the camera; the pickup box (2.6 m along the road by 1.5 m across) is unchanged, so it is a generous pickup around a small card. On foot you collect a card by running through it (`footCards()` in `drive.js`: within 1.3 m of the card in the world plane, checked every 1/120 s step, so a run at 6.4 m/s cannot skip one and the next lane, 3.45 m or more away, is not taken); the reward, sound and HUD bump are the same as in the car, the count is the same HUD box (it is not hidden on foot; only the pedals are), and the car's own pickup box is off while you are not driving (`world.cardsOn`), so a card beside the parked car stays for you instead of being swallowed with no credit. The number of cards is unchanged (MAX_TOKENS 260 in `worker/score-rules.js` is only the cap). The HUD's EBT label is a small matching card (`drive.css`, end). A NEAR MISS against oncoming traffic is +50.
- **Density:** an in-lane event every 75–110 m, tightening slightly as the run goes on.
- **Traffic flow:** every car in the street (ours, oncoming and parked cars pulling out) is driven by `traffic.js`, see
  "Traffic: how the cars drive" below. Oncoming traffic is still a steady stream of singles and 2-3 car platoons that
  fills the far lane from the start and is fed from past the store; it never has to appear on screen.
  - Nothing sits in the street for no reason: a car is only stopped by a red light, the car in front, a work-zone
    flagger, a streetcar, a person in its lane or a police stop, and all of those clear.
  - Cross traffic never stops inside the route's road.
- **Finish (parking):** nothing slows you down on the way in: GAS stays GAS right up to the P space (the old `stopAt` parking assist, which braked the
  car to a stop from 95 m out and cost about five seconds, is gone from `drive.js` and `runner.js`). The moment the car's reference point (`car.s`, `car.d`)
  is inside the painted box (along the route within `SPOT.len / 2` = 3.5 m of `spot.s`, across within `spotW / 2` of `spot.d`, the width the yellow
  marker shows, so you still have to pull into the curb lane) you are parked, at any speed. It is checked in every 1/120 s physics step, so a long frame at
  full speed cannot jump the box. At that instant `park(true)` freezes `timeLeft`, the race result (`result.bully`) and `cleanPark` (`|car.d - spot.d| < 0.8`
  where the car entered), and records `parkEntry` (`s`, `d`, `v`, `t`; also on `window.__drive.parkEntry`). The picture holds still and a black veil
  (`.drive-cut`, below the HUD) rises over `CUT_T` = 0.35 s (smoothstep); on the frame it is fully black the car is put at rest in the middle of the space
  (`s = spot.s`, `d = spot.d`, `v = 0`, yaw 0; the camera is shifted by the same move) and the veil falls again over the next 0.35 s onto the existing arrival
  swing (which starts when the picture is dark). One dip to black, no flash. Missing the box (wrong lane, or past it) triggers nothing; stopping within 2 m
  of the spot at under 0.3 m/s in any lane still parks, the old way (no cut, car not moved). The hint reads `Pull right to the curb ▸`, then `Drive into the P`
  once you are in the curb lane. Proof: `tools-park/` (`measure.mjs`: 95 m out to parked, before and after; `cut.mjs`: the frames and the luminance over the cut).
  bonus = timeLeft × 50 + tokens × 25 + nearMisses × 50 + 500 (clean park) + 300 (no hits).
- **Balance:** the QA bot parks clean with about 14 s left before the traffic was cut to a quarter. With `TRAFFIC = 0.25` the headless bot arrives with about 21 s left (7.7 s before, the means of 39 runs each, same harness and seeds; see "Less traffic, smoother traffic" below). `TIME_LIMIT`, `RACE.pace` and the scoring were not re-tuned for it.

## Traffic: how the cars drive (`traffic.js`)

All of this is plain logic (no three.js) in `public/drive/traffic.js`; `runner.js` owns the cars (spawning, drawing, the
cross streets) and calls `traffic.step()` every frame. Cars used to be steered by a few special cases in `runner.js`
(oncoming cars stopped for anything in their lane, "slow" cars ran at 9-13 m/s, and a car stopped for any reason stayed stopped).

- **Speed.** The street limit is taken to be **25 mph (11.2 m/s)**: OpenStreetMap has no `maxspeed` for this route, so this
  is an assumption, not data. Each driver wants the limit plus 5 to 30 % (about 11.8 to 14.6 m/s; robotaxis 8 %, police 22 %), less in bends
  (`curveV`) and in work zones (8 m/s); cars that are free actually average about 12.3 m/s. Before, traffic wanted 9 to 13 m/s and spent
  most of its time stopped. A lower wanted speed ahead (a bend, the work zone) is a target the car reaches by braking in time
  (`vAllow`: the lowest of `sqrt(curveV^2 + 2 b k)` over the next 60 m, and the work-zone speed), not a speed that drops under it at the line.
- **Following (IDM).** Each car follows the one in front with the Intelligent Driver Model (`idmAccel`): a time gap of 1.0 to 1.5 s, comfortable braking, a hard-braking limit when something appears close. The free-road term is the bounded one (above the wanted speed a car
  eases off at most at its comfortable braking, `b`; it used to be a power that braked hard the moment the wanted speed fell). Starts and stops are smooth (no jerk, no
  wobble); lateral moves use a Hermite curve that starts and ends with zero sideways speed.
- **Lane changes (MOBIL-style).** A car passes only when the thing ahead is really in the way (a parked car in the lane, a cone,
  a stalled car, something much slower), never a queue that is just waiting its turn, and only when the other lane is clear
  for the whole pass (`laneClear`, projecting moving cars forward) and the car can get back. It returns to its lane once clear.
  Cars also keep a personal offset in their lane (`pers`) and lean away from people close to their side (`room`).
- **Giving way to you (`giveWay`).** A car ahead of you that you are closing on, in the lane you are in, looks at your closing speed
  and distance and moves into the parking lane when there is room all along it (and it is a lane next to its own), or
  brakes early. A horn tap makes it clear out faster. Oncoming cars that see you in their lane brake or swerve early. Nobody pulls
  out in front of you (`maybePullOut` checks your speed and where you will be).
- **Runner on foot.** Cars see the runner (and the bully, for as long as he is on screen, which includes the moments after you get in the car) as a person in the street: they brake hard with a horn (and a skid
  when they have to stand on it), or swerve. A car that physically cannot stop in time gives a soft bump (below); it is never game
  over.
- **Red lights, cross traffic, trams.** Unchanged in what they do; cars now queue behind each other properly, the streetcar stops
  for the runner and the bully on its track and rings, curb-parked cars on its track are removed when the level is set up, and
  cross-street cars waiting at a dead end that nobody can see for 15 s are removed.
- **The work-zone flagger** (`zoneTurns`): each work zone has a turn: ours goes, then ours stops while the cars in the zone clear,
  then oncoming goes, then oncoming stops while theirs clear. A turn lasts at least 4 s (`TURN_SOFT`) and at most 10 s (`TURN_MAX`;
  it was 5 and 12): a platoon that is still arriving, or a queue that is still discharging, extends it up to that cap, and you waiting in
  the right lane at the cones counts as a car waiting. Held cars stop at hold lines outside the cones: ours 6 m short of them, oncoming
  cars 10 m past the far end (`c1`; it was 6), the streetcar 14 m. The streetcar takes its turn like a car: one that can still stop
  at its line brakes to it on the red-light curve, one already stopped short of the line stays stopped until the flagger turns to its
  direction, and one too close to stop is committed (a moving streetcar that cannot stop short of the line counts as already in the
  section, so the flagger waits for it; a stopped one does not, which used to hold the flagger in "oncoming stops" for as long as you
  stood in the zone). A streetcar is never dropped inside a work zone when the level is set up. A car evading you never swaps into
  the left lane in front of a held zone (`giveWay`).
- **Work zones are laid out clear of junctions** (`runner.js`, the `construction` event): a signal in the middle of a one-lane section held the cars
  inside it at a red light while the other direction waited for the section to clear. So a zone is only laid out where there is no junction or
  crosswalk in its 96 m; where the event's own spot has one, the whole zone (sign, cones, barricade) slides along the street, a block
  at most each way, to the nearest spot that has none, and where there is none it is not laid out. Measured over 80 layouts: 1.75 zones per
  layout before, 1.43 now.
- **Gridlock safety.** If two cars end up nose to nose (a pass that met the other direction), the one in the wrong lane goes back
  into its own lane when it is free (and not across the nose of a car coming up behind it; a parked car alongside is not a car
  behind). If it cannot, after 7 s the one in its own lane pulls into its free parking lane and lets the other by (`traffic.stats.asides`),
  then comes back. If there is no parking lane, after 10 s in sight the one with room behind it backs out a few metres
  (`traffic.stats.reversed`); out of sight, and neither within 15 m behind to 140 m ahead of you, the two drive through each other for 4 s,
  and only through each other (`ghostOf`, `traffic.stats.standoffs`); it stops the moment either could be seen. You never see a car drive through a car.
- **No car stays stopped for ever** (`unstick`, `help`, `roomBehind`, `noseTo`). A car that has not moved for 8 s (`STUCK_T`) for a reason that
  does not end by itself (not a red light, a streetcar at its platform or moving, a person in the road, you waiting) is followed to the head of its
  queue (`whyO`), and the head is helped in the mildest way that works, no more than one step every 3 s: 1) it swings into the free parking lane
  (`asides`); 2) after 11 s, head on with something, whichever of the two has room behind backs out (`reversed`; the car it is nose to nose with is
  found by position when its own reason is the flagger's line, `noseTo`, and only a car in a travel lane backs out, never one in the parking lane, which
  ends and would move its line); 3) after 14 s, and only out of sight, it drives through what is in its way (`ghosted`). A car held by the
  flagger is not stuck: the flagger rotates it. A state that has gone on for 14 s (`z.t2`) is forced to the other direction (`forced`), never
  earlier. A queue that has backed up into a work zone from a red light beyond it, with nobody able to see it and nobody within 15 m behind to
  140 m ahead of you, is removed a car at a time (`despawned`), like an unseen car stuck at a dead end. In sight it waits for the light.
- **Two cars never stay inside each other** (`untangle`, `overlapping`). If two cars' boxes overlap by more than a touch for 0.4 s,
  one that nobody can see is removed. If both can be seen, only one of them moves, and only through that one car, never through a
  queue: two going the same way, the one behind backs off out of it when it has room (otherwise it waits, and the one in front pulls away
  as soon as it can); head on, or against a parked car or the streetcar, the moving one carries on through that one car alone.
  (An earlier version let it go through everything in its way, which in a queue at a light set off a chain of cars driving into each other.)
- **The end of the parking lane.** A car that pulled into the parking lane to let you by and has stopped at its end for 4 s noses back
  into its lane with only the gap a car coming up behind needs to brake for (4 m plus v²/8), the way a driver noses out of a parking lane
  into slow traffic; with no room beside it at all, after 10 s a car nobody can see turns off (`despawned`). (Measured once at 41.7 s
  stopped there before this.)
- **Car pulling out and returning home.** A car that pulls out of a parking spot checks the lane beside it and the spot's neighbours
  (`touching`), and a car returning to its own lane from the parking lane or from a pass waits only as long as it needs: room ahead of its nose
  that grows with its speed (a car creeping in a queue can slot in behind a stopped one), and a stopped follower needs 3.5 m, not 10. A queue of
  cars waiting at a work zone does not chain the pass end through the oncoming queue (`blockEnd`), which left cars unable to return to their lane.
- **Cost.** Every obstacle lookup (`ahead`, `behind`, `stripFree`, `laneClear`, `blockEnd`, `room`) looks only at the stretch of the
  sorted obstacle list that can matter (`lowerBound`), not the whole street; the route projection of cross-street vehicles uses the
  route's spatial grid. Measured on one page with the old and new code interleaved, `world.update` under a 4x CPU throttle: mean 1.30 to 1.20 ms,
  95th percentile 2.9 to 2.6 ms, 99th 4.2 to 3.8 ms. Simulating the drivers more than 400 m from you in a shorter form was tried and made no measurable difference, so every driver gets the full model.
- **Horns and skids** are heard from where you are (the runner on foot, else the car), also while you drive (quieter, within 45 m).
- **Diagnostics.** Every car records why it is slow (`whyK`: `light`, `zone`, `parked`, the type of the car in front, `free`)
  and what is limiting it (`whyO`); `traffic.stats` counts passes, lane changes, evacuations, honks and runner brakes.

**Measured** (headless browser, the real game, `?qa&bot` autopilot and a kinematic "ghost" player; a car counts as stuck when it is under
0.5 m/s for more than 3 s; "no reason" means not a red light, work zone, streetcar, queue behind a stop, police stop or a person in the lane):

| | before | after |
| --- | --- | --- |
| Ghost player at 13 m/s down the whole street, 6 runs each: cars stuck for no reason, per run | 7.3 (5.7 of them for over 20 s; in the one `?qa&bot` run 6 cars sat in the lane for the whole run) | 2.0 (none over 20 s) |
| Bot runs: cars stuck for no reason in the playable street (not counting side-street cars waiting 12 to 22 s at a stop line) | not comparable: 6 cars sat in the lane for the whole run | about 1 per run, none over 5 s on the route |
| Same, player at 6 m/s (4 runs) | not run | 3.3, none over 20 s (the rest are side-street cars at a dead end that give up after 15 s) |
| Forward traffic stopped (share of samples) | 47 % (85 % in the one bot run) | 16 to 32 % (red lights and queues) |
| Forward traffic, average speed while moving | 6.5 m/s (11.8 in the bot run) | 8.9 to 9.1 m/s |
| What the drivers want (limit assumed 25 mph = 11.2 m/s) | 9 to 13 m/s (mean 11) | 11.8 to 14.6 m/s (mean 12.7), free cars measured at about 12.3 |
| `?qa&bot` runs that reach the store | 1 of 1 valid run, 77 s, 14.2 m/s | 14 of 14 (two batches, 8 and 6), 40 to 59 s, 18.7 to 27.3 m/s (the bot drives at up to 30 m/s) |
| Collisions between two traffic cars | 1.2 per ghost run | 0.17 per ghost run (1 in 6) and 5 in the 14 bot runs |
| Hits on the player in the bot runs | 1 (1 run) | 89 in 14 runs (6.4 per run): 86 the bot's own doing (ran into the back of a car it was closing on at 20 m/s or more, or clipped cones), 3 where a car moved sideways into it |

**Measured again after the third round** (ghost player at 13 m/s, one run = the whole street, 80 s; "unexplained" = stopped over 3 s for no
red light, work zone, police stop, queue behind a stop or person; side-street cars at a dead end are counted separately and left out):

| | before (26 runs) | after (24 runs, then 48) |
| --- | --- | --- |
| Unexplained stuck cars per run | 1.3 | 2.3 (24 runs), 1.8 (48 runs): short ones, 4 to 6 s on average |
| Of those, in sight of the player (15 m behind to 120 m ahead) | 0.27 per run | 0.71 (24 runs), 0.46 (48 runs) |
| Unexplained for over 20 s | none | none (1 in 48 runs: a car waiting 17 s behind a curb-parked SUV) |
| Car-car overlaps | 5 in 26 runs | 0 in 48 runs (a first batch of 12 had one, from two cars backing out at once; backing out is now only done in a travel lane) |
| Work-zone waits (all cars, every zone on the street), median / 90th percentile / longest | 9.5 s / 31.7 s / 78.4 s (69 of 292 over 20 s) | 10.4 s / 23.1 s / 50.3 s (54 of 413 over 20 s) |
| Work-zone waits for cars in sight of the player | 54 waits, median 6.5 s, longest 66 s, 14 over 20 s | 67 waits, median 9.6 s, longest 50 s, 8 over 20 s (the longest: a car waiting in the parking lane for the oncoming queue to move) |
| Player standing still at the cones for 110 s (8 runs): oncoming cars waiting at the zone, longest | 48 s (before the streetcar fix below) | 17 s (the streetcar is held for as long as you stand in the zone, as before) |

The cars that wait longest than 20 s are the tail of a queue at a zone entrance, out of sight, waiting for the cars ahead of them and the flagger's
turns (about 10 s each way plus the clearing time), not a stuck state; no wait of the 413 passed 51 s, and nothing waits for ever (one cause of the old
long hold of a zone in "oncoming stops" was a streetcar standing short of the line being counted as inside the section, so the flagger waited for
it to leave while it was waiting for the flagger).

Oncoming traffic that is moving averages 8.6 m/s, lower than before (10 m/s), because it now queues at red lights and behind the streetcar
instead of driving through them; the share of oncoming samples that are stopped is 15 %, down from 27 to 30 %.

## Less traffic, smoother traffic (`TRAFFIC`, and why traffic no longer jerks)

`export const TRAFFIC = 0.25` (in `traffic.js`, re-exported from `runner.js`) is the share of the moving traffic that is left: 75 % less. It is applied **per
source**, and each one was calibrated by measurement (a headless bot run, vehicles within 150 m of the player, 39 valid runs of seeds 1 to 40 on each side),
because the sources do not thin out in step when you scale one number:

| Source | What `TRAFFIC` does there |
| --- | --- |
| Cars going our way (`plan`, `runner.js`) | the gap between them is `rnd(55,110) / TRAFFIC`; the first one starts a random part of one (longer) gap down the road, so the street does not begin with a car at the start line |
| Oncoming (`plan`, and the feed in `update`) | platoons every `rnd(50,130) / TRAFFIC` m; a platoon is a single car unless a `0.4 * TRAFFIC` roll adds one or two (`platoonSize`), so a quarter of the traffic is spread-out singles, not a quarter of the platoons |
| Parked cars that drive off (`plan`) | a car at the curb has a driver in it with chance `TRAFFIC`; with no parking lane a driving car is added with chance `TRAFFIC` |
| Cars joining behind you and from the far end (`Traffic.feed`) | the chance that a try goes ahead is `TRAFFIC * FEED_SHARE`, with `FEED_SHARE = 0.25` (that source is limited by the gates and by what is already in the lane, so a plain `TRAFFIC` left 57 % of the cars it used to add, and `TRAFFIC * 0.44` still 1.8 times too many; measured, 12 and 40 runs) |
| Cross streets and the freeway deck (`AMBIENT_CAP`) | one shared cap on how many are alive: `round(14 * TRAFFIC)` = 4 (it was 14) |

Measured density near the player (mean number of moving vehicles within +-150 m of the car, 39 valid runs each of seeds 1 to 40; seed 8 on the old code and seed 19 on the new one never got off the pavement in the headless bot, an existing flake, and are left out):

| | before | after | after / before |
| --- | --- | --- | --- |
| Route traffic (same direction + oncoming + pull-outs) | 6.11 | 1.52 | **0.25** |
| of which same direction | 3.87 | 0.99 | 0.26 |
| of which oncoming | 2.24 | 0.53 | 0.24 |
| Cross-street vehicles | 0.388 | 0.101 | **0.26** (alive on the whole map: 9.7 to 2.6, 0.27) |
| Freeway-deck vehicles overhead (counted apart) | 0.170 | 0.059 | 0.35 (the deck shares the cross-street cap, so it thinned a little less; it is overhead, not in the lane) |

Parked cars, pedestrians, cyclists, the streetcar, the bus, panhandlers, work zones and the police are not traffic in this sense and were not touched.

**Smoother.** Two kinds of rough: stop-and-go (a car brakes or speeds up for no visible reason) and shaky motion on screen (a car's pose jumps from one frame to the next). Found by instrumenting the real game (every vehicle's speed, height, pitch, roll, heading and position every frame) and fixed in this order, re-measured after each (12 seeds per step):

1. **Free-road braking and lookahead** (`idmAccel`, `vAllow`, `traffic.js`). Above its wanted speed a car now eases off at its comfortable braking instead of at a power law that braked hard the moment the wanted speed dropped (a bend, the work zone), and a lower wanted speed ahead is reached by braking in time.
2. **Speed jumps** (`traffic.js`). Reversing out of a space, and the watchdog that sets a stuck car going, changed speed in one step (to -2.2 m/s and to 1.2 m/s); they are ramps now (2.5 m/s^2, and 1.2 m/s^2 for 1.5 s). The creep only lifts a plan that is not braking: it ends the moment the plan asks to brake (a runner in front, a leader, a red line), and is cleared when a car is placed or unparked. A car still rolling back after reversing looks behind it every step and stops at 7 m/s^2 (instead of 2.5) when something is within 1.5 m there.
3. **Lane lines read between the metres, and a lane change without a kick** (`hwS`, `laneAt`, `refD`, `changeRef`, `profRate`, `traffic.js`). The road half-width `HW` has one sample a metre and `hw()` rounds, so a car following a lane line had a step in its target every metre, and the parking-lane line fell back to a different line at some places (a jump of up to 2.06 m at 5 places on the route, measured with the old and the new code: now 0.03 m). Traffic reads between the samples now (`hw()`, which the player's car and the collisions use, is unchanged), the parking line blends to the lane edge where the parking lane runs out, and the nose yaw from the sideways speed is low-passed (0.2 s) and starts at 0. A lane change's curve runs on a clock that slows at low speed (`profRate`, up to 2.5 times as long when stopped) but its starting sideways speed was not rescaled to that clock, which kicked the sideways speed at the start of a change at low speed; it is now.
4. **Cross-street cars** (`collect`, `ahead`, `traffic.js`; `runner.js`: `GO_AFTER`, `STOP_AFTER`, `COMFY_STOP`, `CROSS_JERK_ON/OFF`, `smoothPose`, `PATH_SMOOTH`). A cross-street car holding for its stop line was projected sideways across the route at its full speed for the whole look-ahead, so cars in the lane braked for a car that was about to stop at its line and never reach them: the projection stops at the line (`stopShift`). The hold was decided afresh every frame (a car could flicker between holding and going); now it must be clear for 0.4 s to go and blocked for 0.25 s to stop, a car that can no longer stop at 4 m/s^2 carries on across, and its acceleration is jerk-limited (16 m/s^3 when braking comes on, 5 when it lets go). Its heading used to snap at a polyline corner; it is drawn on the average of the way over +-4 m, pointing along the chord (its logic position, what the cars on the route see and what you hit, is on the polyline as before, so within 16 m of the route the drawn pose is the logic pose, fading to the averaged one over the next 8 m (`SMOOTH_FROM`): what you see is what you hit); the last commit takes that average across the join to the next way (`pathPoint`, `nextPick`: the way it has already chosen to go on to, and the one it came from). Its pitch filter is correct for any frame time (it was a fixed step per frame), and the filters are per second (`world.render(car, drove, dt)`, `drive.js`).
5. **A critically damped seat** (`damp`, `settle`, `SEAT_T = 0.12` s, `runner.js`). The height, pitch and roll of every moving traffic vehicle came from four height samples of the surface under its wheels and changed from one frame to the next as a wheel crossed a seam or the frame time changed; they now go through a critically damped filter (about 0.12 s). Parked vehicles and the player's car are not filtered. A vehicle that was not drawn on the frame before (out of view, or just placed) starts from its true pose, not from where it was last seen (`settle`, the frame count `_rf`).
   **Cars rode under the road on every climb (fixed Nov 15 2026).** A plain critically damped follower trails a ramp by `T x climb rate`: a car at 20 m/s on a 6 degree street sat 0.2-0.4 m under the road on the way up (nose and tail too, since pitch lagged the same way) and 0.1-0.4 m over it on the way down. Measured over a bot run (about 20,000 car-samples, wheel bottoms against the road surface under them): climbing cars median -0.09 to -0.17 m, worst -0.4 m (a one-off -1.0 m); the concept car, 1.1 m tall and 0.1 m off the road, read as buried. `trail` (runner.js) now smooths only what the road does that its own slope did not predict: each frame's change of the seat height / pitch / roll is compared with the slope kept from the frame before; up to `th` (0.03 m, 0.02 rad) is taken as the slope changing (a crest, the foot of a ramp), anything beyond it is a step (a curb edge, a junction patch, the fallback height) and is eased out over 0.12 s as before. Ramps and crests are followed exactly, steps are as soft as they were. `clearRoad` then lifts the car so none of its four wheels is under the road, with the wheel heights the drawn pose really gives (`standOn` now also returns the road height under each wheel: `fl fr bl br`). After: moving cars -0.002 / -0.015 m (p1 / worst, one twisted junction -0.027) with climbing cars at -0.001 median, descending floats 0.005 median; parked cars, which are seated exactly and not smoothed, were already within 7 mm. Parked and comic/`?cars=none` seating is unchanged and no random numbers are drawn. Proof tools: `tools-carsink/`.

Measured, headless (`?qa&bot`, a real run to the store, seeded `Math.random`, drawing off so each run takes about 25 s; the same bot, the same seeds 1 to 12 for the steps, and 39 valid runs of seeds 1 to 40 for before / after). A "snap" is a frame where the change in a pose from the frame before differs from the one before that by more than 0.02 rad in heading, 0.004 rad in pitch or roll, 0.006 m in height or 0.02 m in position (a second difference, so steady turning and driving do not count). Mean per run, route vehicles unless it says cross:

| | before | density only | + 1 free road | + 2 ramps | + 3 lanes | + 4 cross cars | + 5 seat (all) | after, 39 runs (before, 39 runs) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Heading snaps | 1612 | 459 | 438 | 387 | **0** | 0.08 | 0.25 | 0.3 (1481) |
| Position snaps | 156 | 37 | 43 | 35 | 0.8 | 0.3 | 0.7 | 0.5 (146) |
| Pitch snaps | 579 | 174 | 165 | 152 | 11 | 6.6 | **0.08** | 0 (533) |
| Roll snaps | 690 | 173 | 181 | 142 | 5.6 | 6.0 | **0** | 0 (628) |
| Greatest jerk, m/s^3 | 1023 | 233 | 795 | 296 | 194 | 219 | 225 | 213 (1525) |
| Speed jumps | 0.18 | 0 | 0.08 | 0 | 0 | 0 | 0 | 0 (0.28) |
| Cross-street: greatest position second difference, m | 0.37 | 0.027 | 0.042 | 0.030 | 0.035 | 0.0003 | 0.0004 | 0.0003 (0.28) |
| Route: time stopped, share of vehicle time | 10.8 % | 3.3 % | 3.9 % | 4.1 % | 3.4 % | 4.0 % | 2.8 % | 5.8 % (14.5 %) |

(The step columns are on seeds 1 to 12 and the last on seeds 1 to 40, so the "after" figures differ a little from the "all" column.) What it does and does not show: nearly all of the shake is gone (headings, positions, pitch and roll no longer jump, and the cross-street cars no longer snap at a joint); the cars on the route spend 40 % as much of their time stopped (14.5 % to 5.8 %; stopped seconds per run, by cause, about 50 to 3.4, of which the work-zone wait went from 18 s to 0.6 s per run), though most of that is the street being emptier, not the fixes: the density-only step alone is at 3.3 %; but **hard braking per vehicle-second did not go down** (0.048 to 0.057): what is left of it is mostly cars braking for the player (2.5 of 3.8 hard brakes per run; it was 11 of 16), which is the car in front doing what it should, and that was not changed. The greatest single braking (24.7 to 8.2 m/s^2) and the greatest jerk (1525 to 213 m/s^3) fell. Cross-street cars at a stop line are no calmer per vehicle (they stop as often as before, 0.015 to 0.023 stops per vehicle-second, at a signal or a give-way). Not fixed: cross-street vehicles that arrive on a short way at the speed they left the last one at (about 27 m/s from the ramp) still change speed at a joint; a one-frame speed jump was seen once in 12 runs at the first step and in none of the 39 final runs, and was not traced (runs are not repeatable even with a seeded `Math.random`, so it could not be replayed); the freeway deck shares the cross-street cap and has no cap of its own.

**What the quarter does to the rest of the game** (reported, not re-tuned; same bot and seeds as above): the headless bot parks with about 21 s left (7.7 s before; the 39-run means), the bully is about 18 s behind at the store (8.5 s before), hits on the bot fall from 5.8 to 2.7 a run and near misses (+50 each) from 4.2 to 1.2. `TIME_LIMIT` (`drive.js`), `RACE.pace` and the scoring were not changed; with the emptier street a player will have more time left and the bully will be further behind. If that is too easy, `TIME_LIMIT` and `RACE.pace` are the two numbers to look at.

**How to see it.** Open `/drive/index.html` (add `?qa&bot` for the autopilot): the street has a car or two near you where there were six. Add `?look=comic` for the ink look; it is unchanged (no file of the look was touched; the bot parks at s = 1122 with 0 errors there too, seeds 1 and 2). Measuring it again: the numbers above come from wrapping `world.render`'s matrix writes and sampling `world.ents` / `world.ambient` every frame (a logic-only run, GL calls stubbed, with `window.__drive.manual`, `freezeClock` and `tick(dt)`); the probe scripts are not in the repository.

Sizes: a sedan is 4.5 x 1.8 m, an SUV 4.75 x 1.95 m, the bus 12 x 2.55 m and the streetcar 24.8 x 2.65 m; the travel lanes are
3.45 to 4.89 m wide (median 3.96 m), so the cars are not too big for the road; a lane is about twice a car's width, which is
standard. Nothing about the car models, sizes or looks was changed.

## The chase (Kema's opening): on foot to your car, then race the bully to the store

The drive opens on foot (`state === 'onfoot'`, `updateFoot` in `drive.js`; tuning in `FOOT` / `RACE` at the top):

- **Free roam (owner, Nov 2026: "run through any and every part of the street outside ... I should only not be able to go in the buildings").**
  You and the bully live in the **world plane** (x east, y north: position, velocity, heading), not in the route's s/d; `s`, `d`,
  `v`, `dv` are still filled in every step from `RouteFrame.projectFine` (a Newton-refined `project`) for the hints, the bot and
  the crowd. Nothing steers you along the street. What stops you is `public/drive/roam.js` (pure arrays and 2D maths, no three.js
  objects, no `Math.random`, so building it doesn't shift the shared random stream): every building edge (`city.walls`), the
  hand-built row's wall slices (`heroSegments`), the freeway's barriers/ramps where the deck is 0.3-3.5 m above ground plus its
  piers, and every tree, pole, bench, bin, hydrant and shelter as a circle (`PROP_R`), in a 10 m hash; `BODY` (0.42 m) is your
  radius; 3 push-out passes slide you along a wall; if you are still inside one (or inside a building footprint) you go back to the
  last good spot. Moving things go first (route boxes including your own parked car, the cross streets' cars via
  `World.ambientBoxes`, the crowd on both sides) and walls always win. The edge of the map is a wall.
  **Controls** are camera-relative: up the screen is away from the camera, sideways is across the screen, down runs at it; speed is
  the stick's push times `FOOT.run` (6.4 m/s; was 5.6, raised Nov 2026 so you can open a lead on the bully's 5.3) in any direction (`wishVelocity`, `approach`). The heading turns toward your velocity at a capped
  rate. **The stick (Dec 11 2026; owner: "not tight enough... wiggly wobbly... swerving to the other side"; standard analog-stick treatment):** `STICK` in roam.js: 10 px
  dead spot, full speed at 40 px, a straight line between (half a push = half speed; was 5 / 50 px on a t^1.5 curve, 30% at half). `steerStick` (`STEER`): 8-way snap zones
  (straight up +-15 degrees, down / left / right +-10, diagonals +-8 come out exactly on the direction, an even ramp back to the real angle by the 22.5 degree half-way line),
  a 4 degree shake filter (`hyst`: the angle only follows once the thumb has really moved), then a 0.04 s ease. The camera (`camYaw`, `camYawStep`, `CAMYAW`) does
  not turn for anything within 50 degrees of straight up (diagonals included), so a held direction runs a straight line; a clearly sideways push swings it (most,
  ~0.6 rad/s, at about 70 degrees; zero at straight left / right, which run across the screen, and backwards). Before, the camera swung with any push past a small
  cone (sin A cos A), and since the run direction is read off the camera a thumb 22 degrees off up turned the run 73 degrees in 6 s and 30 degrees off made a U-turn.
  A change of direction at a run has its own quicker pair (`MOVE.turn` in drive.js, `moveKind` in roam.js): a flick lands on its new line in 0.23 s (was 0.51).
  Numbers: `node tools-roam/stick.sim.mjs` (old vs now); `tools-roam/collide.test.mjs` part 3 pins the rules. The camera is the same 10 m back / 6 m up / 7 m ahead framing.
  (History: a camera that chased the runner's heading, while the run direction was read off the camera, was a loop that curved a thumb 5 degrees off up round in circles.) Walls pull the
  camera in along a 2D ray (never closer than 4 m, raising it instead, always 1.8 m above ground). The overpass cutaway, the sun and
  shadow box, and the crowd's shadow split follow the runner while you are on foot and go back to the car in `getIn`.
  **The bully** follows your breadcrumb trail (`Trail`, 0.5 m apart; `chaseTarget`): a clear straight line to you, else the newest
  clear crumb, else the oldest unreached one, so he follows round corners; same speeds, a catch within `FOOT.reach` is the same shove.
  **Getting in:** within 1.2 m of the driver's door point (`DOOR`). `race.s = homeS - 2 - min(60, his distance to the door)`; the race
  bar, YOUR CAR m, 1st/2nd and "That's your ride" use distance to the door. `?bot` still follows `PATH` (route line, then the door).
  Test hooks: `__drive.foot` has `me`/`him` (x, y, vx, vy, heading, plus s/d), `camYaw`, `trail`, `walls`, `solidAt(x, y)`,
  `clearLine`, `doorDist`. Node tests: `node tools-roam/collide.test.mjs` (random runs against the real city's walls, no browser);
  `tools-roam/check_roam.mjs` is the browser script.
  **Off the street:** `syncRoute` stores `off` (how far the point is from `route.at(s, d)`: past the route's start or end `s` stops at 0 or the
  length, so `off` is the distance beyond it). With `off` >= 0.5 m, `d` is set to 1e4 and `onStreet` is false: the route's traffic,
  its boxes, the crowd and `world.others` ignore that person (the bully drops out of `world.others` the same way). After you drive off,
  the bully is hidden once he is off the street or after 8 s (`updateHimLeft`). The map edge is 10 m inside the drawn ground.
  The paragraphs below were written for the old street-locked run (sidewalk lanes, `stepSide`, `streetPath`): where they talk about
  lanes, a curb band or the 9 m pull to the door, the code above is the truth.
- **On foot.** You start on the right sidewalk of Luckie St (s = 14 m) with the bully 8 m behind you. Your car is parked
  at the right curb up the block with its **hazards pulsing softly (0.8 a second, never off)** and a yellow ▼ over it, in the first stretch of parking
  lane where it sits level (Luckie St is steep: on its cross-slope a car rolls ~10°, so the spot is picked by measuring
  the car's roll and pitch with `standOn`). **You move the way you move in the store**
  (owner, Nov 2026): put a thumb down anywhere that isn't a button and drag; a gold ring appears there and the knob
  follows your thumb (60 px travel, nothing under 5 px, full speed from 50 px, speed = (share of the way from 5 to 50 px)^1.5: `STICK` in `drive.js`, changed Nov 11 2026 from the store's 44 / 6 / 22, which put the whole range from standing to flat out in a 16 px wiggle; the ring is drawn 120 px wide to match; you reach full speed in about 0.4 s, `MOVE.up`). Up the screen is up
  the street: drag up to run (up to 5.6 m/s, as fast as the stick is pushed; anywhere within 45° of straight up is full speed, so a dodge isn't slower than the bully), down to back up (2.2 m/s), sideways to
  cross the sidewalk (up to 3.5 m/s, a small dead band so a straight-up drag doesn't drift), diagonals do both; you
  turn and run the way you go. A mouse drags the same way; arrows / WASD give the same directions. The pedals are
  hidden on foot and pop in when you get in the car (`footVec`, the stick block after `stepSide` in `drive.js`,
  `.drive-stick` / `.drive-root.onfoot` in `drive.css`; test hook `__drive.foot.stick = {x, y}`). See "Where you run" below. Run into someone from the crowd and you stumble ("WATCH IT!"); the bully
  shoves through people. He runs 5.3 m/s, so a clean run gets away and a sloppy one gets caught: a catch is a **shove**
  ("SHOVED!", 0.9 s down), never the end. Near the car you cut over to the driver's door yourself and jump in: "GO! GO!
  GO!", no 3-2-1, and the car swings straight into the travel lane. The drive's clock only runs once you're driving.
- **The street is yours too** (`streetPath`, `streetEvents`, `runnerShove` in `drive.js`). Dragging left (toward the street) takes you off the curb and
  across the whole street to the far curb (`PATH.far`; before, ◀ stopped at the centre line of the sidewalk). Parked cars, moving cars,
  the streetcar, cones and barricades are solid: each is checked where it will be over the next 1.8 s as well as where it is, and your
  line is moved to the nearest free side, preferring the side you are already leaning to; with no gap at all you stop and wait
  (`me.blocked`) instead of running into it, but never for ever: standing still with something in the way for 1.5 s lets you (and the bully) go along the nearer edge for a second (`holdUp`, `release`). The bully follows you into the street. The traffic keeps running while you are on foot and
  reacts to you (honks, skids). If a car really cannot stop you get a **soft bump**: you stagger to the side out of its way, lose
  speed for 0.55 s, "WATCH IT!" and the crash sound, at most once every 1.2 s, never game over. The camera follows a sidestep gently
  (`camD`) and keeps you framed anywhere in the street. Standing still next to a parked car, dragging left does nothing until a gap
  in the parked cars lines up, since the car is solid; running, you slip through the gaps.
  **A last pass makes it a guarantee** (`solidPass` in `drive.js`): the line-bending above is a request, and something could still end up on
  you (a car changing lane into your line, a streetcar arriving, a cone, a tree). So after all the steering of every 1/120 s step, and once more
  after the traffic has moved, you and the bully are checked against the real boxes of every car and the streetcar (where each was at the start
  of the step and is now, swept, grown by the body radius 0.42 m) and against the cones, barricades and street props (circles in `PATH.props`),
  and anything you are inside you are pushed out of by the cheapest of four exits (along the street either way, across it either way), kept inside
  the street's edges. A big push is eased on screen, settling in about 0.2 s (`m.ofs`, `exp(-dt*18)`), so you slide rather than jump.
  Measured (the real game, 8 runs for each of five ways of running down the 86 m to the car: straight, holding ◀, holding ▶, tapping, ◀ then ▶; and the same with the
  fixed props taken away): before, 2 of the 40 runs went inside something (a cone, 0.45 m deep); after, none: the closest you came to any car was 0.04 m and to any prop 0.04 m (your radius is already taken off,
  so that is touching distance, never inside). Running to the car and getting in worked
  in all 3 runs that were checked to the end (13.9 s, then the hazard lights and marker are hidden and you are driving).
- **How you move on foot** (`updateFoot`, `posePerson`, the `PATH` block in `drive.js`). You and the bully move in the
  same fixed 1/120 s steps as the car and are drawn between the last two steps, so a phone's uneven frames (8 to 33 ms)
  don't make the run stutter. Dragging up gets you to full speed in about 0.35 s and letting go stops you in about 0.27 s
  (0.45 m), easing in and out instead of a flat ramp and a dead stop. Sideways is a smooth sidestep (a stiff spring, 90 % of
  the way in 0.35 s, at most 5 m/s sideways); you turn a little toward where you're going and lean into it, so it reads
  as a cut, not a slide. The camera follows on a critically damped spring (no overshoot, the same at any frame rate)
  and follows a sidestep more gently than you make it.
  - **Where you run** is your choice: the stick's sideways part moves you left or right (up to 3.5 m/s, never more
    than 0.6 m ahead of where you are, so you stop where your thumb stops: ~7 cm slide; Nov 2026, it used to be ◀ ▶
    steps of 0.9 m and 2.6 m/s held) anywhere from just inside the curb (`PATH.left`: where the street's road surface ends,
    plus 0.57 m for your body) to 0.72 m off the buildings (`PATH.outer`), and you stay where you let go. Street
    furniture is solid: you slip round a trunk or pole on the side you're already on (`avoidProps`). Before
    (Oct 27 2026) there were only the two fixed lines below, both at least 1.35 m in from the curb, and you started on
    the left one, so ◀ did nothing and you couldn't get out to the left round people; on the narrow stretch at
    s 44-56 the two lines were 4 cm apart, right by the wall. The lines below are now only the bully's and the
    autopilot's.
  - **The two lines on the sidewalk** are built once from the street: the curb side of the sidewalk, the building
    line from the real building footprints (every 0.5 m along, 5 cm across), and the street furniture at body height
    (tree trunks 0.24 m, poles ~0.2 m, benches, bins, hydrants). Your body (with the bully's arms swinging: 0.42 m each
    side) keeps 0.3 m off the walls, the line never bends more than 0.35 m across per metre along, it moves in before a
    building corner and eases out after one, and it steps round trunks and poles in good time. The curb-side line sits
    at 0.12 of the room, the building-side line at 0.62 (0.9 hugged the facade). The first version read the crowd's
    2 m-step sidewalk band: your line twitched sideways every 2 m, it ran through three street trees, and at the corner
    of the building at s ~55 m the band jumped out before the corner had passed. The bully runs his own line at his own
    spot on the street (he used to copy your sideways position, which a few metres back was inside that building: 35
    frames, 0.26 m deep) and only closes onto you in the last few metres. Near the car you run up its driver's side
    1.6 m off its centre line (it's 1.08 m to its mirrors; at 1.15 m your shoulder ran 0.35 m into the car).
  - **The animation** blends a standing pose, the walk and the run by speed on one clock that moves with the ground
    you cover, measured off each clip as the speed a planted foot sweeps backwards (the run 1.44 m per clip second).
    The first version took one foot sweep as the whole clip, but the clip holds two strides: the legs ran at twice the
    speed you moved (12.6 steps a second at full speed, now 6.6) and the feet skated. Stopping now settles into the
    standing pose (`makeStandClip`: every joint at its average over the walk) instead of freezing mid-stride, and
    backing up plays the run backwards. `makeRunClip` meant to make the hips bob more but scaled the forward/back
    component (the rig is Z-up under a Root bone): the hips surged 0.2 m back and forth every stride; it now scales
    the height.
  - **Height** follows the ground under you and a step ahead on a short spring, so a 0.32 m curb (s ~76 m) is a step,
    not a one-frame pop of you and the camera.
  - **Bumps and the shove read as a stagger**: run into someone and you check to 45 % speed, rock back and sway, and
    they're knocked aside (`knock`, `shove` in `crowd.js`, eased back over ~2 s) instead of you running on through
    them. Shoved, you lurch forward, pitch over and recover over the 0.9 s; he eases to your pace as he closes instead
    of stopping dead from 5.3 m/s, and stops to gloat. The on-foot camera jolt is two quick smooth wobbles, not a new
    random 0.4 m jump every frame. Each runner has a soft shadow on the ground under them (their sun shadow is a couple
    of texels on a phone): without it, from up here, the facade 6 to 10 m further down the hill sat right beside you
    on screen and you looked pressed into the wall.
  - **The street sees you coming** (`react` / `evade` / `watch` in `crowd.js`; `updateFoot` hands the crowd you and the bully
    each step as `crowd.runner` / `crowd.chaser`: route-space s, d, speed). Before (Oct 27 2026) people only reacted after
    you had already hit them (`knock`). Now everyone on that sidewalk ahead of you is judged by **seconds until you would
    reach them**, not metres, so the warning distance grows with your speed (at full run 5.6 m/s a normal person notices
    you 1.6 to 2.1 s out, about 9 to 12 m; for the bully, who is shorter-fused, about 1.1 s). They first **turn to look**
    (and drop the phone), after a reaction time of 0.14 to 0.34 s (bully: +0.22 s) they **step aside**, and some (half)
    flinch with hands up and a small hop back. Where they step: just outside your predicted path (your sideways speed
    widens the gap a little) toward the buildings, or toward the curb only if the buildings side has no room; never
    through a wall, tree, lamp or bench (the gap is checked against `obst`, and `keepOut` is the last line of defence);
    they never leave the pavement (the building line is the limit, the curb edge is as far as they go). Once chosen,
    a person keeps to that side (no flip-flopping as you swerve round a tree); two people heading for the same side
    spread out instead of stacking (`spread`); a pair you run between part to either side; everyone **closes back up**
    about half a second after you (and the bully) have gone by. **One in five is distracted** (`late` in `traits`: notices
    at 0.62 to 0.9 s, about 3.5 to 5 m out; it used to be 0.2 to 0.34 s, 1.5 m out, which is closer than you can
    sidestep from, so every distracted person on the wall side was a hit for someone running along the building),
    so running into someone is rare, not impossible; those few still get `knock` and you still stumble.
    **The tight stretch** (the chase runs past a tree and a lamp where the pavement is under `ROOM` = 1.7 m wide, about
    s 42 to 58): there is no room for you and someone in your way to pass each other, and the closest you can run to the
    wall (0.3 m inside the band) is within bump distance of the wall edge people step to. So nobody stands on a
    stretch that narrow along the way to the car (`clearNarrow`, once at the start: a group standing there is moved to the
    nearest wider pavement, so the street is a few groups different on the chase stretch only; density elsewhere is
    unchanged), and a walking group that would step into one while you are within 70 m waits at its mouth until you
    have gone by (`hold` in `update`). The bully barges as before (he still `knock`s whoever is in his way and shoves through); the
    difference is that people in his path now scatter first, a little later than they do for you.
  - **A smoother, livelier crowd** (same models, colours, density): every person moves on critically damped springs
    (exact for any frame time) instead of a lerp that snapped when a group went single file; they turn at a limited
    rate (before, facing flipped in one frame, up to 174 rad/s; now at most 14 rad/s); the legs follow the ground
    actually covered (a step aside is a few quick steps, standing is a slow weight shift), so feet don't skate; they
    lean into a step and look up at whoever is running at them.
- **The on-foot camera** sits 10 m behind you, 6 m up and dead behind you (it sat 0.6 m to the left until Nov 11 2026, which drew a straight run 20 px right of centre). **Occluders:** nothing solid may stand between you and it or in its near-clip zone (a tree trunk once did): the line from you to the camera is tested against every wall and every prop circle grown by 0.3 m (`camHit` in `roam.js`, 2D; things within `ON_FOOT_CAM.skip` = 1.5 m of you do not count, a tree's canopy is not in the index). Blocked: the camera tries 0.6 m then 1.5 m to either side (an angle that eases over 0.25 s), else it comes in short of the obstacle (down to `ON_FOOT_CAM.min` = 0.3 m, rising as it comes in) and eases back out once clear (in 0.1 s, out 0.6 s). `tools-footctl/camclear.mjs` (196 spots, 0 blocked) and `camrun.mjs` (a straight run: biggest camera step 0.078 m a frame) prove it, looking 7 m ahead. The first
  version (6 m back, 3 m up, 1.6 m to the street side) had a signal pole beside the camera that hid you completely at
  the start, and once the bully was close he stood between you and the camera; from up here you, him and the sidewalk
  ahead stay in frame (checked at s = 14 to 84 m in the running game). Up there it rides through the street trees'
  canopies, so while you're on foot trees within 8 m of the camera aren't drawn (`NEAR_CUT` in `landscape.js`, a clean
  cut: a dithered fade turned into black speckle under the ink outlines). The driving camera keeps every tree.
- **Taunts** ("HEY! YOU!", ...) pop every 2.6 s while he's within 9 m, but not while you're down from a shove, not
  within a second of a "WATCH IT!", and any still floating are cleared when you get in, so they never pile onto the
  other messages.
- **The people** are the store's own character in 3D (`people.js`, `character.glb`: the rigged Tripo model from the
  commercial's Blender scene, decimated to 16k triangles, exported by `drive/tools/export_character.py`), with its walk
  and a run built from it at load time (`makeRunClip`), plus a standing pose (`makeStandClip`); see "How you move on
  foot" above for how they're played. **The arms swing** (`addArmSwing`, `ARMS` in `people.js`): the model's own walk
  barely moves them (the upper arms stay at the sides; from behind, the way the chase camera sees you, they did not move
  at all), so the walk and the run each get a swing at load time: each arm turns about the shoulder, forward when the
  opposite foot is forward (phase read off the clip's own feet), the elbow bends further on the forward swing (the run
  pumps: hand to the chest in front, behind the hip at the back), the shoulder rolls with 40 % of the swing so the tee's
  sleeve follows the arm, and the arms are tucked in 2 degrees. Forward is the average of both feet over the clip (one
  toe alone points ~11 degrees off). Measured on the arm joints at the bully's size: sideways 0.377 m in the run (0.401
  before), front/back of the hip 0.420 m in the run (0.366 before) and 0.383 m in the walk (0.222), so `BODY` (0.42 m,
  which also pads the obstacle boxes along the street) still holds (`tools-arms/width.mjs`). It runs on a private random generator, so the traffic's shared `Math.random` stream is unchanged.
  **The hands no longer drag the jeans** (`drive/tools/fix_character_weights.py`, run on `character.glb`): the scan's
  automatic skin weights tied ~350 jeans vertices around the pockets to the hand bones and ~370 vertices of each hand to
  the thigh bones, so each hand pulled a patch of jeans with it and each stride pulled the hands toward the jeans. Below
  the elbow every vertex is now either arm or body (by distance along the surface from sure seeds) and follows only
  its own bones; the few triangles the scan fused between hand and hip are split so the tee and jeans stay whole.
  The store's sprite sheets keep the walk as it is (the owner judged them fine); a bake with the same swing exists
  (`standalone/tools/arm_swing.py`, `CSD_ARMS=1`). The bully is the same model recoloured in the shader exactly as the
  store's sprite sheet is (white tee -> red, denim -> charcoal, red kicks -> black) and drawn taller.
- **The race.** When you get in he runs for his own ride (1.6 s), then comes after you at 17 m/s, shown only on the bar
  at the top (`.drive-race`: your head, his head, the STORE flag; `heads.png`). If he gets within 4.5 m he's **on your
  tail** ("HE CAUGHT UP!") and can't get past you; open a 60 m gap and you **shook him**.
- **What it decides.** `result.bully = { lead, caughtUp }`: your lead in seconds when you park (capped at 30). In the
  store (`csd.js`, `startStoreRun` / `bullyEnters`) he walks in through the door that many seconds into the run (at
  least 2 s; a "HE'S COMING" pill counts it down), or 1.4 s in, with a burst, if he caught up. Skip the drive and the
  store plays as before (he starts somewhere in the store and your first pickup sets him off).
- **QA:** `?qa&skipfoot` starts in the car with the old 3-2-1; `?qa&bot` runs to the car on its own, then the autopilot
  drives. Hooks: `__drive.foot` (`me`, `him`, `homeS`, `doorS`, `path` (`line(s, lane)`, `inner`, `outer`, `wall`),
  `lane`, ...), `__drive.race`. `__drive.manual = true` stops the live loop and `__drive.tick(dt)` runs one frame at
  exactly that dt without drawing, so a test can replay a phone's uneven frame times and measure every frame.

## Restart and the opening flyover

**RESTART (pause menu, between RESUME and SKIP DRIVE).** It ends this drive with `result.restart = true` (`finish()`, the same fade to black as every exit) and the host starts a fresh one:
`standalone/csd.js` (`startWithDrive()`, the same path as "Drive again" after BUSTED) and `public/drive/index.html` (`run()`). So a restart is exactly a fresh boot: the whole drive is built again from the files the page has already loaded
(no full reload; the files come from the browser's cache), on foot, the bully behind you, the clock, score, EBT, hits and race all new. Nothing is reset in place, because the traffic, crowd, planner, birds and signals all hold state that
was seeded at build time and a partial reset could never match a fresh start. What makes the second build identical to the first: `WIND.value` is zeroed at the start of `startDrive`, and `landscape.js buildStreetscape` re-seeds its park-tree
scatter (`seed = 7`; it used to carry on where the last build stopped, so a second drive in the same page planted different trees). The other module-level generators (`isoState` in animals / cars / people-alt / contact, `armRng`, `cardRnd`) only make three.js ids under `withoutRandom`, so they
change no layout. `finish()` also removes the `orientationchange` and `visualViewport` resize listeners it used to leave behind, and clears the message timer, so restarts do not pile up page listeners. `tools-restart/restart.mjs`
measures it (a seeded `Math.random` re-seeded at each drive's start: same call count, camera, runner, bully, traffic and the first 40 crowd positions as the first boot; listeners, WebGL contexts, audio contexts and frame timers do not grow across three restarts).

**The opening flyover (first start of a game only).** `drive.js`, "the opening flyover" (`FLY`, `buildFlight`, `flyCamera`, `endFly`): before the chase the camera starts high over the east end of Auburn Ave, dives past the EBT Corner Store, runs the street
back west past your parked car, then swings round you (and the bully behind you, both standing still) and settles behind the bully, which is exactly where the on-foot camera sits. About 4.8 s, a little slower at the start and the end.
Only the camera is new: it follows a Catmull-Rom path (keyframes along the real route, `route.at`) kept `FLY.clear` (5 m) over the highest roof, freeway deck or ground under it (`roofAt`, `surfAt`, `city.isFree`, looked at a few metres before and after each point so it climbs over a roof edge in time),
and the last 20% of the path is blended onto wherever the on-foot camera is now, so the hand-over has no jump (measured: the first on-foot frame after it is the same camera, to the last digit, as a start with no flyover).
While it plays `updateFoot` does not run (you and the bully stand; the chase clock, his chase and every hint wait), the street, crowd and traffic carry on, the HUD, hint and buttons are held off (`.drive-root.flying` in drive.css) and fade in after,
the stick is off, the overpass cutaway hole is off, and the sun's shadow box follows what the camera looks at. A tap, click or any key ends it at once on the on-foot start (`api.endFly()`). It does not play on a restart or after BUSTED (`retryNext`, set by `finish()`),
with reduced motion, with `?bot`, `?skipfoot` or `?nofly`, or under `?qa` unless `?fly` is added (so existing tests start on foot at once). Test hook: `__drive.fly` (`{ t, dur }`, null when over or absent).

## Controls (mobile-first: the game is played on phones)

You drive it: steering buttons bottom left, pedals bottom right, all held buttons. **Real steering** (it replaced the old
stiff one-lane-per-press steering, Nov 2026, after the owner asked for a car that steers like the reference clip instead of
jerking from lane to lane): holding ◀ or ▶ turns the steering value toward full lock (`STEER.ramp` 0.15 s) and letting go
returns it to centre (`STEER.release` 0.2 s). The car's nose angle to the road follows the steering value (`STEER.tau` 0.11 s
lag) and the side speed is speed x sin(nose angle), so it arcs across the road at an angle. How far the nose can turn
shrinks with speed (`maxYaw`: 0.40 rad at 5 m/s or less, 0.20 rad at 30 m/s), and it turns nothing standing still (`STEER.gate`,
full effect from 3 m/s; reversing, the nose swings the other way so ◀ still takes the car left). There is nothing to snap to:
the car stays wherever you leave it across the road, and when you let go the nose straightens back to the road's heading by
itself in about half a second (no counter-steer). Under full lock at speed the tail steps out a little (`STEER.slide`, up to 0.07
rad of extra nose angle, drawn only). The road's edges are the outermost lane's centre plus 0.4 m (as before); hitting one
scrubs a little speed, bounces the nose gently back out and gives a light haptic tick (`HAP.edge`); the wheel does not push
into the curb once you are against it. A tap (finger down and up between two frames) still steers: a press counts for at
least `TAP_MIN` (0.12 s). The physics is the same 120 Hz as before and the car (position and nose angle) is drawn between
steps. **What you see:** the front wheels turn with the steering value (`CAR_LEAN.lock`, 0.5 rad at full lock, less at
speed), the body leans out of the turn with the smoothed side acceleration (`CAR_LEAN`, at most 0.05 rad) and the tyres squeal
in a hard turn at speed (`sideSlip` in `drive.js`, from `car.ay`). The hit boxes are still the car's footprint along the
road (they do not turn with the nose).
**Measured response** (`tools-steer/steer.mjs`, 3.45 m lanes, software WebGL, same on main + PR #77): nose turning 0.03 s (10 m/s) / 0.05 s (25 m/s) after the press; peak nose angle 0.38 rad (21.7 deg) at 10 m/s, 0.22 rad (12.6 deg) at 25 m/s, reached in about 0.32 s; holding across one lane takes 1.1 s at 10 m/s and 0.8 s at 25 m/s; after letting go the nose is within 0.02 rad in 0.38-0.45 s and within 0.005 rad in 0.53-0.60 s, with no wrong-way overshoot; the car centre never went past the road edge (closest -0.046 m). **Autopilot (`?bot`) and the opening:** with no `steerIn` the car steers itself toward
`car.targetD` (`STEER.seek`: it asks for a side speed of 2.2 x the distance left, through the same steering, nose and curb
rules). The bot writes `targetD`; so does the pull-out after getting in (`pullOut` in `drive.js`: your car sits at the curb
and swings out into the travel lane by itself until you steer, 4 s at most; the parked cars within `PULLOUT_CLEAR` 17 m ahead of
its space are removed so the swing has the room it needs).
The camera sits behind the car (rear third-person chase view): about 8 m behind and 3 m up at a standstill, easing back
and up with speed, aimed ahead of the car so the car sits in the lower part of the screen with the street ahead in
view. It follows the car across the road (nothing in the camera was changed for the new steering).

The realistic look (the default) has its own, closer and lower chase camera (`CAM_R` at the top of `drive.js`: 6.8 m behind
the car's centre plus 0.03 m per m/s, 2.8 m up with no speed term). It is aimed by where the car lands on screen (the car's
rear-bottom edge sits 77% of the way down the screen, `CAM_R.yCar`; on phones the view offset's tenth is allowed for, so the car sits there on screen too) instead of at a point up the road, and it carries along with the car's
own forward movement each frame, so the follow's usual lag (speed / 6 m) is gone and the car keeps nearly the same size at
any speed (the 0.03 m per m/s of `backV` puts the camera about 7.6 m back at top speed, so the car shrinks about 10%). The
camera is carried up and down with the road's height under the car as well (the route's ground height at the car's drawn
position, not the car's own body height, which would pass every curb and seam into the frame), and after the easing the 2.5 m
of air under the camera is applied again where the camera really is (on the Luckie St climb at 20 m/s it measured 1.8 m
without that and 2.5 m with it). The comic look keeps the 8 m / 3 m camera above, untouched.

Realistic look only (`guide.js`, built only when the realistic look loaded): two red lines on the road ahead of the car,
one each side of it, that run straight ahead from where the car is (they move across the road with it; with `?bot`, along its line) and bend in to the parking
space for the last 45 m; amber chevrons through the route's one real bend (about s 150-225); and, behind the `?pullin`
flag (off by default), three pull-in chevrons before the space. The HUD is a racing bar (`HUD_HTML_REAL`, CSS under
`.drive-root.real`): POSITION / TIME / CHECKPOINT on top; EBT, the race to the store, SPEED and the distance below. The comic
HUD markup is unchanged.

(Code: `runner.js` `STEER` + `RunnerCar.step`; `drive.js` `steerIn` / `tapHold` / `pullOut`, `CAR_LEAN`, the wheel and lean lines beside `carRig`, the camera rig.)

| Phone | Keyboard | Action |
| --- | --- | --- |
| **◀ / ▶** | ← / → or A / D | Steer: hold to turn, let go and the car straightens; a light haptic tick when the curb is hit |
| **GAS** | ↑ / W | Accelerate (to 67 mph; corners cap it). Off the gas the car coasts down |
| **BRAKE** | ↓ / S | Progressive brake; keep holding for half a second at a standstill to **reverse** (to 11 mph) |
| **HORN** | Space / H | Anyone on foot in your path up ahead hops clear, dogs bolt, the crowd flinches |
| SKIP | | Skip the drive |
| PAUSE (top right) | P / Esc | RESUME, **RESTART** or SKIP DRIVE (see "Restart and the opening flyover") |

## Sound

The engine uses real V8 recordings (on-throttle and off-throttle loops), pitched by rpm and
crossfaded by throttle, over an 8-speed automatic with audible shifts. **It's subtle, like GTA** (Nov 2026): the
whole engine plays at half of the 37%-of-original level it had (`ENGINE_LEVEL` in `audio.js`), and off the gas
(idle, coasting, cruising) the off-throttle loop is at 30% of its old share (`OFF_SHARE`), so you hear a faint rumble
until you press GAS and the engine pulling when you do. The tire squeal, screech,
horn, token clink and crash (sheet metal, plus glass on big hits, over a low thump) are recordings
too.

**The whole soundscape is mixed like GTA** (Nov 2026, the owner: "everything like GTA as far as the soundscape: the engine,
noises and SFX"): the car is the loudest steady thing, effects punch but never blast, ambience sits underneath. Every sound has a
named gain constant at the top of `audio.js` (a multiplier on its old gain). The levels are measured by
`tools-engine/sfx_levels.mjs` (renders `DriveAudio` itself offline, through its own master compressor, no game boot, a few seconds)
and `tools-engine/sfx_levels.py` (loudest 400 ms, K-weighted, in dB against the engine cruising on the gas = 0 dB; crashes by peak
against the engine's peak). Targets, and the constant that sets each: distant horns -18 (`FAR_HORN`), your horn +1 (`HORN`), honk at
you -4 (`HONK_AT`) with its skid -6 (`SKID`), tyre squeal -4 (`SQUEAL`), full crash peak +4 (`CRASH`), small bumps -8 (`BUMP_CURVE`:
a hit of power p plays at p^1.36), token -10 (`TOKEN`), win chord -6 (`CHIME`), near-miss whoosh -12 (`WHOOSH`), streetcar bell -10
(`BELL`), police siren -2 (`SIREN`). The city rumble (`RUMBLE`) was left at the owner's -75% pick; it measures about -11 dB, above
the -18 dB the other sounds were aimed at. Worst case (siren, crash, horns, skid, bell, chord and the engine flat out together)
peaks at -19 dBFS at the master. To re-measure after touching a gain: serve `public/` (`node scripts/serve.mjs 5301`), run
`node tools-engine/sfx_levels.mjs http://localhost:5301 <dir>` then `python3 tools-engine/sfx_levels.py <dir>`; it marks any sound
more than 2 dB off its target. `tools-engine/rec_mix.mjs` records the 60 fps drive with this sound for a before/after video.

Sources and licenses are in `public/drive/sfx/CREDITS.txt`. The V8 is CC BY-SA 4.0
(DerMeehdrescher / Meehdrescher Studios) and **needs a credit in the game's credits**; the rest is CC0.
`drive/tools/build_sfx.py` cuts, normalizes and makes the loops seamless (349 KB total).

**Look** (`look.js`, one full-screen pass): GTA Chinatown Wars comic style for the whole world.
- Ink outlines on silhouettes (depth jumps) and on creases (Laplacian of 1/depth: building corners, roof lines, car
  panels, curbs).
- Light cel banding and lifted, sunny light.
- A saturated custom tone map (Khronos Neutral shoulder, +40 % saturation, a touch of contrast) instead of AgX.
- A comic building palette: warm brick, pastel stucco, coloured offices, teal glass.

The camera's near plane is 2 m (it was 4 m for the overhead camera; the chase camera keeps 2.5 m of air under itself, and the road at the bottom of the screen then never comes nearer than 2.6 m, measured along the whole route).

## Budgets (hard limits)

The store level has to stay smooth, so the drive has to earn every byte.

| Budget | Limit |
| --- | --- |
| Drive download, total (compressed) | **≤ 8 MB** |
| First playable chunk | **≤ 3 MB**, prefetched while the title/intro plays |
| `standalone.html` | **+0 MB**. The drive is not embedded; offline builds skip straight to the store |
| Frame | 60 fps on a mid-range phone: ≤ 150 draw calls, ≤ 500k visible tris |
| Textures | KTX2 (Basis), shared trim-sheet atlases, ≤ 2048² |
| Geometry | glTF + meshopt, merged per city tile, LOD for anything past ~150 m |

The drive's code and assets load on demand (dynamic `import()` + fetch). Nothing is added
to the store level's startup cost.

## Frame rate: keeping the drive smooth on phones

The drive felt choppy because of two things: every frame drew far more than the screen could show, and every so
often one frame froze for a quarter of a second to three seconds. Neither changed how anything looks; the fixes below
were each checked by rendering the same moments of the same run (same random seed, same frames) before and after:
the pictures match pixel for pixel (see "Same picture" below).

**What a frame cost before** (measured in the game, phone portrait, 1.5× pixel ratio, driving on Luckie St):
about 3 million triangles and ~360 draw calls a frame, 610k of the triangles in the sun's shadow pass. Most of it
was out of sight: every road, curb and the whole terrain of downtown were one mesh each (so all of downtown was drawn
whatever you looked at), the lawns of every park a kilometre or two off were drawn triangle by triangle, and all
~100 parked and moving cars went through the shadow pass although only the ones near you can cast a shadow you see.

What changed (code, then what it does):

- **The city is drawn in tiles** (`city.js` `tileForCulling`/`splitMesh`). The big static meshes (roads, curbs,
  terrain, lawns and lots, the freeway, and anything else over 30k triangles) are also drawn as 300 m square tiles,
  so three.js skips every tile the camera, or the sun's shadow camera, can't see. The tiles share the original's
  vertex data (each tile is only its own list of triangles, in the original order), and the originals stay in the
  scene hidden, so raycasts and the QA scanner still find them by name. About 40% fewer triangles a frame.
- **Ground cover past the end of the fog is skipped** (`city.js` `cull`, called from `drive.js` just before each
  render). Lawns, lots, streets, curbs, crosswalks and contact shadows lie flat on the terrain, and past the fog's end
  three.js paints them in nothing but the fog colour, the same colour as the terrain under them, so they are left
  out there. The distance accounts for the fog being measured along the view direction (screen corners).
- **Grass tiles that have sunk flat are skipped** (`landscape.js` `buildGrass` → `userData.cull`): tufts sink into the
  lawn 40–55 m out, so a tile entirely past 55 m draws nothing; it is no longer sent to the GPU.
- **Only cars that can cast a shadow go through the shadow pass** (`runner.js` `World.render` + `shadowSplit`;
  `crowd.js` `render` on desktop, where the crowd casts shadows). Instances inside the sun's 220 m shadow box (+25 m
  to spare) are written first in each instanced buffer and the shadow pass draws just that run. Shadow-pass triangles
  roughly halve.
- **Bird flocks no longer freeze the game** (`city.js` `rayTargets`, used for `roofAt` in `drive.js`). Placing a
  flock fires ~13 straight-down rays per try to find the roof heights along its path, and each ray tested every roof
  in the city and the whole freeway (~100k triangles): 0.2–3 s frozen frames, several times a run. The same meshes are
  now cut into 32 m ray tiles, so a ray tests only what's under it; the heights found are the same.
- **Parked things aren't re-seated every frame** (`runner.js` `World.render`): seating a car or cone on the road reads
  the road triangles under its four corners. Things that haven't moved keep the answer (same inputs, same pose):
  ~300 road-height lookups a frame became ~80. The lookup itself (`surface.js` `TopSurface.top`) now skips
  triangles by their bounding box before the exact test (same answers).
- **Less sent to the GPU every frame**: instanced buffers upload only the instances drawn (`runner.js` `uploadUsed`;
  the crowd's buffers hold the whole route's ~500 people), the spark/debris effect skips its 600-particle sweep and
  upload when nothing is flying (`fx.js`), and the city's matrices are worked out once instead of every frame
  (`drive.js`, `matrixAutoUpdate = false` on the city and storefronts).
- **No canvas MSAA** (`drive.js` renderer `antialias: false`): the scene already renders with MSAA into the look pass's
  own target (`look.js`); the canvas only receives one full-screen quad, so its multisampling was pure cost.
- **No mid-drive shader builds or texture uploads** (`drive.js`, before the first frame): `compileAsync` builds every
  material's shader up front (the first EBT token, hazard ring, crash sparks and debris each used to build one the
  moment they first appeared), and every texture is sent to the GPU up front (the lawn photos used to upload when the
  first park came into view).
- **Steadier motion** (`drive.js` `frame`): the world steps by requestAnimationFrame's timestamp (the frame's own time)
  instead of whenever the callback happened to start, and the HUD only rewrites text that changed. The crowd's walk
  round street furniture looks only at the furniture near each group (`crowd.js`, binary search; same choices).
- **Adaptive resolution** (`drive.js` `adaptRes`): if frames run slower than 60 a second for 1.5 s, the pixel ratio
  steps down by 0.25 (never below 1 pixel per CSS pixel, so a 1:1 screen never changes), kept only if frames then get at least
  10% faster within 2 s, otherwise put back and left alone for 30 s (doubling each time: iOS Low Power Mode caps at
  30 fps whatever the resolution). It steps back up after a while of fast frames. A phone that keeps up never changes.
  Off with `?qa` or `?fixedres`. Test hook: `__drive.adaptRes`.

**Measured result** (phone portrait, 390x844, same seeded run before and after, in-car at points along the route; the
count is what the renderer reports for one whole frame, shadow pass included):

| Where on the route (s, metres) | Triangles before | after | Draw calls before | after |
| --- | --- | --- | --- | --- |
| On foot at the start (92) | 1.78 M | 1.03 M | 207 | 233 |
| 60 | 1.69 M | 0.93 M | 199 | 229 |
| 224 (busiest) | 2.94 M | 1.85 M | 326 | 371 |
| 449 | 2.75 M | 1.89 M | 300 | 338 |
| 673 | 2.40 M | 1.52 M | 260 | 292 |
| 898 | 2.06 M | 1.02 M | 219 | 249 |
| 1088 (at the store) | 1.91 M | 0.78 M | 214 | 237 |

Triangles fall by 35-60% (the GPU's work, which is what makes a phone choppy). Draw calls go UP by about 12-15%: a big
mesh drawn as tiles is a few draw calls instead of one. That is a deliberate trade (a draw call costs the phone's CPU a
few microseconds; a million triangles costs its GPU milliseconds); the render-submission time on the CPU measured the
same to about 1 ms higher in the middle of the route. Shader programs: 46 at the start of the drive growing to 51 as
things first appeared (five builds mid-drive) before; 48 built up front and one more later (a shadow-depth variant that
first appears near the store, which `compileAsync` doesn't cover) now. The longest single-frame freeze in a full
run of the game's code (rendering skipped, so this is JS only) fell from 1,150 ms (a bird flock being placed) to
about 90 ms, and the bird-flock cost from 0.69 ms a frame on average to 0.11 ms. A full QA-bot run
(`?qa&bot`) arrives, parks cleanly and scores the same before and after (`__drive.result` identical).

**Same picture:** the same moments of the same run (frames 60, 400, 1200, 1500, 1900, 2400, 3000, 3600: on foot, driving, parked)
rendered before and after are identical pixel for pixel; the largest difference anywhere is one shade of one colour
channel on 1 to 2 pixels out of 740,610 in two of the frames.

Still over the 500k-triangle budget above on the busiest stretches (~1–1.9M on a phone): the lawns' terrain-following
subdivision (every lawn triangle ≤ 4 m, ~500k triangles of park within the fog), parked cars (~2,700 triangles each,
~75 in view), trees and the crowd. Cutting those further means level-of-detail models, which change how distant things
look; not done.

**How to measure:** a seeded, virtual-clock run of the drive (`?qa&bot`, Math.random and every timer replaced so each run is
the same frame for frame), `renderer.info` read right after the main render for triangles and draw calls, and snapshots
of the same frames compared pixel by pixel. Software WebGL (SwiftShader, as in a cloud session) can't say what a phone's
GPU does, so the counts and the JS time are the evidence; a real-phone frame time was not measured.

## Hero storefronts

The facade art comes from the intro video's designs, repainted as straight-on elevation textures
(Higgsfield `gpt_image_2`, with intro frames as reference). They are stored in `drive/art/facades/`
as 2048 px JPGs. Each shop is a real box: CC0 brick sides (Poly Haven, `fetch_pbr.mjs`), a roof with a
parapet cap and rooftop units (the original overhead camera mostly saw roofs), and a modeled awning and sign
board UV-projected from the same facade image, so paint and depth line up.
**To fix before shipping:** the EBT facade shows real chip brands in the window. Paint them out.

## Wide sidewalks (`setback.js`)

The owner found the walk between the curb and the shops too skinny. There is no sidewalk mesh: the terrain (sidewalk texture) fills what the roads, curbs and lawns do not, so the walk is whatever lies
between a curb and the first wall. The streets are unchanged; the buildings move back.

- **Measured** (`tools-walk/widths.mjs`, ray from the curb's outer edge to the first wall): route median 3.37 m, min 0.2 m; the corner store's side about 0.4 m; side streets median 4.2 m. After:
  route median 5.6 m, min 5.5 m; store about 5.7 m; side streets median 5.6 m. `SIDEWALK.W` (5.5 m, `setback.js`) is the clear walk from the back of the curb; one number.
- **How.** `widenSidewalksSteps` (called first in `buildCitySteps`, before anything reads `W.buildings`) takes each drawn building's footprint minus the corridor of every curbed street (a capsule along the
  street's centre line out to half-width + 0.3 curb + W; the route's own road from `route.HW`, every curbed non-elevated OSM road from world.json). Polygon difference (vendored `polygon-clipping`), so a
  footprint is only ever cut: it cannot overlap a neighbour or poke into a cross street, and fronts line up. A sliver (under 18% or 20 m2 left) is moved back whole; a footprint under 60 m2 with nothing left is
  dropped. Canopies, raised floors, skyline silhouettes and the hero lots are skipped. No `Math.random`, no three.js: pure numbers, so the walls, roofs, contact shadows, the free-spot grid, `roam.js` walls and
  the crowd's walls all follow with no other edit (about 0.6 s of work, sliced by `steps.js` in the prepared build).
- **The hero row at the corner store** is hand-built, not in `W.buildings`: `setBackHero` (`city.js`) moves its nodes (`HERO_`, `ROOF_`, `PARAPET_`, `RTU_`) back by the same distance and stretches the slab
  `SIDEWALK_*` to the new front, and moves the street sign pole onto the walk (now a collision pole, `pole` in `roam.js` `PROP_R` and `crowd.js` `FURNITURE`). The door's x, the parking spot and the route are unchanged.
- **People** (`corral.js`): the walk band is capped at `hw + 6.5` (was `hw + 4.65`) where a wall is that far away.
- Comic and realistic looks share the geometry. Lamps and trees stay where `landscape.js` puts them (curb side). Tests: `node tools-walk/setback.test.mjs`, `node tools-roam/collide.test.mjs`, stills `tools-walk/shots.mjs`.

## World integrity (nothing sinks, floats or pokes through)

Everything that can stand on something follows one set of rules:

- **One height function.** `makeGround()` (city.js) resamples the DEM onto an 8 m grid, and
  `ground(x, y)` interpolates it with exactly the triangles the terrain mesh is built from. A thing placed at
  `ground()` is on the rendered terrain.
- **One height stack** (`levels.js`): terrain −0.05, lawns/lots +0.02, streets +0.14 (+ class bias), the
  route road +0.17, curb tops +0.29.
- **Roads are draped per vertex** (columns ≤1.5 m, rows 1–4 m, denser where the terrain bends). A final
  pass raises any road triangle whose centre or edge midpoint would dip under the terrain.
- **Sharp corners are split into separate pieces** with a pavement pad at the elbow, so ribbons never
  fold over themselves. Every junction is filled with a draped pad.
- **Freeway:** deck heights are propagated from OSM bridge spans at a 5 % grade and capped at 6 % from any
  point where a ramp meets a street, so ramps land at street level. `deckTop()` puts high decks on a
  shared, blurred grade surface (overlapping decks line up) and blends low ramp ends down onto the ground.
  Where a ramp merges under another deck by less than 2 m, it is lifted onto it to form one surface.
- **Vehicles read the real triangles.** `surface.js` bins every drivable triangle into a grid, and the
  player car, obstacles and all traffic sample the actual rendered road/deck under their four wheels
  (`standOn`: height, pitch and roll, settled so no wheel is below the surface). Cones and barricades
  stand on the rendered road too.
- **Traffic stays on its road:** each vehicle gets a lane offset that keeps its whole body on the road
  (ramps get extra edge clearance, and buses stay on city streets). Cross traffic waits behind a stop
  line that scales with vehicle length, is solid if it's in your road, and never uses the route's own
  street.

**Scanner:** open `/drive/index.html?qa`, then run
`(await import('./integrity.js')).scanWorld(__drive)`. It checks:

| Check | Last result |
|---|---|
| Route and street surfaces are the top surface, never terrain or lawns | 66,771/66,771 |
| Every vehicle's wheels are within 10 cm of the surface (buses may hang up to 20 cm on a crest) | 2,325/2,325 over 32 checkpoints |
| Cones, barricades and panhandlers stand on the road | included in the wheel count |
| Every lane a vehicle can be given keeps all wheels on its road or deck | 2,620/2,620 |
| Street props stand on the ground | 2,246/2,246 |

Run it after any change to world building.

## City life

Everything is modelled in `blender_props.py` (no logos, lettering or insignia on any of it); look-dev render:
`blender_render_citylife.py`.

- **Traffic mix:** about 1 in 10 cars is a white driverless robotaxi (roof lidar dome, fender and corner sensor
  pods) and 1 in 20 is a black-and-white police cruiser (light bar, push bar). Both drive, park and queue like any
  other car, and you can hit them like any other car.
- **BUSTED:** drive into a police car (above a crawl; a scrape while you're stopped is just a crash) and the run
  ends. The cruiser lights up (a cruiser coming across a side street stops dead: its pace `vd` and speed `vs` are zeroed), backup pulls in behind you with its siren going (it stops behind any traffic queued up behind you, never through it), an officer walks to your window (he starts out from up to 60 m back and jogs if it is far),
  and the card reads "BUSTED: you're going to jail". *Drive again* restarts the drive (the full game never drops
  you into the store after a bust). The result has `busted: true`.
- **Stray dogs** amble along the sidewalks with sniffing stops. Now and then one trots across the street in front
  of you, 2.3–3.6 s ahead and only when it's on screen and no traffic is about to reach that spot, so it's always
  a fair dodge. Hit one and it bolts clear: a scare ("WATCH IT!"), never an injury.
- **Water sellers and panhandlers work the red lights** (`planCorners`). At about 85 % of signalised junctions,
  one or two kids selling cold water (cooler on the corner) or a panhandler with a sign waits on the corner. A
  beat after red they cross at the crosswalk in front of the stopped cars and walk down the lane line, up to your
  window if you're stopped nearby. After green they linger, head back up the line and cross to the corner once
  there's a gap, right across anyone pulling off. Traffic stops for them; you have to as well.
- **Birds** (`birds.js`), pure scenery that casts shadows:
  - Rock pigeons, American crows and grackles peck about in the gutter along the curb, in gaps between parked cars
    and clear of tree canopies. They burst up and away down the street as you drive up, or when you honk.
  - Flocks also cross the street overhead, just over the roofs on their path (raycast against roofs, freeway decks
    and landmarks).
  - Birds are drawn a little over life size so they read from the chase camera.

## Trees and lawns (beauty pass)

Built the way game foliage is built, from CC0 Poly Haven scans (`drive/tools/fetch_foliage.mjs` downloads them
into `drive/art/foliage/`; photo-scanned tree models run 0.3–17 M triangles, far too heavy for phones):

- **Leaf clusters** (`make_leaf_atlas.py` → `tex/leaves.webp`): 4 twig tiles composed from the `island_tree_02`
  leaf scans. Every leaf's stem base sits on a node of its twig and the blade points away from it (alternate
  leaves, leaning toward the tip, with a terminal leaf); leaves are never scattered loose.
- **Trees** (`blender_trees.py` → `trees.glb`): a bark trunk with branches plus a canopy of leaf-cluster cards on
  the crown's shell. `tree_round` (110 cards) and `tree_upright` (72 cards), about 0.6–1k triangles each. Vertex
  colour R is height in the canopy and drives the wind sway (`WIND`, advanced in drive.js). Instanced in 150 m tiles
  so the camera and shadow pass skip the tiles they can't see.
- **Lawns:** the `leafy_grass` photo plus its normal map, graded to a late-summer green in the shader, with
  world-space noise for lusher and drier patches, so it never looks tiled. Cover is draped adaptively: triangles
  split where the terrain bends under them, so the cover never dips below the ground.
- **Grass tufts** (`make_grass_atlas.py` → `tex/grass_tuft.webp`): strips of `grass_bermuda_01` plants on crossed
  cards, only on lawns within 55 m of the drive (about 3.7k on desktop, capped at 16k on phones). They sway
  and sink into the lawn from 40–55 m out, so nothing pops.

## Runtime (public/drive/)

| File | Role |
| --- | --- |
| `drive.js` | `startDrive({ mount, onDone })`: loader, scene, loop, HUD, parking, arrival, QA hooks (`window.__drive`) |
| `city.js` | the height function, the OSM buildings (procedural facades, roofs, rooftop units), and orchestration |
| `roads.js` | street and route surfaces (markings in the shader), junction and corner pads, curbs, crosswalks, and the freeway (deck, barriers, soffit, pier bents, the overpass cutaway). **Deck headroom:** world.json gives every bridge node 7 m (`DECK` in `build_world.mjs`) over a 120 m-blurred grade (`ground.grade`), which irons out the street's own hump (the route climbs a 4.9 m ridge under the Connector, so the slab used to clear it by 1.9 m and a bent cap by 1.0 m); `raiseDecks` measures the clearance over every street under a slab (both edges and the middle) and builds `ground.deckLift`, a smooth height field (4 m grid, falling off at about 2 % extra grade) that `deckTop` adds to every deck (faded in with the same 1-5 m blend as the grade, so ramps still land; decks under 5 m high are left alone), until the slab is `DECK_CLEAR` (5.3 m, 5.4 m measured over the route) over the road, bent caps 4.3 m. **Piers:** `planBents` puts a bent about every 26 m but slides it along the deck, or pulls its columns inward, until no column is within a curb of a street or inside a lower deck's roadway, and not further than 40 m from the last (two bents over the 22 m motorway at (-290, 625) are 41 and 42 m apart because no ground on that line is off the road); `freeway.piers` is the one list of column positions and `roam.js` builds its pier circles from it. The cutaway is only used on foot (that camera is 6 m up and inside the slab); while driving it is off, because the camera is never inside the slab now (see `drive.js`). |
| `landscape.js` | terrain mesh, parks/lawns/lots, grass tufts, contact shadows, streetscape (trees, lamps, signal masts, benches, bins, hydrants, shelters) |
| `levels.js`, `surface.js` | the height stack, `standOn`, `deckTop`, and triangle height queries |
| `sky.js` | sky dome and generated environment lighting |
| `crowd.js` | procedural sidewalk crowd: parametric person, GPU walk cycle, group behaviour |
| `corral.js` | where pedestrians may stand: exact wall clearance every 0.5 m, other roads cut out, the hero row's real walls |
| `signals.js` | the route's traffic signals: green-wave timing, stop lines, lamp overlays, cross-traffic gates, HUD light |
| `birds.js` | pigeons, crows and grackles: pecking flocks that take off as you pass, flocks crossing over the roofs |
| `tram.js` | Atlanta Streetcar: embedded rails from OSM, the westbound car on its real track, platform dwells, bell |
| `integrity.js`, `autopilot.js` | QA only: world scanner; player-like autopilot with hit and pop-in audits |
| `runner.js` | route space (RouteFrame), the auto-driving car, obstacle/scenery/traffic population, collisions, instanced rendering |
| `traffic.js` | how every car drives: IDM car-following, lane changes, giving way to the player and the runner, the work-zone flagger (pure logic, no three.js) |
| `audio.js`, `sfx/` | recorded engine and effects mix |
| `props.glb` | traffic, bus, panhandler, cyclist, cones, barricade, sign (vertex colour; white = per-instance tint) |
| `weather.js` | live Atlanta weather → sky, sun, shadows, haze, wet roads |
| `hero.glb`, `car.glb` | Blender exports (meshopt + WebP). The player car is the user-supplied "Crimson Demon X" model (`drive/ref/car/`, dimensioned to the production Challenger SRT Demon, no badges); `drive/tools/blender_car.py` turns it nose-forward, puts the origin on the rear axle, decimates 78k to 36.5k tris and keeps the `*_STEER` / `*_SPIN` wheel pivots; the runtime rolls the wheels and holds the steer pivots straight (lane changes slide the whole car) |
| `vendor/` | three.js r186.1 (MIT), imports rewritten to relative paths so no import map is needed; meshopt decoder 1.3.0 (MIT); GSAP 3.15.0 (GreenSock standard no-charge license) for the HUD's motion |

**Game hook:** in `standalone/csd.js`, TAP TO START shows the drive's how-to-play (`ovDriveHow`, a plain
black screen). START DRIVE calls `startWithDrive()`, which dynamic-imports `./drive/drive.js` and runs the drive.
When it ends, `showStoreHow()` shows the store's how-to-play (`ovHow`, also plain black), and START RUN calls
`startStoreRun()`: `startRun()`, then the drive bonus. "Run it back" skips the drive and both how-to-plays. If it's
offline, opened from disk, or `?nodrive` is set, TAP TO START goes straight to the store's how-to-play, so the
single-file build stays drive-free. The drive's code is prefetched while the title screen is up. How each screen
hands off to the next (loading screens, fades, what's hidden when): `docs/FLOW.md`.

**QA:** `/drive/index.html` is a standalone harness. Add `?qa` to either page to drive the loop from a
timer, since hidden tabs pause `requestAnimationFrame`.

**Autopilot:** `/drive/index.html?qa&bot` plays the run like a player (`autopilot.js`, never loaded by the
game). It drags into the clearest gap within 3 s of road, brakes when every gap is closing, honks at
panhandlers and pulls to the curb for the park. It runs muted; add `&sound` to hear it. The report is in
`__botReport` and on the finish screen. It lists every hit, plus pop-in, pop-out and teleport audits
(anything appearing, vanishing or jumping while on camera), stalls, off-road moments and script errors.
A healthy run parks clean with 0 hits and 0 pops.

**Spawning rule:** nothing appears or disappears on screen (`World.visible` tests the camera frustum).
- **Cross traffic** starts at an off-screen point of its street, at least 18 m from the route. OSM splits
  ways at junctions, so a way's first point is often inside our road.
- **At the end of its way** it continues onto the connecting way, preferring the same street name, and
  never onto the route's own street or off a deck.
- **Oncoming cars** spawn beyond the edge of the screen.
- **Pedestrians** re-enter off-screen.
- **Despawns** happen only out of view.

Current download: about 3.7 MB of drive files (assets and code; the player car is 0.78 MB) plus about
0.9 MB of three.js (≈0.25 MB gzipped). That is over the 3 MB first-chunk target but well within the 8 MB
budget.

## Asset pipeline

Every step is a script checked into `drive/tools/`, so the world can be rebuilt from
scratch rather than hand-tweaked.

1. **Data:** Overpass (OSM) extract → `drive/osm/auburn.json` (git-ignored raw data).
2. **World build:** `build_world.mjs` converts OSM plus a sampled elevation grid into
   `world.json` in local metres (origin = store, +X east, +Y north), with building
   heights, road classes and widths, bridges and layers, and the route polyline. Blender
   and the game engine both read this one file.
3. **Blender (via `drive/tools/bl.py`):** blockout from `world.json`. Then hero
   storefronts and landmarks, procedural facades for the rest (floor count → window
   grid on trim sheets), and prop scatter.
4. **Bake:** AO and bounce light baked in Cycles. The sun and shadows stay real-time
   so they can follow the weather.
5. **Optimize/export:** LODs, merge per tile, glTF → `gltf-transform` (meshopt + KTX2).
6. **Engine:** three.js (WebGPU with WebGL2 fallback) + Rapier, as a lazy-loaded
   scene module in the main game.
7. **QA:** scripted browser run (as in `tests/qa.mjs`) plus screenshots.

`drive/tools/bl.py` talks to the BlenderMCP add-on socket directly (port 9876). It is used
for long jobs such as imports and bakes, where the MCP bridge times out.

## The realistic look (the default) and the comic ink look (`?look=comic`)

The drive has two looks. **The realistic look is the default.** The comic ink look is `?look=comic` in the URL, or
`startDrive({ look: 'comic' })`; `?look=real` forces real (the URL always wins over the option). `mode.js` holds the switch
(`look.real`, `hooks`, `fallbackToComic()`); `real.js` and `real-post.js` are only downloaded when real is on, with
`tex/real/*.webp` (1.5 MB, credits in `tex/CREDITS.txt`, built by `drive/tools/build_real_tex.mjs`). The comic code path is
unchanged (`snapshot()` with `?look=comic` is pixel-identical to the comic look before the realistic one existed).

- `real-post.js` (`RealLook`, same API as `Look`): the scene renders into the same half-float MSAA target, then a depth-based AO
  (half resolution on phones), a bloom mip chain, aerial haze, Neutral tone map, sRGB output, a light grade (on the display values) and dithering in one final pass.
- `real.js`: `upgradeCity` (PBR facades from the building's own style and colour, worn asphalt, concrete curbs, leaf lighting),
  `propMaterial`/`propGeo` hooks in `runner.js` (traffic cars and props become clear-coated paint, glass, rubber, lamps by part
  class, with baked AO), `upgradeCar` (the player's car), `upgradeCharacter`, `shadows`/`placeSun` (a 124 m box on 2048 px on phones,
  following the car, snapped to whole texels), `tuneWeather`.
- `sky.js` `REAL_FRAG` (clouds, sun glow) is used when `real` is passed through `weather.js`. Below the horizon it is only ever seen through a gap in the ground, so it is plain pavement grey there.
- `real.js` `faceTerrainUp`: `landscape.js` builds the terrain wound face-down, so in the comic look it is back-face culled and every bare patch of ground (the sidewalk strips) shows the sky dome behind it. The realistic look flips the winding and normals once, so the terrain is a surface that takes the pavement material, the sun and the shadows.
- Light: see "Real-time light" below (the sun follows the clock; `tuneWeather` now reads `scene.userData.light` from `daylight.js`).
- Adaptive resolution (`adaptRes` in `drive.js`) drops AO first, then resolution, and restores resolution before AO.
- QA only: `?qa&wx=rain|overcast|fog` forces the weather.
- Concrete albedo (`real.js` `groundPatch` / `curbPatch`): the sidewalk is `diffuseColor * 0.4` and the curbs `* 0.30` (the curbs' vertex colours are 0.55-0.8, so a curb top is about 0.24 albedo against the sidewalk's 0.22). Curbs were `* 0.9` (0.72 on a sunlit top), which put them far over the bloom threshold: a bright glowing strip between the road and the sidewalk. Both now stay under it (sunlit curb top about luma 170-200, sidewalk about 150-175). Keep new pavement tints in that range.
- If `real.js` or its textures fail to load, `drive.js` catches it, calls `fallbackToComic()` (mode.js) and the drive runs exactly as the comic look; everything downstream keys off `RL`.

## Real-time light (realistic look only): the sun over Auburn Avenue, right now

The realistic look lights the drive for the moment it is played, on Auburn Avenue (33.7554 N, 84.3777 W). The comic look is untouched (it keeps its fixed mid-afternoon sun; `applyWeather` in `weather.js` only takes the new path with `real`).

- **The sun** (`daylight.js` `solar`): NOAA's solar-position formulas (equation of time, declination, hour angle, refraction) for the device's clock, `Date.now()` (the same instant everywhere, so the time zone is irrelevant to the sun; no time is ever fetched, a wrong device clock is used as it is). Checked against Atlanta on Nov 16 2026: noon elevation 37.1 degrees, sunrise 07:10, sunset 17:36 (Atlanta clock).
- **North and the world's axes.** `world.json` says "metres; origin = store front; +x east, +y north, z up", and every builder puts world (x, y, z) at three.js (x, z, -y) (`city.js`, `landscape.js`, `drive.js` `at()`), so **north is -Z and east is +X**. A sun at azimuth az (clockwise from north) and elevation el is the direction (cos el sin az, sin el, -cos el cos az) (`sunVector`). The OSM projection (`drive/tools/build_world.mjs`) is a plain local grid with no rotation, so there is nothing else to correct for.
- **Phases** (`lightFor`): key frames by sun elevation, blended with a smoothstep, so every number and colour is one continuous function of the sun's height: night (-18), blue hour (-10), dusk (-6.5), peak pink dusk (-3), sunset (0), golden hour (4), afternoon (10), day (24, 40). Each key holds five sky stops, the sun's colour and strength, the hemisphere fill, the environment strength and colour keep, the exposure and the final grade. The pink dusk's stops are sampled from the painted title sky (`standalone/title_sky.b64`: magenta 0xd81ea6 at the top, pink 0xfb4a7d, coral 0xfc8753, orange 0xfc9f48, gold 0xfece28 at the horizon). Weather (cloud, rain, fog from `weather.js`) is applied on top as before: the sky is pulled to grey (dusk keeps its tint, only duller), the sun is cut to a third under full cloud, shadows soften with cloud, roads go wet.
- **The sky** (`sky.js` `REAL_FRAG`): five-stop gradient, the sun's glow and disc, clouds tinted by the phase, and at night a few steady stars, a moon disc and a faint warm glow on the horizon. The environment map (reflections and ambient) is rebuilt from it.
- **Shadows** (`real.js` `shadows` / `placeSun`): the directional light is the sun, kept at least 7 degrees up (a 30 m building throws 240 m at 7 degrees), or a fixed cool moon at night; the light stands 330 m off and sees 760 m, so tall buildings toward a low sun are in the map. While the opening flyover plays the box is 150 m (118 m on phones) instead of 80 m (62 m), because the camera looks over far more street than the chase does.
- **Lights that come on** (`GLOW.uLit` for windows, signs and storefronts, `GLOW.uLamp` for lamps and headlamps; both 0 by day, 1 at night, switching on between +1.5 and -5 degrees of sun elevation): `real.js` `wallPatch` (a hashed subset of rooms lit in warm, white and TV-blue; whole floors of the glass towers; a shop sign over each low-rise storefront: a painted sign by day, neon-bright lettering and border at night), `streetlight.js` (`lightHero`: the hand-built storefronts' painted signs and shop windows glow from their own paint; `lampPools`: one instanced draw of soft additive pools under every street lamp; `carLights`: the player's headlights, one spot light that is hidden by day), `real.js` `propMaterial` (the street lamps' lenses, brighter headlamps and tail lamps on traffic cars). Wet roads at night add a warm glow at grazing angles and stronger lamp pools. All of it is steady: nothing blinks, strobes or flickers (see "No flashing").
- **Testing:** `?qa&time=HH:MM` (Atlanta clock) and `?qa&date=YYYY-MM-DD` force the moment (ignored without `?qa`); `window.__drive.relight(ms, weather)` re-lights a running drive for another instant (the previews use it: `tools-light/cap2.mjs`, one boot for every hour; `tools-light/perf.mjs` times a frame).
- **Dawn is not dusk.** The key frames are one table by sun elevation, so by itself the sun at -3 degrees on the way up would look like the sun at -3 on the way down (the title screen's magenta sky). `lightFor` adds `dawnW` (sun in the east, between -9 and +11 degrees): the sky is pulled to `DAWN` (pale blue zenith, lavender, peach horizon) and the grade's saturation is lowered, so 07:05 is cool and pale and 17:47 is the pink dusk.
- **Night streets.** The lamp pools (`streetlight.js` `lampPools`, `POOL_R` 8 m, strength 0.6 of the lamp's `uLamp`, 0.45 in rain) and the shop spill (`shopSpill`: one soft warm decal per hand-built shop, 2.4 m out from the shop's front, read from the facade nodes' world matrices after `setBackHero` has moved the row back, so it lands on the wide sidewalk; strength 0.28 of `uLit`) are additive decals, one draw each. Bigger or stronger pools overlap into one beige wash along the street (tried at 11 m / 1.5 and 11 m / 0.7); the numbers above are the ones that left the road dark grey between lamps with the crosswalk and lane paint catching the light. The player's headlights are one SpotLight (`carLights`, base 900). Wet roads at night add a faint cool glow at grazing angles in `roadPatch` (not an amber one: the colour of the lights, mostly sign and sky blue).
- **Measured** (software WebGL, 390 x 844, so only the ratio means anything; `tools-light/perf.mjs`, one full realistic-look render at a fixed street camera at 13:00): origin/main median 3.24 s, this branch 3.72 s, about 15 percent more. Real phone: not measured. Shared `Math.random` draws at the first on-foot frame (`tools-light/rn.mjs`, seeded): 125465 at boot and 125482 after two on-foot frames on both origin/main and this branch.
- **Checked in a real run (Nov 17 2026, software WebGL):** police lights at 21:00 (`tools-light/police.mjs`, `beacon.py`, 80 frames at 8 fps): the lamp region is blue (mean R125 G138 B220, blue over red 1.76), its brightness swells smoothly between 138 and 158 with the dominant frequency exactly 0.8 Hz, and the screen-wide flash analysis (`tools-flash` `analyze.py`) finds 0 large-area flashes a second; nothing in the new lighting flashes (lit signs and windows are steady, the lamp pools and shop spill are steady decals). Headlights (`tools-light/headlight.mjs` + `headlight.py`, 21:00 chase frame, spot on versus intensity 0): the road just ahead of the car is 10.4 luma brighter (52.6 against 42.2, about 25 percent), a soft wash, no cone edge. Prepared start (`tools-load/prepflow.mjs skip`, and `direct` with `?noprepare`): both reach the drive, SKIP DRIVE to the store how-to-play, a store run and a second drive with no errors. Comic look, frozen clock, `tools-light/comic.mjs` + `cmp.py`: 0 differing pixels of 329,160 for the branch against origin/main (three captures, and main against main is 0 too), and the same shared `Math.random` count (125737) on both.
- **Comic look:** untouched in code (`look.js`, `mode.js` have no diff; the comic branch of `applyWeather` is the old one); proof `tools-light/comic.mjs` + `cmp.py`: the same seeded, fixed-camera frame on origin/main and on this branch.
- **Random numbers:** nothing here draws the shared `Math.random` stream (the lamp pools and the headlights are made under a private generator, the windows and signs are hashes in the shader).

## Loading

How long START DRIVE takes to reach the first frame, and what was done about it (Nov 2026; measured with `tools-load/`, 9 Mbps down / 80 ms RTT).

- **Bytes.** Cloudflare compresses at the edge only a fixed list of content types; `.glb`, `.bin`, `.cars` and `.wav` are not on it, so people2.bin
  (2.50 MB), animals.bin, props.glb, car.glb... used to go out raw. `scripts/compress-drive.mjs` (run by `npm run build:standalone`) writes a brotli
  copy of each one that shrinks by 10 % or more next to it (`props.glb.br`; hero.glb and bc.cars are already compressed and have none; the old
  `people.bin`, kept for cached pages, is skipped: nothing asks for it). The Worker (`driveBinary` in `worker/index.js`, paths listed in
  `wrangler.toml` `run_worker_first`) answers a request for one of them with the `.br` copy and `content-encoding: br` when the browser accepts br
  (read from `request.cf.clientAcceptEncoding`: on Cloudflare the header itself is normalised), and with the file itself otherwise. `new Response(..., { encodeBody: 'manual' })`
  is what stops the runtime encoding the body a second time. `tests/worker.test.mjs` fails if a `.br` is stale. About 3.5 MB less to download. The GitHub Pages copy
  serves the plain files (GitHub gzips them itself).
- **Start early, in parallel.** `public/drive/warm.js` lists every file the drive asks for. The store page calls `warmDrive()` (drive.js) 1.2 s after load, once the drive's code has
  arrived, so the data downloads while the player is on the title and the drive how-to-play; `startDrive()` calls it again at the top (a second call does nothing).
  Before, the files came as a chain (real.js, then its textures, then the cars / people / animals, then the last eight textures). Everything is fetched into the HTTP cache; the loaders
  join the same request later. Only network: nothing is parsed or built, so no `Math.random` is drawn. Two groups: what building the city needs first, and the car, character,
  cars, people, animals and sounds when those have landed (they download while the city is built; drive.js `coreLanded` gates its own cars / animals / people requests the same way, and
  awaits the car and the character just before the world is made, so every id they draw still lands before the traffic, crowd and planner take their draws). **Keep `warm.js` in step with the loaders**
  (a file missing from it is just loaded late; one it lists that nobody asks for is wasted).
- **The weather** (Open-Meteo, up to 2.5 s) is asked for at the same time (`preWeather`), not after START.
- **Cache.** Every file is still `max-age=0, must-revalidate`, so an update is instant; a revisit costs one conditional request per file (a 304). Long caching would need a version in the URL.
- **Timers.** The only waits on a timer are the 8 s caps on the cars / people / animals (`within`), which are cancelled the moment the files are there.
- **Prepared start (the drive is built on the title screen).** About 3 s after the title card has assembled (and only while the tab is visible), `standalone/csd.js` `schedulePrepare` calls
  `prepareDrive()` (drive.js), which runs the normal `startDrive({ prepared })`: the same world, city, cars, people, animals, crowd, renderer, compiled shaders and ONE drawn frame, but frozen
  and hidden: no clock, traffic, flyover, rAF loop, input or audio (`frozen()` is true until the tap). The build yields to the browser between phases and every ~8 ms inside the long loops
  (`slice()`, `macrotask()`), and the heavy builders (`buildCity`, `buildStreets`, `raiseDecks`, `ribbonMesh`, `buildFreeway`, `buildCover`, `drapedPolygon`, `buildStreetscape`, `tileForCulling`,
  `splitMesh`) are generators (`steps.js` `drain`/`slicer`) with sync wrappers that keep the same calls in the same order, so the output and the `Math.random` draws are unchanged. Materials compile
  with `compileAsync` one at a time, textures upload in slices. START DRIVE (`startPrepared`): if the build is done, the how-to-play hides, the canvas shows and `P.start()` opens the gate (clock,
  flyover, audio unlock, HUD entrance start then), so the first frame is a tap away; if the build is still running the old loader shows its real progress over the SAME build (never a second one);
  if it had not begun, it begins under the loader. A failed or lost-context prepare disposes and builds the old way once (`startFreshDrive`). Only the page's first drive is prepared (`prepUsed`);
  restart, BUSTED and the second drive after the store build fresh as before. `?noprepare` (or Save-Data) turns it off. The only `Math.random` change: the 88,200 audio noise draws now happen at the tap.
  Hurry mode: `steps.js` `pace.slow` is true only while the prepared drive is frozen; START DRIVE (or any normal start) turns it off, so the builders stop yielding and the remaining build runs back to back (a tap mid-prepare is never slower than the old build; measured 18 s vs 35-38 s, and a fast tap 32-34 s vs 36 s, on software WebGL). Nothing in the build waits on requestAnimationFrame.
  Still costly and not splittable: GL-bound steps (PMREM sky, render targets, texture uploads, shader compile, the first frame) are one long task each; on software WebGL they are seconds, on a phone GPU far less.
  Tools: `tools-load/prebuild.mjs` (tap to first drive frame, cases a/b/c/d, long tasks, rAF gaps, heap), `prepprof.mjs`, `chunks.mjs` (longest CPU chunk per builder), `prerandom.mjs`, `prepflow.mjs`.

- **Memory after the drive (Dec 9 2026).** Phones reloaded the page when the store started (iOS Safari does that when a tab runs out of memory). A heap snapshot
  after the drive showed the whole finished drive (~250 MB of city geometry and the renderer's lists) still in memory under the store: three.js keeps, for the
  life of the page, the last InstancedMesh it raycast (with its material) and its own lighting look-up texture, and each holds a 'dispose' listener of the
  renderer that drew it; through the renderer, its canvas, the drive's root element and that element's event listeners, everything the drive built stayed
  reachable, and window.__drive held it too. Every RESTART or BUSTED added one more drive (measured: heap 610 MB at the store after two restarts, browser
  renderer process 1.2 GB). `finish()` now disposes every geometry and material (each one's listener removes itself), removes the prepared drive's
  contextlost listener, takes the canvas out of the root, replaces cars.js's shadow-proxy wrapper with a shared no-op and clears window.__drive: heap at
  the store 56 MB, with or without restarts. The store's own `structure.builder` (~40 MB of source arrays) is dropped once its meshes are made.
- **Background build sooner (Dec 9 2026).** The prepared drive starts once the title card has assembled (was 3 s after), or at once when the player taps
  through to the drive's how-to-play; on that still screen it builds in 40 ms pieces instead of 8 (`P.pace` / `pace.ms`). The wide sidewalks' set-back
  (`setback.js`, ~0.5 s of a laptop, ~2 s of a phone) is read from `setback.json` (tools-walk/bake_setback.mjs) when its key matches the fetched world.
- **City build CPU (Dec 3 2026).** Profiling the build in node (`tools-load/cityhash.mjs` with `--cpu-prof`) put a third of it in `drapedPolygon` (landscape.js): the parks and
  lawns are ~1.5 million triangles, and every triangle made small arrays (the sag weights, the winding list, destructuring) and pushed into JS arrays of doubles that were
  copied to float32 at the end (~100 MB of heap). It now writes straight into growing float32 lists (`F32List`, the same rounding), reuses the corners' ground heights,
  and makes no per-triangle arrays; `splitMeshSteps` (city.js) reads plain position arrays directly for the tile keys and bounds, `SegIndex.covering` (roads.js) loops by
  index. Same arithmetic in the same order: `cityhash.mjs` (every mesh's geometry, index, bounds, transform, material, and the Math.random draws) prints the same hash
  (8c2a8412d100c81a) before and after (Dec 9 2026: f37db1f16778ee4b with grass option B, the owner's pick: a different city, on purpose; Dec 10 2026: ad36c1c7e362d045, B with the exact float check `coverDev`, so no lawn covers a road; Dec 11 2026: 8c784314e1eb5e0b, the smoothed ground `smoothGround`, store area kept), and FREEZE frames are pixel-identical. Node, one core: ~3.0-4.0 s -> ~1.9-2.7 s.
- **Marks.** `performance.getEntriesByType('mark')` filtered to `drive:` gives the phases: start, downloaded, assets-ready, buildCity, upgradeCity, cars-people-ready, crowd, pre-first-frame, first-frame,
  flyover-or-chase-start. `tools-load/net.mjs` (requests + timing on a throttled link), `sum.mjs`, `lastdl.mjs`, `prof.mjs` (CPU profile by phase), `rn.mjs` (Math.random count and state vs another server), `pix.mjs` (frame hash).
  On software WebGL the renderer, render-target and first-frame numbers are the CPU emulating a GPU and mean nothing for a phone; the JS phases (buildCity: landscape `drapedPolygon`, roads `ribbonMesh`, ground sampling) are real CPU.

## No flashing (WCAG 2.3.1; the owner has epilepsy)

Nothing may flash, for every player: no large-area or white/red flashes, nothing cycling faster than once a second, every pulse smooth. What was changed (Nov 16 2026):

- **Win ending** (`winSeq`, csd.js): the three white full-screen flashes (`#flash`, now removed) are one 0.7 s eased fade into the dark victory screen; `winShake` is one soft 0.6 s thump instead of a 20 Hz jitter.
- **Store**: the active item / shelf glow (`strobe()`, was ~2.4 flashes a second) and the PAY pads (was 3 hard toggles a second) are a 0.7 a second sine at a much smaller amplitude; the red threat edges and the "HE'S COMING" pill border swell at 0.7 a second (the edges by +-12 % only); the Hall of Fame sparkles twinkle one at a time (1.2 s each); the cart hops and rolls at under 1 Hz. Reduced motion holds the glows still.
- **Title** (titlescene.js): the sign's dim flicker is a 0.6 s eased crossfade (`signK`); the sign light's 1.5 Hz shimmer, its drop-outs and the 11 Hz intro strobe, and the lamp's 2 Hz shimmer are gone (one slow swell, 0.45 a second). The `.pulse` button animation is 2.4 s, 100 % to 70 %.
- **Drive** (drive.js, both looks): police light bars are BLUE ONLY (Georgia reserves flashing blue for law enforcement): the lamps' swell alternates left/right at 0.8 a second, smooth, never off (was red/blue at 6 toggles a second); the lens vertex colours in `cars/*.cars` and `props.glb` were red on one side, now blue (`drive/tools/cars/police_blue.py`, `build_c.py`); the BUSTED text glow is blue. The car no longer blinks 6 times a second after a hit; the hazards on your parked car swell at 0.8 a second (was a hard 1.3 Hz blink); the token halo pulse is 0.8 a second.
- **Left as motion, not luminance**: screen/camera shake (store `SHAKE`, drive `shake`: decays in under half a second), character walk cycles and sprite frames. Static stripes (crosswalks, road lines, awnings, the guide chevrons) do not animate.

Measured (headless, fixed clock, relative-luminance swings of 10 % reversing within 1 s, over at least 25 % of the area; before -> after): win sequence 2.5 -> 0 flashes a second over the screen (mean luminance jump 0.98 -> 0.03 a frame); title sign box 2.5 -> 0 (any pixel 3.5 -> 1.0); police light bar crop (realistic) 2.0 -> 0 (comic 0.5 -> 0); item glow, PAY pads and threat edges were already under the 10 % pixel threshold and are now smaller still (mean luminance range 0.0079 -> 0.0072, 0.0075 -> 0.0042, 0.020 -> 0.013). The BUSTED card (a one-way 0.35 s fade) was not in the drive capture window.

## Camcorder look

`TAPE` in `real-post.js`, so the drive and the 3D store (`/dash3d/`) feel like one game. Off with `?tape=0`. The grain is a few levels out of 255, averages to nothing and changes no area's brightness, so it is not a flash; with reduced motion it holds still. Measured in five spots: colour about 45 to 70% stronger, average brightness up 3 to 7%.
