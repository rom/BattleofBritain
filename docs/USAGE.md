# Usage

The game has its own help in both languages: **Help** in the title and pause
menus. This page is a summary, plus everything for the person running the server.

## Playing

| Way | What |
| --- | --- |
| Campaign | three tours of ten missions; score adds up, merit buys upgrades, bosses in 5 and 10 |
| Quick game | choose type, aircraft, place and weather; endless waves |
| Historical missions | any mission you have reached, on any difficulty |
| Co-op | two on one screen, or two to four online with a room code |
| Demo | starts by itself on an idle title screen, or from the menu |

A campaign score is submitted when the tour ends. Quick games and single
missions share the "quick" list.

### Keys

Every key can be changed under **Settings → Keys**.

| Action | Player 1 | Player 2 (same screen) |
| --- | --- | --- |
| Steer | W A S D or arrows | arrows |
| Fire | Space or J | Enter |
| Squadron attack, bombs | E or X | . |
| Boost | left Shift or K | right Shift |
| Slow down | Q or Z | , |
| Evasive roll | F or C | / |
| Orders to wingmen | R | keypad 9 |
| Formation | G | keypad 3 |
| Cockpit or chase view | V | keypad × |
| Look back | B | keypad ÷ |
| Pause | P or Esc | |

Mouse steering, gamepads and touch are described in the help. The touch buttons
appear on touch screens, or always or never, as set under Controls.

### Difficulty

| Level | Extra aircraft | Score | Enemy |
| --- | --- | --- | --- |
| Super easy | 6 | × 0.5 | few, slow to aim; strong aiming help |
| Easy | 4 | × 0.75 | |
| Normal | 3 | × 1 | |
| Hard | 2 | × 1.5 | |
| Super hard | 1 | × 2 | no repairs in the air |
| Insane | 0 | × 3 | many, tough, accurate; no aiming help |

### Language

Use the flags at the top right of the menus or **Settings → Game**. A new
player gets the browser's language. In the arcade launcher the game follows the
launcher's language.

### Settings

Game (language, difficulty, theme, accent colour, films, radio text), Picture
(graphics level, size of instruments, size of radar and status), Sound (music,
effects, speech, small talk), Controls and Keys. They are stored in the
browser, as is campaign progress. If the game is slow, choose a lower graphics
level; "Automatic" adapts by itself.

Radar and status (strength, spare aircraft, engine, bombs, speed and height) grow
by themselves on large screens. **Settings → Picture → Size of radar and status**
makes them larger or smaller still, on any screen.

The British speak English and the Germans German; the subtitles are in the
language you play in. **Settings → Sound** has the volume of the speech and
switches for all speech and for the small talk between the fights.

## Running the server

Options come from, in rising priority: defaults, the JSON file given with
`-config`, environment variables `BOB_<NAME>`, and flags. `-port 8080`,
`BOB_PORT=8080` and `"port": 8080` mean the same.

```bash
battleofbritain -config /etc/battleofbritain/config.json -check-config
```

```bash
battleofbritain -port 8080 -print-config
```

| Flag | Meaning | Default |
| --- | --- | --- |
| `-acme-webroot` | directory served at /.well-known/acme-challenge/ on the redirect port |  |
| `-check-config` | validate the configuration and exit |  |
| `-config` | JSON configuration file |  |
| `-coop` | enable online co-op rooms | `true` |
| `-coop-max-players` | maximum pilots in one room (2..4) | `4` |
| `-coop-max-rooms` | maximum number of open co-op rooms | `64` |
| `-data-dir` | directory for high scores and the token key | `data` |
| `-demo-delay` | idle seconds on the title screen before the demo starts (0 = never) | `45` |
| `-difficulty` | default difficulty: supereasy, easy, normal, hard, superhard, insane | `normal` |
| `-frame-ancestors` | comma separated origins allowed to embed the game in a frame | `'self'` |
| `-graphics` | default graphics quality: auto, low, medium, high, ultra | `auto` |
| `-hsts` | send Strict-Transport-Security |  |
| `-idle-timeout` | HTTP keep-alive idle timeout | `2m0s` |
| `-landlock` | apply Landlock (with -sandbox) | `true` |
| `-language` | default language: auto, en, sv | `auto` |
| `-listen` | listen address (IP or host name) | `0.0.0.0` |
| `-log-format` | log format: text or json | `text` |
| `-log-level` | log level: debug, info, warn, error | `info` |
| `-max-name-length` | maximum player name length | `14` |
| `-max-score-per-second` | plausibility bound for submitted scores | `2500` |
| `-music` | music on by default | `true` |
| `-port` | TCP port of the game (HTTP, or HTTPS with -tls-cert) | `1940` |
| `-print-config` | print the effective configuration as JSON and exit |  |
| `-rate-limit` | requests per minute per client IP (0 = off) | `900` |
| `-read-timeout` | HTTP read timeout | `15s` |
| `-run-token-ttl` | how long a run may take before its score is refused (duration) | `720h0m0s` |
| `-sandbox` | confine the process (Landlock, seccomp, capabilities, no_new_privs) | `true` |
| `-sandbox-group` | group to switch to when started as root |  |
| `-sandbox-strict` | fail if a sandbox mechanism is not available |  |
| `-sandbox-user` | user to switch to when started as root |  |
| `-score-rate-limit` | score submissions per minute per client IP | `6` |
| `-score-secret` | secret for run tokens (default: random key in the data dir) |  |
| `-scores-per-table` | entries per high score table | `10` |
| `-seccomp` | apply the seccomp filter (with -sandbox) | `true` |
| `-sound` | sound effects on by default | `true` |
| `-static-dir` | serve the web client from this directory instead of the embedded copy (development) |  |
| `-theme` | default colour theme: command, ember, nightops, newsreel, coastal, contrast | `command` |
| `-title` | game title shown in the browser | `Battle of Britain: Skies of 1940` |
| `-tls-cert` | TLS certificate chain file (PEM); enables HTTPS |  |
| `-tls-key` | TLS private key file (PEM) |  |
| `-tls-min-version` | minimum TLS version: 1.2 or 1.3 | `1.2` |
| `-tls-redirect-port` | plain HTTP port redirecting to HTTPS and serving ACME challenges (0 = off) |  |
| `-touch-controls` | on-screen controls: auto, on, off | `auto` |
| `-trust-proxy-headers` | use X-Forwarded-For/-Proto from trusted proxies |  |
| `-trusted-proxies` | comma separated CIDRs whose forwarding headers are trusted | `127.0.0.0/8,::1/128` |
| `-unlock-all` | open every mission and aircraft from the start |  |
| `-version` | print the version and exit |  |
| `-write-timeout` | HTTP write timeout | `30s` |

A few values exist only in the file: `sandbox.extraReadPaths`, the single parts
of the sandbox, and the size limits under `limits`.
[configs/battleofbritain.json](../configs/battleofbritain.json) shows the structure.

### HTTP interface

| Address | Purpose |
| --- | --- |
| `GET /healthz` | health check |
| `GET /api/config` | client defaults |
| `GET /api/scores?difficulty=normal&mode=campaign` | one top list; `difficulty=all` merges all |
| `POST /api/run` | token for a new run |
| `POST /api/scores` | submit a score with its token |
| `GET /api/coop` | WebSocket relay for co-op rooms |

### Signals

`SIGHUP` loads the TLS files again. `SIGTERM` and `SIGINT` shut down in order.

### Backup

Copy `scores.json` and `secret.key` from the data directory. Without the key,
runs in progress cannot submit their scores.

## Troubleshooting

| Symptom | Remedy |
| --- | --- |
| "refusing to run as root" | start as an ordinary user, or give `-sandbox-user` |
| No picture, message about WebGL 2 | turn on hardware acceleration in the browser |
| No sound | browsers wait for the first click or key press |
| Scores not saved | is the data directory writable? See the log |
| Co-op does not connect | the proxy must forward WebSocket on `/api/coop` and keep `Host` |
| Port refused under systemd | run `scripts/install.sh` again after changing the port |
