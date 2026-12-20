# BOREÁSSICO — THE LAST ECOSYSTEM

Voxel 3D first-person prehistoric survival prototype, set in a fictional Boreassic Iberian ecosystem.

## Run locally
- Node.js 18+
- npm install
- npm start
- Open http://localhost:3000

## Render
- Build command: npm install
- Start command: npm start
- Health check: /healthz
- Node: 18+

## Current prototype
- Three.js voxel-style 3D scene, first-person camera and PC/mobile controls.
- Solo exploration.
- Socket.IO rooms, room browser and room-code joining.
- Up to 9 real players; no bot slots or fake players.
- Ready check; host can start only when every connected player is ready.
- Human-only and one-player-as-dinosaur modes.
- Room settings for difficulty and PvP.
- Local JavaScript mod loader.

## Multiplayer notes
The server owns room membership, readiness, host assignment and dinosaur-role selection. Position updates are currently lightweight client updates; this prototype is not yet an authoritative competitive combat simulation. The one-dinosaur mode assigns the dinosaur role to one connected human player only.

## Mods
Select JavaScript .js files in the in-game Mods panel. A mod may export an activate({ THREE, scene, camera, toast }) function. Mods execute as JavaScript in the browser with access to the page runtime. Only load code you trust. In this first version, mods are local to the player and are not uploaded to the server or automatically shared with the room.

## Controls
- PC: WASD, mouse to look, Shift to sprint, click the game to capture the mouse.
- Mobile: landscape play, left virtual stick to move, drag the right side to look, on-screen sprint and jump.

This is an early playable foundation. Detailed survival systems, full dinosaur roster, seasonal flooding/fire simulation, persistent mod distribution, and anti-cheat authoritative movement/combat remain future development work.