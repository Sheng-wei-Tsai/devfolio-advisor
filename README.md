# DEVFOLIO/ADVISOR

AI-powered portfolio intelligence with **evidence-checked code reviews**. Inspect a synthetic repository in the zero-auth **Public Review Workbench (`/demo`)**, or connect your GitHub account to get actionable feedback from three `claude-sonnet-4-6` advisors (**Frontend Engineer**, **Backend Architect**, and **UX/UI Designer**).

- **Public Workbench (no sign-in)**: [`devfolio-advisor.vercel.app/demo`](https://devfolio-advisor.vercel.app/demo)
- **28-Second Computer-in-Use Demo**: [`docs/demo/devfolio-advisor-demo.mp4`](docs/demo/devfolio-advisor-demo.mp4)
- **Engineering Case Study (Architecture + 6 Real Challenges Solved)**: [`docs/ENGINEERING_CASE_STUDY.md`](docs/ENGINEERING_CASE_STUDY.md)
- **Workbench Decision Record**: [`docs/review-workbench.md`](docs/review-workbench.md)

![Devfolio Advisor Public Review Workbench](docs/demo/devfolio-advisor-poster.png)

## Features

- **Public review workbench (`/demo`)** — inspect synthetic source excerpts, switch across Frontend / Backend / UX perspectives, edit authored sample reviews, run six deterministic output-contract checks, trigger a flawed review to watch fabricated file paths fail (`lib/redis.ts`), complete tasks, and export a Markdown report without signing in or making a live AI call.
- **Deterministic output-contract evaluation** — shared TypeScript evaluator (`lib/evaluateReview.ts`) powers the browser workbench, 13 Node unit tests, a CI fixture runner (`npm run eval`), and non-breaking contract metadata headers (`X-Devfolio-Contract-Passed`, `X-Devfolio-Contract-Score`) on live `/api/analyze` responses.
- **GitHub OAuth + bounded code snapshots** — pulls recent repositories and fetches up to 12 prioritized source files (`18,000`-char budget, 8-second timeout) for grounded reviews.
- **3 specialized Claude Sonnet 4.6 advisors** — retry-backed non-streaming analysis (`messages.create` with exponential backoff on `529` overload spikes) for reliable serverless execution.
- **Accumulating action checklist** — stable title-slug keys merge new recommendations without wiping completed tasks, persisted in `localStorage` and synced to Supabase.
- **Hardened API boundaries** — `proxy.ts` gates `/dashboard/*`, protected API routes (`/api/analyze`, `/api/checklist`, `/api/results`) enforce HTTP-only `gh_token` authentication (`401`), and `npm audit` reports **0 vulnerabilities**.

## Tech Stack

- **Framework**: [Next.js 16.4](https://nextjs.org/) (App Router, Turbopack, `proxy.ts`) + React 19 + TypeScript 5
- **AI**: [Anthropic Claude](https://www.anthropic.com/) (`claude-sonnet-4-6`)
- **Database**: [Supabase](https://supabase.com/) (PostgreSQL persistence)
- **Styling & Fonts**: Tailwind CSS v4, Framer Motion, self-hosted `next/font/google` (`JetBrains Mono` + `Space Grotesk`)
- **Testing & CI**: Node built-in test runner (`node --test`), CLI fixture evaluator, ESLint 9 flat config, GitHub Actions

## Getting Started

### 1. Clone & install

```bash
git clone https://github.com/Sheng-wei-Tsai/devfolio-advisor.git
cd devfolio-advisor
npm install
```

### 2. Set up environment variables

Copy the example file and fill in your keys (not required to run `/demo`, `npm test`, or `npm run eval`):

```bash
cp .env.local.example .env.local
```

| Variable | Description |
|---|---|
| `GITHUB_CLIENT_ID` | GitHub OAuth App client ID |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth App client secret |
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anonymous/public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service role key (server-side API routes only) |
| `ANTHROPIC_API_KEY` | Anthropic API key |
| `NEXT_PUBLIC_APP_URL` | App base URL (e.g. `http://localhost:3000`) |

### 3. Run locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) or jump directly to the zero-auth workbench at [http://localhost:3000/demo](http://localhost:3000/demo).

## Validation & Quality Gates

```bash
npm test          # 13 unit & negative tests (fabricated citations, duplicate titles, 6th-entry cap)
npm run eval      # 4 authored fixture expectations (nonzero exit on regression)
npm run lint      # ESLint 9 flat config (Next 16 core-web-vitals + TypeScript)
npx tsc --noEmit  # Strict TypeScript check
npm run build     # Next.js 16 Turbopack production build
```

See [docs/ENGINEERING_CASE_STUDY.md](docs/ENGINEERING_CASE_STUDY.md) for the full problem/solution walkthrough and [docs/review-workbench.md](docs/review-workbench.md) for contract limitations.

## License

MIT
