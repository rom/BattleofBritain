# Design and architecture

## Overview

```
browser                                         server (one static Go binary)
┌──────────────────────────────────────────┐    ┌────────────────────────────────┐
│ menus.js  ui.js   screens and dialogs    │    │ cmd/battleofbritain  start     │
│ play.js           one flight             │    │ internal/config   options      │
│   sim/   rules, AI, map (no DOM, no GPU) │    │ internal/server   HTTP, API,   │
│   gfx/   three.js pictures of the sim    │◄──►│                   tokens, co-op│
│   audio/ effects, music, recorded speech │    │ internal/scores   top lists    │
│   net.js co-op host and guest            │    │ internal/sandbox  confinement  │
└──────────────────────────────────────────┘    │ web/              embedded     │
                                                └────────────────────────────────┘
```

The game runs in the browser. The server hands out files, keeps the top lists
and relays co-op messages. The client is plain ES modules without a build step;
three.js is the only library and is vendored in `web/js/vendor`.

## Principles

- **The simulation knows nothing about pictures.** `sim/` runs unchanged in
  Node.js, which is how the tests fly every mission. It takes commands, runs at
  60 fixed steps a second, and emits events that `play.js` turns into effects,
  sound and radio calls.
- **One simulation for five kinds of scene.** `free`, `scroll`, `iso`, `gunner`
  and `bomb` share aircraft, bullets, damage and score. The railed kinds only
  move the area of play along a path.
- **Made in code.** Aircraft, landscape, characters, effects and music are
  generated. The only images are portraits rendered from the same characters, and
  the only sound files are the voices.
- **Everything works offline from others.** No CDN, no trackers, no accounts.

## The client

| File | Role |
| --- | --- |
| `main.js` | the application: start, the frame loop, films, demo, adaptive quality |
| `menus.js`, `ui.js` | all screens; keyboard and gamepad focus; medals |
| `play.js` | one flight: steps the simulation, feeds it input or autopilot, handles events |
| `hud.js` | instruments, sight, radar, radio box on a 2D canvas |
| `input.js` | keys, mouse, gamepad and touch turned into the same command |
| `settings.js`, `api.js`, `i18n.js` | stored settings and progress, server calls, texts |
| `lang/en.js`, `lang/sv.js` | all texts, with identical structure (tested) |
| `data/` | aircraft, difficulties, the thirty missions and three campaigns |

### Simulation (`sim/`)

`world.js` is the map as pure functions: coast, height, woods, towns, the
Thames. Both the rules and the renderer ask it. It is a square of 65 km with
compressed distances. `sim.js` holds the flight model, weapons, waves, objectives, bosses and
score. `ai.js` flies enemies, wingmen and the autopilot used by the demo.
Units are metres and seconds; heading 0 is north, along −z.

### Graphics (`gfx/`)

- `engine.js`: the renderer, HDR pipeline with bloom and grading, quality levels.
- `sky.js`, `land.js`, `scenery.js`: atmosphere and clouds; terrain as a
  quadtree with a procedural August countryside; airfields, London, ships, and
  blades of grass for the films.
- `aircraft.js`, `skins.js`, `cockpit.js`: aircraft lofted from sections, with
  painted panels, camouflage and damage; cockpits and turrets.
- `people.js`: the characters, see below.
- `stage.js`: shows a running simulation from the right camera or two.
- `cinema.js`: the film sequences and the briefing room.

### Characters

`tools/characters` sculpts heads and bodies as signed distance fields: skull,
muscles, eyelids, lips, seams, sheepskin, straps. `bake.mjs` turns each into
meshes at several levels of detail with colour, occlusion and mouth shapes, and
writes `web/assets/people/*.bin.gz`. In the browser `people.js` adds eyes with
corneas, skin, leather and cloth shading, blinking, glances and speech. Full
figures have a skeleton; the walk and run are computed so that the lower foot
always meets the ground.

### Sound (`audio/`)

Effects are synthesised with Web Audio. The music is composed from a style, key
and seed per mission, so each has its own piece; it ducks under heavy sounds.

Speech is recorded: about 300 short MP3 files (24 kHz mono) in
`web/assets/voice/<speaker>/`. `data/voice.js` says who speaks each line of
`radio.*`; an inner list is an exchange between two people. `play.js` picks a
line when something happens (order, formation, wave, hit, engine too hot, quiet
moment), and `audio/voice.js` plays it: a narrow, overdriven band with squelch and
hiss for the radio, a wider band inside the aircraft, and a room for briefings.
Engine, guns and music are turned down meanwhile, and the lips follow the level.
The files a flight can need are fetched when it starts. If one is missing, a
synthesised babble stands in and the subtitle is shown all the same.

#### Making the voices

The voices are machine-generated and copy no real person. The British ones are
made with Kokoro (Apache 2.0), the German ones and the Polish sergeant with
Supertonic 3 (OpenRAIL-M, which claims no rights in the output and asks that it is
said to be machine-generated). Neither model is part of the game.

1. Change the text: `web/js/lang/en.js` for the RAF, `tools/voices/german.json`
   for the Luftwaffe, plus the subtitles in both languages.
2. `node tools/voices/script.mjs > script.json` lists everything that is spoken.
3. `tools/voices/make.py` speaks it, lets a speech recogniser check every line,
   and writes the files. See the top of the script.

`test/voice.test.mjs` fails when a line has no recording or its words have changed
since it was recorded (`tools/voices/recorded.json`).

## The server

### Scores

A run starts with `POST /api/run`, which returns a token: random id, start time,
difficulty and mode, signed with HMAC-SHA256. A score is accepted once per
token, with matching difficulty and mode, before the token expires, and only if
it is possible in the time that has passed. This stops simple forgeries, not a
determined cheat, since the game runs in the player's browser.

There is one list for each pair of difficulty and mode (`campaign`, `quick`).
The file is replaced atomically.

### Co-op

The server is a relay with rooms named by five-character codes. The first
pilot's browser is the host and runs the simulation. Guests send commands and
receive snapshots; between those, a guest moves everything forward itself and
flies its own aircraft with the same flight model, so steering answers at once.
Corrections are blended in. The room ends when the host leaves. Rooms, pilots,
message rate and size are limited. The protocol is described at the top of
`internal/server/coop.go`.

## Arcade launcher

The launcher proxies the game and adds a small script to the page. The game
relies on these agreements:

- the settings are stored as `battleofbritain.settings.v1` with the field
  `lang`, which the launcher sets before the game starts;
- `POST /api/scores` means that a round is over, so it is sent only when a run ends;
- the message `{source: "arcade-bridge", type: "exit"}` to the parent window
  leaves the game;
- `GET /healthz` and `GET /api/scores?difficulty=all` serve the launcher itself.

## Tests

| Command | Covers |
| --- | --- |
| `make test-go` | options, score lists, API, tokens, co-op relay, TLS redirect, sandbox in a child process, agreement between client and server |
| `make test-js` | flight and weapons, every mission flown by the autopilot, texts in both languages, co-op synchronisation with delay |
| `make vet` | static checks |
