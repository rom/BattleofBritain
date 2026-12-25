# Installation

## Requirements

- Linux on amd64 or arm64 for the full sandbox. It builds on other systems, where the sandbox does nothing.
- Go 1.24 or later to build. Running needs nothing but the binary.
- Players: a current browser with WebGL 2.

## Build and try

```bash
make build
```

```bash
bin/battleofbritain -data-dir data
```

The game is at <http://localhost:1940/>. The binary is static and holds the
whole client. `data` gets the high scores (`scores.json`) and the key for run
tokens (`secret.key`).

The server refuses to run as root unless it gets a user to switch to with
`-sandbox-user`.

## As a service

```bash
sudo scripts/install.sh
```

The script can be run again to upgrade. It creates the system user
`battleofbritain`, installs the binary in `/usr/local/bin`, the configuration
in `/etc/battleofbritain/config.json`, state in `/var/lib/battleofbritain`, the
systemd units, and the SELinux module or AppArmor profile when the system uses
one. Options:

| Option | Meaning |
| --- | --- |
| `-p PORT` | another port; also updates the systemd port rules |
| `-b FILE` | another binary than `bin/battleofbritain` |
| `--no-start` | install without starting |
| `--uninstall` | remove everything but configuration, state and user |

After changing ports in the configuration file, run the script again so that
the systemd unit allows them.

```bash
journalctl -u battleofbritain -f
```

## Certificates

### Self-signed

```bash
sudo scripts/gen-selfsigned.sh -c -d /etc/battleofbritain/tls -n game.lan -n 192.168.1.20
```

`-c` makes a small local CA. Import `tls/ca/ca.pem` once on each device and the
browser trusts the certificate. Without `-c` the certificate is plainly
self-signed. Then set in `config.json`:

```json
"tls": {
  "cert": "/etc/battleofbritain/tls/fullchain.pem",
  "key": "/etc/battleofbritain/tls/privkey.pem"
}
```

and restart the service.

### Let's Encrypt

The domain must point to the server, and port 80 must be reachable.

```bash
sudo scripts/letsencrypt.sh -d game.example.org --standalone
```

Later renewals can go through the game itself: set `"port": 443`,
`"redirectPort": 80` and `"acmeWebroot"`, run `scripts/install.sh` again, and
use the script without `--standalone`. A hook copies renewed files and the
server loads them without a restart. `--staging` and `--dry-run` are for
trials. `scripts/letsencrypt.sh -h` explains the details.

## Behind a reverse proxy

Keep the game on localhost and let the proxy handle TLS:

```bash
battleofbritain -listen 127.0.0.1 -trust-proxy-headers
```

The proxy must pass `Host`, set `X-Forwarded-For` and `X-Forwarded-Proto`, and
forward WebSocket upgrades on `/api/coop`. An nginx example:

```nginx
location / {
    proxy_pass http://127.0.0.1:1940;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_read_timeout 90s;
}
```

## Docker

```bash
docker build -t battleofbritain .
```

```bash
docker run -d --name battleofbritain -p 1940:1940 -v battleofbritain-data:/data \
  --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --memory=256m --pids-limit=128 battleofbritain
```

The image is distroless and runs as uid 65532.

## In the arcade launcher

1. Copy the entry in `deploy/arcade/battleofbritain.json` into the `games` list
   of the launcher's `configs/arcade.json`.
2. Copy `deploy/arcade/battleofbritain.jpg` to `web/img/covers/` in the launcher.
3. Build the launcher again, since it embeds the covers.
4. Run `scripts/build-games.sh battleofbritain` in the launcher, or put the
   binary at `games/battleofbritain/battleofbritain`.

The launcher then starts the game on demand, inside its own sandbox, and stops
it after 30 idle minutes.
