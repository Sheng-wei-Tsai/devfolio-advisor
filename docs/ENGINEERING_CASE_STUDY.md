# Engineering Case Study — Devfolio Advisor

> **Live App & Public Workbench**: [devfolio-advisor.vercel.app/demo](https://devfolio-advisor-sheng-wei-tsais-projects.vercel.app/demo) (no sign-in required)  
> **28-Second Computer-in-Use Demo**: [`docs/demo/devfolio-advisor-demo.mp4`](./demo/devfolio-advisor-demo.mp4)  
> **Stack**: Next.js 16.4 (App Router + Turbopack + `proxy.ts`), TypeScript 5, React 19, Anthropic Claude Sonnet 4.6, Supabase PostgreSQL, Octokit, Tailwind CSS v4, Node Native Test Runner

---

## 1. What It Does & The Problem It Solves

Early-career and mid-level developers often submit GitHub portfolios without ever receiving a structured review from a senior Frontend Engineer, Backend Architect, or UX/UI Designer. Existing AI code-review demos suffer from two recurring failure modes:

1. **Uninspectable OAuth / API-key walls**: A recruiter or hiring manager landing on the project cannot see what the tool actually does without connecting their personal GitHub account or provisioning API keys.
2. **Unverified AI output ("hallucinated advice")**: LLMs frequently cite non-existent files (e.g., recommending changes to `lib/redis.ts` in a project that does not use Redis), drop required sections, or silently break downstream checklist parsers.

**Devfolio Advisor** solves both problems in one lightweight codebase:
- **Authenticated 3-Persona GitHub Reviewer (`/dashboard`)**: Connects via GitHub OAuth, pulls bounded source snapshots (`MAX_FILES = 12`, `MAX_TOTAL_CHARS = 18,000`, 8-second timeout), and runs three specialized `claude-sonnet-4-6` personas (**Frontend**, **Backend**, **UX / UI**) with persistent, accumulating improvement checklists.
- **Zero-Auth Public Review Workbench (`/demo`)**: Lets any visitor inspect five synthetic repository excerpts, edit authored sample reviews across all three perspectives, run **six deterministic output-contract checks** locally in the browser, trigger an intentionally flawed review to watch fabricated citations fail, check off tasks, and export a provenance-labelled Markdown report.

---

## 2. System Architecture

```mermaid
flowchart LR
  Visitor["Recruiter / Visitor"] --> Home["/ Terminal Landing"]
  Home --> Demo["/demo Public Workbench (No Auth)"]
  Home --> OAuth["GitHub OAuth (/api/auth/github)"]

  Demo --> Eval["lib/evaluateReview.ts (6 Contract Checks)"]
  Eval --> Parser["lib/extractChecklist.ts (Shared Parser)"]
  Eval --> Export["Markdown Report Export"]

  OAuth --> Proxy["proxy.ts (Cookie Gate)"]
  Proxy --> Dash["/dashboard"]
  Dash --> Analyze["POST /api/analyze (Auth + Rate Limit)"]
  Analyze --> GH["lib/repoCode.ts (Bounded 8s Snapshot)"]
  Analyze --> Claude["Anthropic Claude Sonnet 4.6 (Retry Backoff)"]
  Claude --> Eval
  Dash --> Persist["/api/checklist & /api/results (Supabase + localStorage)"]
```

Key architectural choices:
- **Shared parser boundary**: Both production checklist extraction (`/api/checklist`, `AdvisorPanel.tsx`) and the public evaluator (`lib/evaluateReview.ts`) import the exact same `extractChecklistItems()` function so tests exercise the real parsing boundary.
- **Structural evidence ≠ semantic judgment**: The evaluator explicitly separates verifiable contract invariants (5 items, sequential `1–5` numbering, distinct normalized titles, non-empty details, backtick file citation per item, every cited path exists in the snapshot) from subjective advice quality, rather than displaying an opaque "AI quality score".

---

## 3. Real Engineering Challenges & How I Solved Them

### Challenge 1: Serverless `ERR_EMPTY_RESPONSE` & Anthropic `529` Overloaded Spikes
- **What broke**: Originally `/api/analyze` streamed Claude responses directly to the browser. On serverless deployments, long-running streams intermittently dropped with `ERR_EMPTY_RESPONSE`, and Anthropic `529 overloaded_error` spikes aborted an entire 3-persona run mid-way.
- **How I solved it** ([`app/api/analyze/route.ts`](../app/api/analyze/route.ts)):
  - Switched from brittle streaming to deterministic `anthropic.messages.create({ stream: false })` wrapped in `createWithRetry` (up to 3 retries with `1.5s → 3.0s → 4.5s` backoff on `overloaded` / `529` errors).
  - Bounded GitHub code snapshot retrieval (`fetchRepoCode`) with a hard `8000ms` `Promise.race` timeout and `18,000`-character budget so slow/large repositories degrade cleanly to metadata-only review instead of timing out the serverless function.
  - Updated `README.md` to accurately reflect non-streaming retry-backed execution instead of leaving stale "streaming" claims.

### Challenge 2: Eliminating Hallucinated File Citations & Building an Inspectable Evaluation Harness
- **What broke**: Without a contract verifier, an LLM review can skip numbers, repeat concerns, omit file references, or hallucinate plausible file paths (`lib/redis.ts`) that do not exist in the repository snapshot. Meanwhile, recruiters had no safe way to inspect the review workflow without OAuth.
- **How I solved it** ([`lib/evaluateReview.ts`](../lib/evaluateReview.ts), [`components/ReviewWorkbench.tsx`](../components/ReviewWorkbench.tsx), [`tests/evaluateReview.test.mjs`](../tests/evaluateReview.test.mjs)):
  - Built a pure TypeScript 6-check contract evaluator (`count`, `sequence`, `unique`, `details`, `citations`, `grounding`) that runs identically in the browser (`/demo`), Node's built-in test runner (`npm test` — 13 regression tests including fabricated-path and extra-6th-entry negative cases), and CI (`npm run eval` via `.github/workflows/evaluation.yml`).
  - Wired `evaluateReview()` into live `POST /api/analyze` to attach non-breaking `X-Devfolio-Contract-Passed` and `X-Devfolio-Contract-Score` response headers whenever a code snapshot is present.
  - Added an intentionally flawed sample (`Try a flawed review`) directly in `/demo` so visitors can verify failure detection in one click.

### Challenge 3: Securing Service-Role API Routes & Removing Build-Time Secret Coupling
- **What broke**: During security review, `middleware.ts` only matched `/dashboard/:path*`. That left `POST /api/analyze` (which spends Anthropic API credits) and `/api/checklist` + `/api/results` (which used `SUPABASE_SERVICE_ROLE_KEY`) callable without a `gh_token` cookie. Additionally, top-level `createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, ...)` caused crashes when building without production secrets.
- **How I solved it** ([`app/api/analyze/route.ts`](../app/api/analyze/route.ts), [`app/api/checklist/route.ts`](../app/api/checklist/route.ts), [`app/api/results/route.ts`](../app/api/results/route.ts), [`app/api/auth/github/callback/route.ts`](../app/api/auth/github/callback/route.ts), [`proxy.ts`](../proxy.ts)):
  - Enforced `gh_token` cookie authentication (`401 Unauthorized`) across all three protected API routes while keeping `/demo` 100% public and API-free.
  - Moved Supabase and Anthropic client creation into lazy helpers (`getServiceSupabase()`, `getAnthropicClient()`), enabling clean builds with zero runtime credentials.
  - Hardened the OAuth session cookie with `sameSite: "lax"`, `path: "/"`, `httpOnly: true`, and `secure: process.env.NODE_ENV === "production"`, and migrated deprecated `middleware.ts` to Next.js 16's `proxy.ts`.

### Challenge 4: Preserving Completed Checklist Progress Across Re-Runs
- **What broke**: Re-running AI analysis on an updated repository previously overwrote the user's checklist state, wiping out already-completed tasks or creating duplicates when Claude re-flagged an existing issue.
- **How I solved it** ([`lib/extractChecklist.ts`](../lib/extractChecklist.ts), [`components/ChecklistPanel.tsx`](../components/ChecklistPanel.tsx)):
  - Derived deterministic keys via `stableKey(category, title)` (normalized lowercase slug) and implemented `mergeChecklistItems(existing, incoming)` so existing/completed tasks stay intact while genuinely new concerns append cleanly.
  - Paired instant `localStorage` reads (with runtime shape validation that auto-evicts legacy schemas) with background Supabase sync so UI interactions remain zero-latency.

### Challenge 5: Remediating 18 Dependency CVEs & Migrating to Next.js 16 + React 19 Rules
- **What broke**: `npm audit` on the original Next.js `15.2.4` lockfile flagged **18 vulnerabilities (2 critical, 9 high, 7 moderate)**, including critical `next <= 16.3.0-preview.10` and `cross-spawn` advisories. Upgrading to Next.js 16 also removed `next lint` and introduced stricter React 19 hook rules (`react-hooks/set-state-in-effect`).
- **How I solved it** ([`package.json`](../package.json), [`eslint.config.mjs`](../eslint.config.mjs), [`components/ChecklistPanel.tsx`](../components/ChecklistPanel.tsx)):
  - Upgraded to `next@16.4.6` and `eslint-config-next@16.4.6`, migrated to ESLint flat config (`eslint.config.mjs`), and brought `npm audit` from **18 vulnerabilities → 0 vulnerabilities**.
  - Refactored `ChecklistPanel`'s hydration effect into a cancellation-safe async effect (`let cancelled = false`) eliminating cascading synchronous `setState` renders and preventing stale-response races when switching repositories rapidly.

### Challenge 6: Fixing Our Own Frontend Anti-Patterns (Render-Blocking Fonts & Tailwind v4 Unlayered Reset)
- **What broke**: Ironically, `lib/advisors.ts` used *"The `<link>` tags in `app/layout.tsx` block the main thread — replace them with `next/font/google`"* as its canonical senior Frontend review example — while `app/layout.tsx` itself still loaded Google Fonts via render-blocking `<link>` tags and fell back to `Arial` on display headlines. Visual QA during demo recording also caught an unlayered `* { margin: 0; padding: 0; }` rule in `app/globals.css`, which in Tailwind CSS v4 silently overrides all `@layer utilities` (`p-6`, `px-5`, `py-3`, `mb-10`) across `/` and `/dashboard`.
- **How I solved it** ([`app/layout.tsx`](../app/layout.tsx), [`app/globals.css`](../app/globals.css)):
  - Migrated to `next/font/google` (`JetBrains_Mono` + `Space_Grotesk`) with CSS variables (`--font-mono`, `--font-display`) so fonts are self-hosted at build time with zero layout shift.
  - Moved the box-sizing rule into `@layer base` so Tailwind v4 Preflight and spacing utilities cascade properly across every route.

---

## 4. Verification Snapshot

| Check | Command | Result |
|---|---|---|
| Contract unit tests | `npm test` | **13 / 13 PASS** (including fabricated paths, duplicate titles, 6th-entry rejection) |
| Authored fixture eval gate | `npm run eval` | **4 / 4 fixtures match expectations** (3 valid + 1 intentionally invalid) |
| Static type check | `npx tsc --noEmit` | **0 errors** |
| ESLint (Next 16 flat config) | `npm run lint` | **0 errors, 0 warnings** |
| Dependency audit | `npm audit` | **0 vulnerabilities** (down from 18) |
| Production build (Turbopack) | `npm run build` | **PASS** (`12/12` routes compiled cleanly with `proxy.ts`) |
