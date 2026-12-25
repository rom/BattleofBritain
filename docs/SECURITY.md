# Security

The server is on the network, written to be hard to break and to be of little
use to someone who does break it. The layers are independent.

| Layer | Where | Effect |
| --- | --- | --- |
| Small surface | static Go binary, two dependencies | no shell, no interpreter, no runtime files |
| HTTP | `internal/server` | strict headers, limits on size, time and rate |
| Built-in sandbox | `internal/sandbox` | applies itself after start on any Linux |
| systemd | `deploy/systemd` | namespaces, no capabilities, no executable files |
| SELinux or AppArmor | `deploy/selinux`, `deploy/apparmor` | mandatory access control |

## The web layer

- `Content-Security-Policy` allows scripts and styles from the game itself only;
  the client uses no inline code, no `eval` and no `innerHTML` (tested).
- `frame-ancestors` is `'self'`; open it with `-frame-ancestors` if needed.
- `nosniff`, `Referrer-Policy`, `Permissions-Policy` and cross-origin headers.
- `POST` and WebSocket requests from other origins are refused.
- JSON bodies are small, typed and without unknown fields. Names are cleaned.
- Requests and score submissions are limited per address. `X-Forwarded-For` is
  read only from trusted proxies and only with `-trust-proxy-headers`.
- Rooms, connections per address, message size and message rate are limited in co-op.
- TLS 1.2 or later; HSTS with `-hsts`.
- No accounts and no cookies. Player names in the top list are all that is stored.

## The built-in sandbox

Applied once the ports are open, in this order:

1. switch to an unprivileged user, when started as root;
2. no core dumps, no debugger;
3. `no_new_privs`;
4. **Landlock**: read access to TLS files, write access to the data directory,
   binding only to the game's own ports, no outgoing TCP connections;
5. all **capabilities** dropped;
6. **seccomp**: no `execve`, `ptrace`, `mount`, `bpf`, modules, keyrings or
   namespaces, among others.

The log line `sandbox applied` shows what took effect. Older kernels lack parts
of it; `-sandbox-strict` makes that an error instead of a warning.

```bash
grep -E 'NoNewPrivs|Seccomp|Cap(Eff|Prm)' /proc/$(pidof battleofbritain)/status
```

## systemd

The unit runs as its own user without capabilities, in private namespaces, with
a read-only file system. `NoExecPaths=/` leaves the game as the only program
that can run. `SocketBindAllow` limits ports; memory, tasks and CPU are capped.

```bash
systemd-analyze security battleofbritain.service
```

Offline analysis of the shipped unit gives an exposure level of 1.3 ("OK").

## SELinux

```bash
sudo deploy/selinux/build.sh --install 1940
```

The domain `battleofbritain_t` may listen on its ports, read its configuration
and certificate, and write its state. It may not connect anywhere or run
anything. `scripts/install.sh` does this when SELinux is on.

```bash
sudo ausearch -m AVC -ts recent
```

## AppArmor

```bash
sudo install -m 0644 deploy/apparmor/usr.local.bin.battleofbritain /etc/apparmor.d/
```

```bash
sudo apparmor_parser -r /etc/apparmor.d/usr.local.bin.battleofbritain
```

## Docker

The image has no shell and runs as an ordinary user. Use the flags in
[INSTALL.md](INSTALL.md#docker): read-only root, no capabilities, no new
privileges, limits on memory and processes.

## Binding to ports 80 and 443

Three ways, best first:

- a reverse proxy in front;
- a firewall rule that redirects 443 to 1940;
- the capability `CAP_NET_BIND_SERVICE`, which `scripts/install.sh` grants in a
  drop-in when the configured port is below 1024. The game drops it after binding.

## What is not covered

- Scores can be cheated by someone who writes their own client; see
  [DESIGN.md](DESIGN.md#scores).
- In co-op the host's browser decides. Fly with people you trust.
- Run with TLS outside your own network, directly or through a proxy.

## Reporting

Report a vulnerability privately to the owner of the repository rather than in
a public issue.
