# Job Hunter on a home server

Runs everything on your own computer: the **local AI** (Ollama), the database, the API and the dashboard. No cloud accounts and no API keys are needed, and your CV never leaves the machine. Tested on a 2017 laptop with a GTX 1060 (6 GB) and `qwen2.5:7b-instruct-q4_K_M`: about 45 s to score a job and about 3 minutes to tailor a CV and cover letter.

## What runs

- `ollama`: the local model on the GPU, only on `127.0.0.1`.
- `db`: Postgres 17, data in `./postgres`. Not on the network.
- `api`: the NestJS API. Not on the network; the dashboard reaches it at `/api`.
- `web`: the dashboard (nginx) on port 8096. nginx adds the API token itself, so there is no login screen: only bind it to `127.0.0.1` and a private VPN address (for example Tailscale), never `0.0.0.0`.
- `job`: the pipeline, started by `run.sh` and removed when done.
- `run.sh nightly`: one full run (use a systemd timer or cron). It also rebuilds and restarts `api`/`web` when the code changed.
- `run.sh poll`: checks a private ntfy topic every couple of minutes. The dashboard's Run now button posts "run" there.
- GPU heat guard: while a run is going, the AI is paused when the GPU reaches 80 °C and resumed at 70 °C (`GPU_MAX_C`, `GPU_RESUME_C`).
- Messages: each new job comes to the ntfy app as its own message, with **Apply** and **CV & letter** buttons, then a short summary. Problems with a run come there too.

Sources without keys: Remotive, Himalayas, We Work Remotely, company career pages (Greenhouse, Lever, Ashby; list in `cv/search-config.json`) and SearXNG if you run one. Google Jobs (SerpApi), Jooble and Adzuna switch on if you add their keys.

## Setup

1. Install Docker with the NVIDIA Container Toolkit.
2. Make a folder, copy `compose.yml` into it, add your Tailscale address to the `web` ports, and create next to it (both chmod 600):
   - `cv/base-cv.json`: your CV, in the format of `cv/base-cv.example.json`.
   - `.env`:
     ```
     JOB_HUNTER_SRC=/path/to/this/repo
     POSTGRES_PASSWORD=<openssl rand -hex 24>
     DASHBOARD_TOKEN=<openssl rand -hex 24>
     NTFY_URL=https://ntfy.sh/<long random topic>        # subscribe to it in the ntfy app
     RUN_NOW_NTFY_URL=https://ntfy.sh/<another random topic>
     DASHBOARD_URL=http://<tailscale address>:8096
     WEB_ORIGIN=http://<tailscale address>:8096
     # optional: SEARXNG_URL, OLLAMA_MODEL, KUMA_PUSH_URL, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, SERPAPI_KEY, JOOBLE_API_KEY
     ```
3. `docker compose up -d ollama && docker exec jobhunter_ollama ollama pull qwen2.5:7b-instruct-q4_K_M`
4. `docker compose up -d --build db api web`, then open `http://<tailscale address>:8096`.
5. Timers: `JOB_HUNTER_DIR=<folder> /path/to/repo/deploy/homelab/run.sh nightly` once a night, and `... run.sh poll` every 2 minutes.
6. If GitHub Actions also runs this repo, set the repo variable `RUN_ON=homelab` so it stays off.

Logs: `<folder>/logs/run.log`.

## How the CV is kept honest

Small local models like to copy the job's duties into your CV ("Owned enterprise POCs end-to-end"). Every change the AI suggests is checked in code (`cv/tailor.merge.ts`, `cv/cover-letter.ts`), and anything that fails a check falls back to your own words:

- each entry keeps exactly its number of bullets;
- no new numbers, no tools from another entry, at most one job word without a basis in the CV;
- work in progress stays in progress;
- the headline is the job's title without "Senior", "Lead", locations or IDs;
- skills the job asks for that you don't have go only into "Additional Skills", so you know what to learn;
- the cover letter is put together from one checked sentence per matching CV entry.
