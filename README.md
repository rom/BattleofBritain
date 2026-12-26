# Battle of Britain: Skies of 1940

A 3D air combat game for the browser about the summer of 1940. Fly a Spitfire
or a Hurricane for the RAF, a German escort fighter, or a bomber across the
Channel. One hardened Go binary serves everything; players need nothing but a
browser with WebGL 2.

![Title screen: Spitfires over the white cliffs](docs/images/title.jpg)

| | |
| --- | --- |
| ![Chase view over Kent](docs/images/chase.jpg) Dogfight, chase view | ![Spitfire cockpit](docs/images/cockpit.jpg) The same fight from the cockpit |
| ![Low-level mission seen diagonally](docs/images/iso.jpg) Low level, isometric scrolling | ![Overview mission seen from above](docs/images/scroll.jpg) Overview, vertical scrolling |
| ![Rear gunner of a Heinkel](docs/images/gunner.jpg) Rear gunner | ![Bomb sight over a convoy](docs/images/bomb.jpg) Bomb aimer |

## The people

The characters are sculpted in code and baked to detailed meshes. They talk in
the briefings, and run, wave and chat in the film sequences.

| | |
| --- | --- |
| ![The three campaign heroes](docs/images/portraits.jpg) | ![Briefing with Section Officer Hale](docs/images/briefing.jpg) |
| ![Briefing in Swedish with Oberfeldwebel Lindner](docs/images/briefing-lw.jpg) | ![A bomber crew waves to a returning aircraft](docs/images/home.jpg) |
| ![Scramble at Hawkinge](docs/images/scramble.jpg) | ![The hangar](docs/images/hangar.jpg) |

## What is in it

- **Three campaigns, thirty missions** built on real days of the battle: The
  Few (RAF), The Escort (Bf 109 and Bf 110) and The Crew (bombers). Bosses wait
  in missions 5 and 10.
- **Five kinds of flying**: free dogfights in cockpit or chase view, vertical
  scrolling, isometric low level, rear gunner and bomb aimer.
- **Eight aircraft**, upgrades bought with merit, wingmen with orders and
  formations, escort missions, medals and a flying log.
- **Quick games** without end, and every historical mission you have reached.
- **Co-op**: two on one screen, or up to four pilots online with a room code.
- **Six difficulties**, super easy to insane, each with its own top 10 lists.
- **English and Swedish**. Pick a flag on any menu screen, or use the settings.
- **Recorded voices**: British controllers and pilots speak English, German crews
  speak German. They give and answer orders, warn each other, joke on the radio
  and mutter in the cockpit. Subtitles follow your language.
- Demo mode, built-in help, film sequences, music for every mission, sound
  effects, rebindable keys, gamepad, touch, six themes and a free accent
  colour, and graphics levels from low to ultra.
- Layouts for phones, tablets, desktops and 4K televisions. Radar and status grow
  on large screens, and their size can be set.

| Phone | Campaign map, in Swedish | Two players on one screen |
| --- | --- | --- |
| <img src="docs/images/phone-title.jpg" alt="Title screen on a phone" width="180"> | <img src="docs/images/campaign.jpg" alt="Campaign map" width="420"> | <img src="docs/images/split.jpg" alt="Split screen" width="420"> |

![Touch controls on a phone](docs/images/phone-play.jpg)

## Start

Requires Go 1.24 or later. The web client is embedded, so there is no other
build step.

```bash
make build
```

```bash
bin/battleofbritain -data-dir data
```

Open <http://localhost:1940/>. Another port: `-port 8080`. All options:
`bin/battleofbritain -h`, or a JSON file with `-config`
(see [configs/battleofbritain.json](configs/battleofbritain.json)).

As a hardened systemd service:

```bash
sudo scripts/install.sh
```

## Arcade launcher

The game works alone and as a machine in
[arcadelauncher](https://github.com/rom/arcadelauncher). It follows the
launcher's language, reports scores, and has "Exit to arcade" in the title and
pause menus. The catalogue entry and cover are in
[deploy/arcade](deploy/arcade); see
[docs/INSTALL.md](docs/INSTALL.md#in-the-arcade-launcher).

## Documentation

- [Installation](docs/INSTALL.md): build, service, Docker, certificates, launcher
- [Usage](docs/USAGE.md): playing, controls, settings, every server option
- [Design and architecture](docs/DESIGN.md)
- [Security](docs/SECURITY.md): the layers of hardening and how to check them

## Development

```bash
make test
```

`make run` serves the client straight from `web/`. The three.js bundle is
rebuilt with `make three` and the characters with `make people`; both results
are checked in, so neither is needed for a normal build.

## About the history

Dates, places and aircraft are real; the map is compressed. All persons, the
aces and the cruiser HMS Resolute are invented. The game shows national
markings but no party symbols.

License: GPL-3.0, see [LICENSE](LICENSE). Fonts: Oswald, Barlow Condensed and
Special Elite, with their licences in `web/fonts`. three.js is under the MIT licence.
