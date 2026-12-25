# RigShare

![RigShare — the community data center](docs/banner.png)

**A community data center.** People join with their own machine, share its unused GPU, VRAM, CPU cores and RAM, and the app pools all of it into one shared data center that shows the combined power. You can join from a browser tab or run a small Node.js agent on a machine. Node owners can also opt in to background mining: buyer jobs always come first, mining uses only spare CPU cores, and the same 85/15 split applies.

> The model is like renting out idle GPUs — companies such as io.net and Akash do this with real workloads. RigShare is a small, open-source take on the idea with simulated jobs.

## What is real and what is simulated

RigShare shares **compute only** — GPU, VRAM, CPU cores, RAM and the machines that hold them. It never shares, measures or pays for electricity.

| Real, working code | Simulated or not built yet |
| --- | --- |
| Node registration from the browser and from the agent | Every job's workload: no AI model is loaded or run. A job waits a few seconds, then returns a SHA-256 hash. Every job is labelled **Simulated**. |
| Real hardware reads: CPU cores, RAM, OS, GPU adapter name, and NVIDIA GPU name + VRAM from `nvidia-smi` | Credits and USD: these are **demo credits** for the ledger, for jobs and for estimated mining. 100 credits ≈ $1.00 estimated. There is no wallet, cash-out, customer or real payout. |
| Heartbeats and online/offline state over WebSocket (agent) and polling (browser tab) | Demo nodes, their hardware, locations, jobs and history. They appear only while **Demo** is on. |
| Job queue, best-fit VRAM matching, statuses queued → running → done, and separate demo/real scopes | Hardware truth: members can edit browser VRAM/RAM and pass `--gpu-name` / `--vram-gb` to the agent. Nothing verifies a machine or stops cheating. |
| Double-entry ledger: rate locked at submit, 85% node owner / 15% network, balances and payout history | Real income. There are no paying customers yet, so there is nothing to pay out. Nothing here promises money. |
| Opt-in mining rules: per-node opt-in, CPU/VRAM buyer reserve, spare-core accrual, pause while a buyer job runs, 85/15 mining ledger rows, and agent `xmrig` start/stop | Mining payouts and hashrate: mining credits are **estimates** (40 demo credits per spare core-hour). The agent can run real `xmrig` with your own wallet and pool; RigShare never holds Monero, cannot verify hashrate and does not pay XMR. `xmrig` control was tested with a stand-in binary, not real mining. |
| Reputation data: uptime, jobs done, rating, trust score | A rating form. Ratings are stored per node and seeded for demo nodes, but members cannot rate each other in the UI yet. |

## Screenshots

All screenshots come from the running app with the bundled demo data switched on. Demo nodes and jobs are marked in the interface.

### Dashboard

Combined totals, the node map, the live feed and "Your share".

![RigShare dashboard](docs/screenshots/dashboard.png)

### Jobs board

Post a job with a VRAM need. It moves from queued to running to done, then shows its result hash and payout split.

![RigShare jobs board](docs/screenshots/jobs.png)

### Earnings

Editable GPU-hour rate, balances and the full payout ledger.

![RigShare earnings](docs/screenshots/earnings.png)

### Mining

Opt-in background mining with buyer priority, CPU/VRAM reserves and estimated mining credits.

![RigShare mining page](docs/screenshots/mining.png)

### Phone

The same dashboard at 390 px wide.

<img src="docs/screenshots/phone.png" width="300" alt="RigShare dashboard on a phone" />

## Quick start

**Needs:** Node.js 22.13 or newer (Node 24 recommended) and npm. RigShare uses Node's built-in `node:sqlite` module, so there is no native database build step.

```bash
git clone https://github.com/mohammadHarrisBin/rigshare.git
cd rigshare
npm install
npm run build
npm start
# open http://localhost:8787
```

For development with hot reload and the Vite dev server:

```bash
npm run dev
# UI: http://localhost:5173  ·  API and WebSocket server: http://localhost:8787
```

The database is created on first start at `data/rigshare.db` and seeded with demo data.

### Configuration

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | `8787` | HTTP and WebSocket port. |
| `HOST` | `0.0.0.0` | Interface to listen on. |
| `RIGSHARE_DB` | `data/rigshare.db` | SQLite database file. |
| `OFFLINE_MS` | `45000` | Time without a heartbeat before a node shows offline. Agent WebSocket disconnects show offline at once. |

Behind a reverse proxy, forward both HTTP and WebSocket upgrades for `/live` and `/agent`.

### Deploy on Render (free)

The repo includes `render.yaml` for a Render Blueprint. In Render, choose **New → Blueprint**, connect `mohammadHarrisBin/rigshare`, and apply it. Render runs `npm ci && npm run build`, starts `npm start` (the server binds to `0.0.0.0:$PORT`), and checks `/api/health`.

Limits of Render's free plan:

- The service sleeps after about 15 minutes without traffic. The first visit after that is slow while it wakes up.
- The filesystem is temporary. SQLite data in `data/rigshare.db` resets on deploy or restart, and demo data is seeded again. Real nodes and jobs do not survive a restart.
- For persistent data, add a paid persistent disk and set `RIGSHARE_DB` to a path on that disk.

### Demo data

Demo mode is on by default. Use the **Demo** toggle in the top bar to see the real network only. In demo mode the banner has a **Reset demo** button that restores the 8 sample nodes, their jobs, mining settings and history, ledger and feed. Reset does not change your GPU-hour rate.

## Run a node

### From the browser

1. Open the app and click **Share my machine**.
2. RigShare reads what the browser exposes: GPU adapter name and an estimated VRAM figure (WebGPU/WebGL), logical CPU cores (`navigator.hardwareConcurrency`), a RAM estimate (`deviceMemory`), and the OS/browser string. You can correct VRAM and RAM before joining and pick a city.
3. The machine joins the **real** network and appears on the dashboard. While the tab stays open, it sends a heartbeat every 1.5 seconds and runs simulated jobs sent to it. Close the tab and the node goes offline after about 45 seconds.

### With the agent

The agent keeps a machine online without a browser tab. It talks to the server over WebSocket, sends a heartbeat every 10 seconds, reports hardware, and completes simulated jobs with a SHA-256 hash.

If you joined from the browser, open **Your share** and copy the agent command. Or pick your own private token (8–128 characters: letters, numbers, `_ . : -`) and optionally link it later with **Have an agent token? Link it** in **Your share**.

```bash
# 1. Report only. Registers the node and sends heartbeats, refuses every job.
node agent/index.mjs --token <your-token> --server http://localhost:8787 --dry-run

# 2. Go live (still simulated jobs only)
node agent/index.mjs --token <your-token> --server http://localhost:8787
```

What the agent detects:

- **GPU:** `nvidia-smi` first (name, count and exact total VRAM for NVIDIA cards). If that is missing it reads the adapter name from the OS — `lspci` on Linux, `system_profiler` on macOS, `Win32_VideoController` on Windows — and uses a small GPU model table to estimate VRAM. Unknown adapters report 0 GB until you pass `--vram-gb`.
- **CPU and RAM:** logical cores (`os.availableParallelism()`), CPU model, total RAM.
- **OS and location:** OS name and release. City comes from `--city` (matched against a small city list) or from the machine's time zone by default.

Useful flags:

| Flag | What it does |
| --- | --- |
| `--dry-run` | Reports hardware and heartbeats only. The server skips dry-run nodes, and the agent itself declines any job it is offered. |
| `--name <name>` | Name on the dashboard. Default is the hostname. |
| `--gpu-name <name>`, `--vram-gb <gb>` | Set GPU details by hand, for example on AMD/Intel or in a VM. |
| `--city <city>`, `--country <country>`, `--lat <lat>`, `--lon <lon>` | Set the map location. |
| `--mine` | Opt this node in to background mining. Off by default. |
| `--wallet <address>`, `--pool <url>` | Your Monero address and pool URL for `xmrig`. The pool pays your wallet directly. |
| `--xmrig <path>` | `xmrig` binary to run (default: `xmrig` on `PATH`). |
| `--reserve-cores <n>`, `--reserve-vram-gb <gb>` | CPU cores and VRAM kept for buyers. Defaults: 25% of cores and 0 GB. |
| `--help` | Print the built-in help. |

Stop the agent with `Ctrl+C` (or SIGTERM). The node goes offline immediately. If the connection drops, the agent reconnects with backoff.

### Background mining (opt-in)

Mining is off by default. You can opt a node in from the **Mining** page, or start the agent with `--mine`:

```bash
node agent/index.mjs --token <your-token> --server http://localhost:8787 \
  --mine --wallet <monero-address> --pool pool.supportxmr.com:3333 \
  --reserve-cores 2 --reserve-vram-gb 8
```

How the agent handles mining:

- **Buyers come first.** When the agent accepts a buyer job, it stops `xmrig` before the job starts and starts it again after the result is sent. It also stops `xmrig` when the server connection closes or the agent stops.
- **Reserves.** `--reserve-cores` defaults to 25% of CPU cores and must leave at least 1 spare core. `xmrig` gets `--threads <CPU cores - reserved cores>`. `--reserve-vram-gb` is kept free for buyers. Mining is CPU-only.
- **`xmrig` needs a wallet and a pool.** Without `--wallet` and `--pool`, the node still opts in and shows the estimate, but the agent does not start `xmrig`. `--dry-run` never starts `xmrig`, and the server rejects mining for dry-run nodes. Use `--xmrig /path/to/xmrig` if the binary is not on `PATH`.
- **No Monero custody.** `xmrig` mines to your wallet through your pool. RigShare never holds XMR. Mining credits in the app are demo estimates for the ledger, not XMR payouts. A browser node can opt in from the UI, but a browser tab cannot run `xmrig`.

Browser nodes do not run `xmrig`. Only the Node.js agent can start it.

## How it works

### Job matching

Each job names a VRAM need and GPU time. A queued job is matched to an online node with enough **free** VRAM. Running jobs reserve their VRAM until they finish.

- Best fit wins: the smallest free VRAM that still fits the job. Ties go to the higher trust score, then the lower node id.
- Demo jobs only use demo nodes; real jobs only use real nodes. A demo job can never land on a real machine.
- Offline nodes, `--dry-run` nodes and disabled nodes are skipped. Jobs with no match stay queued.

### Earnings and the ledger

- The price is set in **demo credits per GPU-hour** on the Earnings page (1–100000, default 120). The rate is saved with a job when it is posted, so later rate changes do not rewrite old payouts.
- A job costs `round(rate × GPU-hours)`, minimum 1 credit. Example: 120 credits × 1 hour = 120 credits.
- The split is **85% to the node owner, 15% to the network**. The owner share is rounded; the network gets the remainder, so the two rows always add up to the job total. Example: 120 → 102 owner + 18 network.
- Every finished job writes two ledger rows (owner and network). Balances and payout history are built from those rows. Estimated USD uses the fixed demo rate of 100 credits = $1.00.
- **These are demo credits. No real money is involved.**

### Reputation

Each node shows uptime, jobs done and rating, plus a trust score from 0 to 100:

`trust = 60% uptime + 25% job completion + 15% rating`

Uptime comes from heartbeats against the node's age. A node with no finished or failed jobs gets a neutral 60% for completion, and a node with no ratings gets a neutral 60% for rating. A new online node starts at 84.

### Background mining and buyer priority

Mining is opt-in per node and always yields to buyers:

- **Reserves.** Each node keeps some CPU cores for buyers (at least 1, at most `cores - 1` when mining is on) and some VRAM (0 to the node's VRAM). `spare cores = CPU cores - reserved cores`. Mining uses only spare CPU cores. Buyer jobs still match the full node by VRAM; reserves never block a buyer job.
- **Buyers first.** A buyer job can land on a mining node at any time. While any buyer job is running on that node, its mining state is **paused** and no credits accrue. Mining resumes when the node is idle again.
- **Estimated credits.** When a node is idle and opted in, it accrues 40 demo credits per spare core-hour. Every 20 credits, the engine writes an 85/15 ledger split: the owner gets the rounded owner share, the network gets the remainder. Example: 20 cr → 17 cr owner + 3 cr network. Pending credits show in the UI between settlements.
- **States shown in the UI.** **MINING** (idle and accruing), **PAUSED · BUYER JOB**, **OFF**, **OFFLINE** and **NO SPARE CORES**. Demo nodes include opted-in nodes with reserves and a short mining history; two of them start paused because demo buyer jobs are running on them.
- **What is estimated.** The credit rate is a demo estimate, not a prediction of Monero income. Real XMR earnings depend on hardware, pool and network difficulty. RigShare does not pay out XMR.

### Storage and live updates

SQLite tables: `nodes`, `jobs`, `ledger`, `events`, `heartbeats`, `settings`. The ledger has a `source` column (`job` or `mining`). Older databases are migrated on start. The server broadcasts `{ "type": "invalidate" }` over `/live` when data changes; the web app refetches state and also polls every 4 seconds as a backup. Browser nodes poll `POST /api/nodes/:id/poll` every 1.5 seconds for heartbeats and jobs. The built-in engine ticks every second to match queued jobs, expire jobs whose node went away, and mark silent browser nodes offline.

## API reference

All request and response bodies are JSON. Node tokens are stored hashed. Browser-node endpoints need `Authorization: Bearer <token>`.

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Health check. |
| `GET /api/state?demo=1\|0` | Full dashboard state: nodes, jobs, totals, events, earnings, mining, settings. `demo=0` hides demo rows. |
| `POST /api/nodes/join` | Register a browser node. Body: `name`, `hardware { gpuName, gpuCount, vramGb, cpuCores, cpuName, ramGb, os }`, `location { city, country, lat, lon }`. Returns the node and its token. |
| `POST /api/nodes/link` | Find a node by its agent token: `{ token }`. |
| `POST /api/nodes/:id/poll` | Browser heartbeat; returns `{ node, job }`, where `job` is the next simulated job or `null`. |
| `POST /api/nodes/:id/jobs/:jobId/result` | Browser returns `{ resultHash }` (64 hex chars) for its job. |
| `POST /api/nodes/:id/mining` | Opt a node in or out and set reserves. Needs `Authorization: Bearer <node token>`. Body: `{ enabled, reserveCpuCores, reserveVramGb }`. |
| `POST /api/jobs` | Post a job: `title`, `model`, `vramGb`, `gpuHours`, `demo`, `requester`. Defaults to queued; the engine matches it on the next tick. |
| `PATCH /api/settings` | Set the rate: `{ pricePerGpuHour }`. |
| `POST /api/demo/reset` | Restore the seeded demo rows. Leaves real nodes, real jobs and the rate alone. |
| `WS /live` | Server pushes `invalidate` messages; accepts `{ "type": "ping" }`. |
| `WS /agent?token=...` | Agent channel: `hello`, `registered`, `heartbeat`, `heartbeat_ack`, `job`, `result`, `job_declined`, `error`. |

## Tests

```bash
npm test
```

24 tests run with Node's test runner. They cover job matching (VRAM fit, reservation, best fit, trust tie-break, online window, dry-run exclusion, demo/real separation, queue matching), the payout ledger (85/15 split, rounding conservation, GPU-hour pricing, rate validation, USD estimate), background mining (spare cores, reserve validation, buyer pause, accrual and 85/15 settlement on a real engine tick), the SHA-256 result hash and the GPU model table.

## Project layout

```
agent/index.mjs        Node.js agent: hardware detection, WebSocket, dry-run, optional xmrig
server/index.mjs       Express REST + WebSocket server, validation, static files
server/engine.mjs      1-second engine: matching, dispatch, completion, mining accrual, offline
server/matching.mjs    Pure matching and trust-score logic
server/mining.mjs      Pure mining rules: reserves, spare cores, states, validation
server/ledger.mjs      Pure credits, split and pricing rules
server/store.mjs       SQLite schema, migrations and queries (node:sqlite)
server/seed.mjs        Demo nodes, jobs, mining history, ledger rows and events
server/state.mjs       State DTO for the dashboard and mining views
shared/                GPU model table, city list, pure-JS SHA-256
web/src/pages/Mining.jsx  Opt-in controls, reserves, node states and mining credits
web/src/               React + Vite app (dashboard, jobs, earnings, mining, join flow)
tests/                 Matching, ledger and mining tests
render.yaml            Render Blueprint for a free web service
docs/                  Banner and screenshots
```

## Limitations and next steps

- **No AI runs.** Jobs are simulated timers plus a hash. Running real inference would need a job runner, model download, isolation/sandboxing and resource limits.
- **Mining is estimate-only in RigShare.** `xmrig` is not bundled. Real Monero mining needs your own `xmrig` binary, wallet and pool; the pool pays your wallet directly. RigShare does not custody XMR, check hashrate or pay XMR. The agent's `xmrig` start/stop path was tested with a stand-in binary, not on real mining hardware.
- **No real payouts.** Credits are demo bookkeeping. Real payouts need paying customers, a payment provider, identity/KYC checks, invoices and tax handling.
- **No accounts or admin auth.** Rate edits, job posting and demo reset are open to anyone who can reach the server. Do not expose a public instance without adding auth, rate limits and moderation.
- **Self-reported hardware.** Members can edit VRAM/RAM and agent flags. Trust scores are only a light signal, not proof.
- **One process, one SQLite file.** Good for a community instance or a demo. It is not built for many servers or high job volume.
- **No TLS or reverse proxy config included.** `render.yaml` deploys to Render, which handles HTTPS. On other hosts, put the app behind a reverse proxy (for example Caddy or nginx) that forwards WebSockets.
- **Testing limits.** Matching, ledger, browser flows (including mining opt-in, reserve checks and buyer pause), browser-node jobs and the agent (dry-run, live jobs, disconnect, refusal and `xmrig` start/stop with a stand-in binary) were tested in a headless Linux VM. That VM has no physical GPU, so browser and agent GPU detection were exercised with the manual override paths and the model table; CPU, RAM, OS detection and the network protocol ran for real. `nvidia-smi`, the OS GPU fallbacks and real Monero mining were not run on physical hardware in this build.

## License

MIT © 2026 Mohammad Harris. See [LICENSE](LICENSE).
