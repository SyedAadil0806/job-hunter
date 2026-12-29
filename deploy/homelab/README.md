# Job Hunter on a home server

Runs the whole pipeline on your own computer with a **local AI** (Ollama), so no AI key is needed and your CV never leaves the machine. Tested on a 2017 laptop with a GTX 1060 (6 GB) and `qwen2.5:7b-instruct-q4_K_M`: about 45 s to score a job and 90 s to tailor a CV, so a nightly run takes about an hour.

The dashboard (Vercel), API (Render) and database (Neon) stay where they are.

## What runs

- `ollama` container: the local model on the GPU, only on `127.0.0.1`.
- `job` container: built from this repo, started by `run.sh` and removed when done.
- `run.sh nightly`: one full run (use a systemd timer or cron).
- `run.sh poll`: checks a private ntfy topic every couple of minutes. The dashboard's Run now button posts "run" there, so the home server never has to be reachable from the internet, and the database isn't woken up by the checks.
- GPU heat guard: while a run is going, the AI is paused when the GPU reaches 80 °C and resumed at 70 °C (`GPU_MAX_C`, `GPU_RESUME_C`).

## Setup

1. Install Docker with the NVIDIA Container Toolkit.
2. Make a folder, copy `compose.yml` into it, and create `.env` next to it (chmod 600):
   ```
   JOB_HUNTER_SRC=/path/to/this/repo
   DATABASE_URL=...
   # Your CV: put it in cv/base-cv.json next to compose.yml (chmod 600). Format: cv/base-cv.example.json.
   TELEGRAM_BOT_TOKEN=...
   TELEGRAM_CHAT_ID=...
   DASHBOARD_URL=https://your-dashboard
   RUN_NOW_NTFY_URL=https://ntfy.sh/<long random topic>
   # optional: SERPAPI_KEY, JOOBLE_API_KEY, ADZUNA_APP_ID, ADZUNA_APP_KEY, SEARXNG_URL, OLLAMA_MODEL, KUMA_PUSH_URL
   ```
3. `docker compose up -d ollama && docker exec jobhunter_ollama ollama pull qwen2.5:7b-instruct-q4_K_M`
4. Timers: `JOB_HUNTER_DIR=<folder> /path/to/repo/deploy/homelab/run.sh nightly` once a night, and `... run.sh poll` every 2 minutes.
5. On Render set `RUN_NOW_TARGET=homelab` and the same `RUN_NOW_NTFY_URL`.
6. In GitHub set the repo variable `RUN_ON=homelab`, so the Actions run stays off.

Logs: `<folder>/logs/run.log`. A failed run sends a Telegram message.
