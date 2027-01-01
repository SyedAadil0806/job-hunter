# CLAUDE.md

Notes for anyone (human or AI) working on this repo.

## What it does

Job Hunter is a one-person job search system for a junior software engineer in Sharjah, UAE, looking for jobs in the UAE or fully remote.

Twice a day it:

1. **Collects** jobs from job sites and Google Jobs (which includes LinkedIn, Bayt and GulfTalent listings).
2. **Filters** them with cheap rules: role, seniority words, location, age.
3. **Checks links** and removes jobs that are closed or too old.
4. **Scores** each job 1-5 against the CV with AI, the career-ops way: five factors, then one overall judgment, with a reason and confidence.
5. **Tailors** a CV (PDF and Word) and a cover letter for every job scoring 4.0 or more (the Apply band).
6. **Sends a Telegram message** with the new matches.

The user reviews jobs in a React dashboard (installable on Android), applies by hand, and tracks each application. **It never applies by itself.**

It is also a portfolio piece: keep the code clean, typed, tested and easy to read.

## Tech stack

- **Language:** TypeScript everywhere, npm workspaces, Node 20+ (CI uses 22)
- **API and pipeline:** NestJS 11, Prisma 6, PostgreSQL (Neon free tier), Zod
- **AI:** Gemini (free, the default), Claude (`AI_PROVIDER=claude`) or a local model through Ollama (`AI_PROVIDER=ollama`, no key; the user's homelab runs it on a GTX 1060). All calls go through `AiService`, which asks for JSON matching a schema and checks it with Zod.
- **CV files:** PDFKit (PDF) and docx (Word), both drawn from one shared layout
- **Dashboard:** React 19 + Vite, plain CSS, installable web app
- **Hosting (all free):** the user's homelab runs everything since 2026-12-29 (`deploy/homelab`): local AI, Postgres, API and dashboard on port 8096 (Tailscale only, no login: nginx adds the token), nightly pipeline, ntfy messages; no cloud keys. GitHub Actions skips itself when the repo variable `RUN_ON=homelab`. The older cloud setup still works for others: GitHub Actions pipeline, Render API, Vercel dashboard, Neon database, cron-job.org
- **Tests:** Node's built-in test runner via `tsx --test`

## Folder structure

```
apps/api/
  prisma/schema.prisma    database: Job, CvVersion, Application, PipelineRun, RunRequest, Contact, Outreach, StartupLead, TechEvent
  src/sources/            one class per job site (implements JobSource); index.ts lists them
  src/jobs/               filter.ts (cheap rules + dedupe key), collector, liveness (link checks), REST controller
  src/ai/                 ai.service (provider + model fallback), scoring.service, tailoring.service
  src/cv/                 CV schema, tailor.merge (safety rules), cv.layout, PDF and Word renderers, ats.ts (keyword coverage)
  src/pipeline/           pipeline.service (collect -> score -> tailor), run.ts (CLI), notify (Telegram), run-now (GitHub dispatch or homelab request), run-requests (homelab claim/finish CLI)
  src/config/             loads cv/base-cv.json and cv/search-config.json (or the env vars below)
  src/contacts/           people you know: LinkedIn Connections.csv import, company matching, REST
  src/outreach/           AI message drafts (referral asks, short notes); placeholders filled locally
  src/followups/          reminder rules and due follow-ups for messages and applications
  src/leads/              daily startup-funding news search (SearXNG + one AI call), UAE leads
  src/events/             weekly UAE developer meetup search (SearXNG snippets + one AI call, pages never opened)
  src/auth/               bearer token guard for the dashboard
apps/web/src/             App, api.ts (typed client), components/ (JobsView, JobCard, JobDrawer, ReachOut, Tracker, People, Leads, SkillsToLearn, RunNow, Login)
cv/                       search-config.json (queries, filters, limits) and base-cv.example.json
scripts/                  cv-secret.mjs (CV -> one-line secret), telegram-setup.mjs (find chat ID)
.github/workflows/        ci.yml (typecheck, test, build), daily-job-hunt.yml (the pipeline run)
render.yaml               Render blueprint for the API
deploy/homelab/           home server run: Ollama + pipeline image, run.sh (nightly, Run now via ntfy, GPU heat guard)
```

## Pipeline status flow

Score bands (`src/ai/score-bands.ts`, from career-ops): 4.5+ strong apply, 4.0+ apply (gets a CV), 3.0+ maybe, below 3.0 skip (hidden by default). `hardStop` forces Skip.

`Job.status`: `NEW` (collected) -> `FILTERED` (dropped by rules, age or a closed link) or `SCORED` -> `READY` (CV made) -> `APPLIED` or `SKIPPED`.
After applying, `Application.status`: `APPLIED`, `RESPONDED`, `ASSESSMENT`, `INTERVIEW`, `OFFER`, `HIRED`, `REJECTED`, `GHOSTED`, `WITHDRAWN`.

Duplicates, three checks: `Job.dedupeKey` (normalized `company|title`, unique), `Job.urlKey` (the link without tracking codes, `src/jobs/url-key.ts`), and `(source, externalId)` (unique).

## Run it locally

```bash
npm install
cp cv/base-cv.example.json cv/base-cv.json   # fill in the real CV (git-ignored)
cp apps/api/.env.example apps/api/.env       # fill in the values below
npm run ai:check      # tests the AI key and database
npm run db:push       # creates the tables
npm run pipeline      # one full run; or: npm run pipeline -w apps/api -- --only=collect,score
npm run dev:api       # API on http://localhost:3000
npm run dev:web       # dashboard on http://localhost:5173
npm test              # unit tests
npm run typecheck
```

### Environment variables

`apps/api/.env` (see `apps/api/.env.example` for comments):

| Variable | Needed? | What it is |
|---|---|---|
| `DATABASE_URL` | Yes | Postgres connection string (Neon, without pooling) |
| `AI_PROVIDER` | No | `gemini` or `claude`; picks whichever key exists if unset |
| `GEMINI_API_KEY` | For Gemini | Google AI Studio key |
| `ANTHROPIC_API_KEY` | For Claude | Anthropic API key |
| `GEMINI_SCORE_MODEL`, `GEMINI_TAILOR_MODEL`, `GEMINI_FALLBACK_MODELS`, `GEMINI_MIN_INTERVAL_MS` | No | Model choice, backups and rate limit pause |
| `CLAUDE_SCORE_MODEL`, `CLAUDE_TAILOR_MODEL` | No | Claude models for scoring and tailoring |
| `DASHBOARD_TOKEN` | For the API | Login token for the dashboard, 16+ characters |
| `WEB_ORIGIN` | For the API | Dashboard address(es) allowed by CORS |
| `BASE_CV_JSON` | In the cloud | The CV as one-line JSON; locally `cv/base-cv.json` is used instead |
| `SEARCH_CONFIG_JSON`, `CV_DIR` | No | Override the search config or the cv/ folder |
| `SERPAPI_KEY`, `GOOGLE_MAX_SEARCHES_PER_RUN` | No | Google Jobs via SerpApi |
| `SEARXNG_URL`, `SEARXNG_MAX_SEARCHES_PER_RUN` | No | SearXNG on the homelab, over Tailscale (GitHub: variables, plus secrets `TS_OAUTH_CLIENT_ID`, `TS_OAUTH_SECRET`) |
| `JOOBLE_API_KEY`, `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | No | Optional extra sources |
| `DISABLE_REMOTIVE` | No | Skips Remotive (set on manual runs to respect its limit) |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `DASHBOARD_URL` | No | Telegram message after each run |
| `NTFY_URL` | No | Full private ntfy topic address: one message per new job (Apply / CV & letter buttons) + summary. Used on the homelab instead of Telegram |
| `POSTGRES_PASSWORD` | Homelab | Password of the local Postgres container (`deploy/homelab/compose.yml` builds `DATABASE_URL` from it) |
| `GITHUB_REPO`, `GITHUB_DISPATCH_TOKEN` | No | Lets the dashboard's Run now button start the workflow |
| `OLLAMA_URL`, `OLLAMA_MODEL`, `OLLAMA_NUM_CTX`, `OLLAMA_TIMEOUT_MS` | For Ollama | Local model address and choice (default `qwen2.5:7b-instruct-q4_K_M`, 12k context) |
| `RUN_NOW_TARGET`, `RUN_NOW_NTFY_URL` | No | `homelab`: Run now saves a `RunRequest` and pings a private ntfy topic the home server watches |

`apps/web/.env`: `VITE_API_URL` (the API address). `VITE_NO_LOGIN=true` hides the login screen; only for the homelab build, where nginx adds the token (`deploy/homelab/nginx.conf.template`).

Never commit `.env` files or `cv/base-cv.json`. GitHub Actions logs are public, so never print secrets or the database address.

## Conventions

- Plain, simple English in code comments, docs and commit messages. Small commits with clear messages.
- AI replies are always validated with Zod; one bad reply must only affect one job.
- Anything that talks to an outside service fails safely: log it, add it to the run's errors, carry on.
- Rules that protect the truth of the CV live in code with tests (`tailor.merge.ts`), not only in prompts.
- New job site: a class implementing `JobSource` in `src/sources/`, added to `allSources()`.
- New test files must be added to the `test` script in `apps/api/package.json`.
- Schema changes use `prisma db push` (no migrations folder). The pipeline and Render run it on start, after `prisma/upgrade.sql`, which holds data changes `db push` can't do. Every step there must be safe to run twice.
- Code adapted from career-ops (MIT) is listed in `THIRD_PARTY_NOTICES.md`, and each such file points to it.

## Status

### Done
- Ten sources (Remotive, Remote OK, Arbeitnow, Google Jobs, Himalayas, We Work Remotely, company career pages on Greenhouse/Lever/Ashby from `careerBoards`, optional Adzuna, Jooble and SearXNG), each failing on its own. Career-page remote jobs count as remote only when open to the UAE, EMEA or worldwide (`remoteFromUae`). Jobs older than 30 days are dropped. SearXNG runs on the user's homelab and is reached over Tailscale; it reads single job posts with schema.org JobPosting data.
- Rule filter: target titles, senior words, description deal-breakers, UAE on-site vs. truly remote, region locks, Emiratization roles, job age
- Link check before scoring, combining our rules with career-ops': 404/410, clear "closed" wording (curly quotes, "until filled" sentences handled), Apply button, redirects that lose the job id. A warning instead of removal when unsure.
- AI scoring (1-5, five factors, bands, hard stops, confidence) and tailoring, Gemini model fallback, quota handling
- Duplicate removal by company + title and by cleaned-up link
- Urgent hiring and startup jobs get tags, extra UAE searches (`localQueries`) and a plus in role fit
- Skills to learn: skills added to tailored CVs, counted across jobs, in their own tab
- Referral helper, part 1: contacts (LinkedIn import or by hand), matched to jobs by company; job cards, job details and Telegram show who you know. Contacts never go to the AI.
- Referral helper, part 2: per-job message drafts (referral ask to someone you know, or a note to a founder, engineer or recruiter), a 300-character note plus a full message, LinkedIn people-search links, edit/copy/mark sent or replied. The AI writes [Name] and [My name].
- Referral helper, part 3: Telegram follow-up reminders. Messages marked sent: after 5 days, then 4 more. Applications: after 10 days, then 7 more. At most two each, moved on only after Telegram accepted the message, and never shown in the public run summary.
- Referral helper, part 4: People page with each person's next step (send draft, wait, follow up, keep talking, ask for a referral), open jobs at their company, notes, message history, and a Messages view filtered by status.
- Referral helper, part 5: startup leads. A daily `leads` pipeline step (at most every 20 hours) searches funding news via SearXNG (`leadQueries`), one AI call extracts announcements, and only UAE software startups are kept, one per company, with the link taken from the search result. Leads tab, Telegram lines, and founder-note drafts (`SPECULATIVE` outreach).
- Referral helper, part 6: weekly `events` step (at most every 6.5 days) finds UAE developer meetups from SearXNG titles and snippets (`eventQueries`); event pages are never opened. One-off UAE developer events in the next 30 days go to Telegram once each.
- ATS-friendly CV layout in PDF and Word, keyword coverage check, number-safety rules on tailored bullets and summary
- Dashboard: job list, job detail with score factors, CV and cover letter downloads, skip/apply, application tracker (9 statuses), Skills to learn, Run now
- Telegram run summary, failure alerts, CI, deploy files for Render and Vercel, 78 unit tests

### Half-done
- **Claude API:** supported, but Gemini is the default everywhere (workflow, render.yaml).
- **Tailoring adds skills the CV doesn't have** (`addedSkills`), on purpose: the user chose this for ATS. They go in the skills section only (never in bullets) and are listed under Skills to learn.
- **Duplicates:** reposts of the same job with a new link and a new title are still stored twice.
- **Score factors** are new: jobs scored before them only have the converted 1-5 number.
- **Application tracking:** statuses, notes and follow-up reminders, but no dates per stage.
- **Tests:** no tests for the scoring, tailoring or collector services, the controller, or the dashboard.

### Left to do
- Database migrations instead of `db push`, once the schema settles
- Repost detection (career-ops `detect-reposts.mjs`): same company and role listed again with a new link
