# KobeHost

A self-hostable PaaS — point it at a Git repository and it builds a Docker
image and runs the container for you. Think of it as a minimal,
build-it-yourself [Coolify](https://coolify.io) / Heroku alternative.

This is the **MVP**: deploy a Git repo (with a Dockerfile) to your **local
Docker daemon**, with a live dashboard and streaming build logs. The
architecture is deliberately structured so the bigger pieces — remote servers
over SSH, more build packs, databases, a reverse proxy with domains/TLS — can
be added without rewrites.

## What it does today

- **Create an application** — name, Git URL, branch, Dockerfile path, ports.
- **Deploy** — clones the repo, builds the image (`docker build`), then
  (re)starts the container with your port mapping.
- **Dashboard** — lists apps with live status, reconciled against the actual
  container state.
- **Deployment history + live logs** — every deploy is recorded with its
  commit SHA, status, and full build/run output, streamed to the UI.

## Tech stack

- **Next.js 14** (App Router) + **TypeScript** — dashboard, API, and the deploy
  engine all in one Node process.
- **dockerode** — talks to the Docker daemon (build, run, inspect, remove).
- **tar-fs** — packs the build context for the daemon.
- **JSON file store** — zero-dependency persistence for a single node (see
  *Extending it* below).

## Requirements

- Node.js 18+ (built/tested on Node 22)
- A reachable **Docker daemon** (local socket by default)
- `git` on the host (used to clone repos at deploy time)

## Getting started

```bash
cp .env.example .env      # optional — sensible defaults otherwise
npm install
npm run dev               # http://localhost:3000
```

For production:

```bash
npm run build
npm start
```

Then open the dashboard, click **New Application**, give it a Git URL that
contains a `Dockerfile`, and hit **Deploy**.

> **Tip:** any small repo with a Dockerfile works for a first test. The app just
> needs to listen on the "Container port" you specify; KobeHost publishes it on
> the host port.

## Configuration

| Env var              | Default      | Description                                          |
| -------------------- | ------------ | ---------------------------------------------------- |
| `KOBEHOST_DATA_DIR`  | `./data`     | Where the JSON store lives.                          |
| `KOBEHOST_NAMESPACE` | `kobehost`   | Prefix for image tags and container names.           |
| `DOCKER_HOST`        | local socket | Point at a remote daemon, e.g. `tcp://1.2.3.4:2375`. |

## How a deploy works

```
POST /api/applications/:id/deploy
        │
        ▼
  startDeployment()                      src/lib/deploy.ts
        │  (creates a Deployment, runs in background, streams logs to the store)
        ├─▶ cloneRepo()                  src/lib/git.ts    — shallow git clone
        ├─▶ buildImage()                 src/lib/docker.ts — docker build (tar context)
        └─▶ runContainer()               src/lib/docker.ts — stop old, run new w/ ports
        │
        ▼
  UI polls GET /api/deployments/:id for status + logs
```

## Project layout

```
src/
  app/
    page.tsx                       Dashboard (app list)
    applications/new/page.tsx      Create-application form
    applications/[id]/page.tsx     App detail: deploy, history, live logs
    api/
      applications/route.ts             list / create
      applications/[id]/route.ts        get (status reconcile) / delete
      applications/[id]/deploy/route.ts trigger a deployment
      deployments/[id]/route.ts         poll status + logs
  lib/
    types.ts     Domain types
    store.ts     Persistence interface + JSON-file implementation
    git.ts       Repo cloning
    docker.ts    All Docker daemon interaction (the SSH/remote seam lives here)
    deploy.ts    Clone → build → run pipeline
  components/
    StatusBadge.tsx
```

## Extending it

The code has two intentional seams so the obvious next steps stay contained:

- **Swapping the database.** Everything depends on the `Store` interface in
  `src/lib/store.ts`. To move to Postgres/Prisma, implement that interface and
  swap the exported instance — no other file changes.
- **Remote servers / SSH.** All daemon access goes through `src/lib/docker.ts`.
  Supporting remote hosts means adding a transport there (dockerode supports SSH
  and TCP); the deploy pipeline is agnostic to how the connection is made.

### Roadmap ideas

- [ ] More build packs (Nixpacks, auto-detect, `docker-compose`)
- [ ] Reverse proxy (Traefik/Caddy) for domains + automatic TLS
- [ ] Managed databases (Postgres/MySQL/Redis as one-click services)
- [ ] Multi-server support over SSH
- [ ] Env-var / secrets management UI
- [ ] Webhook-triggered auto-deploys on push
- [ ] Auth + multi-user

## License

MIT (add a LICENSE file if you intend to distribute).
