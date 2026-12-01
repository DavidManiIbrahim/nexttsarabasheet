---
name: qa-tester
description: QA tester for the nextTsarabaSheets spreadsheet app. Use when asked to "QA", "test the app", "scan the app", "run QA", "regression test", or "check everything works" before a release or deploy. Runs the automated checks (unit tests, typecheck, lint, build), probes the running dev app in the browser, and walks the spreadsheet, auth, and analytics features, then reports pass/fail with evidence.
---

# QA tester: nextTsarabaSheets

Stack: TanStack Start + React 19 + TypeScript + Tailwind, Vite. Backend is the app's own `/api` routes (`src/routes/api/$.ts` → `src/server/api.ts`) backed by MongoDB (default `mongodb://127.0.0.1:27017`, database `nextTsarabaSheets`; see `.env.example`). Set `VITE_API_BASE` to use another API instead. Dev URL: `http://localhost:3000`.

## 1. Automated checks (run in this order)

```bash
npm install --no-save --no-audit --no-fund   # npm ci fails: lockfile is out of sync with package.json
npx vitest run                               # unit tests in src/**/*.test.ts
npx tsc --noEmit -p tsconfig.json            # typecheck
npx eslint .                                 # lint (mostly Prettier formatting)
npx vite build                               # production build
npm run test:e2e                             # Playwright e2e (mocked API, uses installed Chrome)
E2E_REAL=1 npx playwright test e2e/real-backend.spec.ts   # against live MongoDB; writes a test account
```

Known baseline (2026-12-01): vitest 21/21 pass, tsc clean, eslint clean (0 problems),
build succeeds, e2e 4/4 pass (+1 real-backend when opted in). Any new lint warning or failing test is a regression.

**Side effect to undo:** `vite build` regenerates `src/routeTree.gen.ts`. Run
`git checkout -- src/routeTree.gen.ts` afterwards unless the route tree really changed.

Never commit or push as part of QA. Never use `git push --force` or rewrite history (this repo is connected to Lovable).

## 2. Start the app

```bash
npx vite dev --port 3000
```

Without MongoDB running, `/api/health` returns 503 and the app falls back to offline (local) mode.
Report that as an environment limitation, not an app bug. Check it with:
`curl -s http://localhost:3000/api/health` (expect `{"ok":true}`).

Local MongoDB on this machine: `~/Downloads/mongodb-macos-x86_64-7.0.48/bin/mongod --dbpath ~/data/db --bind_ip 127.0.0.1 --fork --logpath ~/data/mongod.log`.
QA writes test accounts into the database. The first account ever registered becomes admin, so clear
test data afterwards (`db.dropDatabase()` on `nextTsarabaSheets` with mongosh) unless the user says otherwise.

## 3. Browser walkthrough

Open a new tab (don't reuse existing ones), then check:

- **Sign in** (`/`): form renders, empty-submit and bad-email errors, link to sign up.
- **Sign up** (`/signup`): fields are name, email, password, role. Validation: email needs `@`, password at least 6 characters, duplicate email rejected.
- **Analytics** (`/analytics`): reachable only when logged in; should redirect otherwise.
- **Spreadsheet** (after login with a test account): typing, Enter/Tab/arrow navigation, Ctrl+Z/Y undo-redo, Ctrl+S save, copy/cut/paste, cross-sheet formulas (e.g. `='A.CASH SUMMARY'!B4`), merge/unmerge, column resize, date filter navigation.
- **RBAC**: standard users can add but not overwrite existing values; locked sheets are read-only; coded headers are admin-only.
- Capture console errors with `read_console_messages` (filter the pattern to `error|Error|fail`). Ignore "Could not establish connection. Receiving end does not exist." — it comes from a browser extension, not the app.

Test credentials: create them through the signup form on localhost, or take them from the project's seed/example files. Never use real credentials, and never put credential values in the report.

## 4. Known issues to re-check

From `docs/date-filter-data-loss.md`:
- Fixed: render loop in the date-filter effect, re-selecting the active day, the blank view when no day is selected, and full reload on day switch.
- **Fixed 2026-11-30 (root cause found by code reading):** the flush in `setActiveSheetDate` looked up pending edits under the active filter day, while `markPending` stored them under `sheetSyncDate()`. With no filter set, row-stamped sheets (KITCHEN, A.CASH SUMMARY, PAY ROLL) never flushed. Both paths now use `sheetSyncDate()` (`src/lib/spreadsheet/date-filter.ts`), covered by `sync-day.test.ts`. Verified end-to-end 2026-12-01 (mocked API and live MongoDB).

## 5. Security checks to verify (do not assume)

- `/auth/register` must ignore any client-sent `role`: only the very first account becomes admin, all later sign-ups are `user` (`src/server/api.ts`). Re-check with a curl that sends `"role":"admin"`.
- Auth token is stored in `localStorage` (`TOKEN_KEY`). Note it; don't treat it as a bug without a stronger finding.

## 6. Report format

Lead with the verdict (ready / not ready), then:

| Area | Check | Result (PASS / FAIL / BLOCKED / SKIP) | Evidence |
|---|---|---|---|

- Put BLOCKED (environment) separately from FAIL (app bug).
- Include the exact command output or error text for each FAIL.
- Include screenshot paths if you took any.
- Finish with the open risks above, ordered by severity.
