# syntax=docker/dockerfile:1
# Battle of Britain (battleofbritain): tiny, static, non-root container image.
#
# Build:  docker build -t battleofbritain .
#         docker build --build-arg VERSION=$(git describe --tags --always) -t battleofbritain .
# Run (hardened):
#   docker run -d --name battleofbritain -p 1940:1940 -v battleofbritain-data:/data \
#     --read-only --cap-drop=ALL --security-opt=no-new-privileges \
#     --memory=256m --pids-limit=128 --cpus=2 \
#     battleofbritain
# TLS: mount the files read-only and pass the flags, e.g.
#   -v /etc/battleofbritain/tls:/tls:ro battleofbritain -tls-cert /tls/fullchain.pem -tls-key /tls/privkey.pem
# (the key must be readable by uid 65532). See docs/SECURITY.md, "Docker".
#
# No HEALTHCHECK: the final image has no shell, curl or wget, and a
# HEALTHCHECK can only run a program inside the container. Probe
# GET /healthz from outside instead (orchestrator HTTP probe, e.g. a
# Kubernetes httpGet livenessProbe on port 1940, path /healthz).

# go.mod requires Go 1.24; keep this in step with it.
ARG GO_VERSION=1.24

FROM golang:${GO_VERSION} AS build
ARG VERSION=dev
# Extra linker flags, e.g. --build-arg LDFLAGS="-X <pkg>.Version=1.2.3"
ARG LDFLAGS=""
WORKDIR /src
ENV CGO_ENABLED=0 GOFLAGS=-trimpath GOTOOLCHAIN=local
COPY go.mod go.sum* ./
RUN go mod download
COPY . .
RUN go build -buildvcs=false -ldflags "-s -w ${LDFLAGS}" -o /out/battleofbritain ./cmd/battleofbritain \
 && /out/battleofbritain -version \
 && mkdir -p /out/data

# distroless/static: no shell, no package manager, CA certs and tzdata only,
# runs as uid/gid 65532 ("nonroot").
FROM gcr.io/distroless/static-debian12:nonroot
LABEL org.opencontainers.image.title="battleofbritain" \
      org.opencontainers.image.description="Battle of Britain - air combat game server" \
      org.opencontainers.image.source="https://github.com/rom/battleofbritain" \
      org.opencontainers.image.licenses="GPL-3.0-or-later"
COPY --from=build /out/battleofbritain /battleofbritain
COPY --from=build --chown=65532:65532 /out/data /data
USER 65532:65532
EXPOSE 1940
VOLUME ["/data"]
# The in-process sandbox (no_new_privs, Landlock, seccomp) still applies;
# there is nothing to setuid to as a non-root user, so that step is skipped.
ENTRYPOINT ["/battleofbritain", "-listen", "0.0.0.0", "-data-dir", "/data"]
