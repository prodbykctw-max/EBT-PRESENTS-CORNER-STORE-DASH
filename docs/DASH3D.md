# Corner Store Dash 3D (first person)

Page: `/dash3d/`. Local: `npm run dev`, then http://localhost:5173/dash3d/index.html (`?seed=3` fixes the food's places, `?touch` forces phone controls).

- **Look**: the owner's reel (a laptop filming "Midnight Video"): first person, long black-shelved aisles into the dark, pegboard, orange and yellow bands, square ceiling panels, mixed checker tile, dark carpet, wet floor sign, VHS text, a picked item turning beside its typed info. Ours: food, our sections, our bully.
- **Map**: B, picked from three. `map.js` FIXTURES. Aisles 1.75 m to 2 m wide, about 12 m long, in line across the main walkway.
- **Controls** (owner, Dec 22: hard to turn on the computer, make the turning obvious, like two analog sticks). `TURN` in `main.js` is the feel; one model feeds the arrow keys, the phone's right stick and a gamepad's right stick; the mouse is direct. Computer: WASD run, mouse or left/right arrows turn, Shift sneaks, Space or click grabs and talks. Phone: a RUN stick and a TURN stick, both drawn. With no turn held a run lines up with the aisle (`line`). TURN SPEED is on the pause screen.
- **Light level**: bright, a corner store and not a horror game (owner). `uAmb`, `uFog` in `store.js`, the falloff in `lightMap`, `DEAD` in `map.js`.
- **Story**: he chased you there, so he comes in through the front doors 7 s after you.
- **People** (`people.js`, `people/`): three cashiers, five customers, Microsoft Rocketbox (MIT, keep `LICENSE-Rocketbox.txt` with the game). `CAST`, `talk()`. Paying is a conversation; a cashier can hold him once (`shout`); anyone can point you to the next item. Built by `tools-dash3d/people/conv.py`.
- **Lights**: `PANELS`. The reel's lit panels were tracked frame by frame and do not flicker; dead ones make the dark patches (`DEAD`). The owner asked for one that flickers: `flickerLevel`, at most one eased dip per 2.4 s window. Measured on screen: `tools-dash3d/flash.mjs`.
- **Bully**: hunts near you, comes when he sees you (12 m, clear line) or hears you (running 8 m, walking 2.8 m), lunges from 2.5 m after a half-second tell. `BULLY` holds every number. In the headset everyone moves at 0.72 speed.
- **Headset**: left stick moves, right stick turns 30 degrees, trigger or grip grabs, X is the flashlight. Bare hands: pinch grabs, left pinch and push walks, right pinch and pull sideways turns. The edges of the view close in while you move (comfort). Tested in an emulated Quest 3 (iwer), not yet on a real one.
- **Cost**: about 4.5 MB down, at most about 300 thousand triangles in view.
