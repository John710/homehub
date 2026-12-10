# HomeHub agent

A tiny standalone service (one Node file, no dependencies) that runs on another Linux host — for
example a Raspberry Pi — and gives the HomeHub dashboard two things over HTTP:

- **host metrics** of that machine (`/metrics`), in the same shape the local reader produces;
- a **token-protected, read-only Docker API facade** — every other path is forwarded to the Docker
  socket, so the "Containers" widget can list containers and, when explicitly allowed, start, stop
  and restart them.

The agent is a plain Node process; it only needs the standard Linux `/proc` and the host root
mounted read-only to see the real disks. It never writes anything.

## Build

The build context is the repository root, so the Dockerfile lives next to the main one:

```sh
docker build -f Dockerfile.agent -t ghcr.io/john710/homehub-agent:latest .
```

For the Raspberry Pi build the image for the architecture of the Pi (`--platform linux/arm64` or
`linux/arm/v7`) or build directly on the Pi.

## Run

With `docker run`:

```sh
docker run -d --name homehub-agent --restart unless-stopped \
  -p 9101:9101 \
  -e AGENT_TOKEN="<a long random string>" \
  -v /:/host:ro \
  -v /var/run/docker.sock:/var/run/docker.sock:ro \
  ghcr.io/john710/homehub-agent:latest
```

With compose: copy `docker-compose.agent.yml` to the host and start it there (it is not part of the
main `docker-compose.yml`):

```sh
AGENT_TOKEN="<a long random string>" docker compose -f docker-compose.agent.yml up -d
```

The read-only Docker socket is optional; remove that volume if the agent should only report metrics.

## Endpoints

| Method | Path          | Answer                                                                            |
| ------ | ------------- | --------------------------------------------------------------------------------- |
| GET    | `/health`     | `{ ok, name, version, host, docker }` — `docker` says whether the socket answered |
| GET    | `/metrics`    | host metrics, see below                                                           |
| *      | anything else | forwarded to the Docker API unchanged (status and body passed through)            |

`GET` is always allowed for the Docker facade. `POST` is allowed only for
`/containers/<id>/{start,stop,restart}` and only with `AGENT_ALLOW_ACTIONS=1`; every other method
answers `405 { "error": "METHOD_NOT_ALLOWED" }`. When the Docker socket cannot be reached the agent
answers `502 { "error": "DOCKER_UNAVAILABLE" }`.

Errors are always JSON: `401 { "error": "UNAUTHORIZED" }`, `405`, `502`, `400` or
`500 { "error": "INTERNAL_ERROR" }`. Every request is logged to stdout as `method path status`.

`/metrics` answers exactly:

```json
{
  "cpuPercent": 4.2,
  "memUsed": 2147483648,
  "memTotal": 8589934592,
  "memPercent": 25,
  "disks": [
    {
      "device": "/dev/sda1",
      "mount": "/",
      "used": 12884901888,
      "total": 32212254720,
      "percent": 40
    }
  ],
  "load1": 0.31,
  "load5": 0.24,
  "load15": 0.19,
  "uptime": 864000,
  "cpus": 4
}
```

Bytes are plain numbers, percentages have one decimal. CPU usage comes from the delta of two
`/proc/stat` reads (a fresh 150 ms sample when the previous one is older than a minute), disks from
the host mount table with only real filesystems kept, root first.

## Environment

| Variable              | Default                       | Meaning                                                                                 |
| --------------------- | ----------------------------- | --------------------------------------------------------------------------------------- |
| `AGENT_PORT`          | `9101`                        | Port the agent listens on                                                               |
| `AGENT_TOKEN`         | empty                         | Shared secret; when empty the agent is unauthenticated (a warning is logged at startup) |
| `AGENT_HOST_ROOT`     | `/host`                       | Where the host root is mounted read-only (for disk discovery)                           |
| `AGENT_ALLOW_ACTIONS` | off                           | `1` enables the container start/stop/restart actions                                    |
| `DOCKER_HOST`         | `unix:///var/run/docker.sock` | Docker API address: `unix://<path>` or `http://<host>:<port>`                           |

Authentication: when `AGENT_TOKEN` is set, every request must carry `Authorization: Bearer <token>`
or `?token=<token>`; otherwise it gets `401`.

## Connect it to HomeHub

In HomeHub open the connections page and add a connection with the provider **"HomeHub агент"**:

- **URL** — the address of the agent, for example `http://192.168.0.50:9101`;
- **token** — the value of `AGENT_TOKEN` on the host (leave it empty when the agent has no token).

Then add a **"System"** widget and pick that host in its settings to see the machine's CPU, memory
and disks; the Docker facade of the same connection is available to the "Containers" widget.
