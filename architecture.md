# Application Architecture

## Overview

This app is a React + TypeScript spreadsheet application with a strong focus on:
- multi-sheet workbook structure
- date-scoped sheet filtering and snapshot views
- local persistence with IndexedDB and optional localStorage fallback
- API sync to a PHP backend with offline queue support
- authentication and role-based access control
- PWA service worker support

## High-level structure

### Frontend

- `src/routes/__root.tsx`
  - root layout for the app
  - wraps content in `QueryClientProvider`
  - registers the service worker in production
  - defines error and 404 boundaries

- `src/routes/index.tsx`
  - main application route
  - uses `AuthProvider` and `WorkbookProvider`
  - renders `LoginScreen` when no authenticated user exists
  - renders `Spreadsheet` when a user is signed in

- `src/components/spreadsheet/Spreadsheet.tsx`
  - main spreadsheet UI wrapper
  - consumes workbook state via `useWorkbook()`
  - renders the sheet grid, toolbar, date filter, and admin panels
  - manages local UI state such as selection, editing, zoom, and panels
  - synchronizes active date selection with workbook state

- `src/components/auth/LoginScreen.tsx` and `src/components/auth/SignupScreen.tsx`
  - handle local and API login/signup flows
  - authenticate users and store session data

- `src/components/admin/AuditPanel.tsx` and `src/components/admin/UsersPanel.tsx`
  - admin-only panels for audit logs and user management

- `src/components/spreadsheet/Grid.tsx`
  - renders the spreadsheet grid itself
  - handles cell selection, navigation, editing, and formatting

- `src/components/spreadsheet/SheetTabs.tsx`
  - renders sheet tab navigation and sheet switching

- `src/components/spreadsheet/Toolbar.tsx`
  - provides spreadsheet actions like save, undo/redo, formatting, and date controls

### Router and app boot

- `src/router.tsx`
  - creates the TanStack router using `routeTree.gen.ts`
  - attaches a `QueryClient` to router context

- `src/start.ts`
  - configures TanStack React Start middleware
  - installs error handling and CSRF protection
  - ensures server functions are protected from cross-site requests

### Persistence and sync

- `src/lib/spreadsheet/workbook-store.tsx`
  - central workbook provider and state manager
  - exposes `useWorkbook()` for spreadsheet components
  - stores workbook model, current sheet, active date, evaluated values, audit log, undo/redo stacks, clipboard, pending save state, and sync state
  - initializes sync service and subscribes to sync state changes
  - loads workbook state from the API first, then falls back to IndexedDB/localStorage
  - persists workbook and audit data to IndexedDB and writes same JSON to localStorage when available
  - auto-syncs pending changes and keeps server date lists up to date
  - handles `setActiveSheetDate()` by flushing edits for the previous date and loading new day-scoped sheet data

- `src/lib/storage/idb.ts`
  - minimal key/value wrapper for IndexedDB
  - stores large data objects such as workbook JSON, audit logs, and pending sync queue
  - automatically falls back to an in-memory Map when IndexedDB is unavailable
  - exports `idbGet`, `idbSet`, `idbRemove`, `idbKeys`, and `isIndexedDbActive`

- `src/lib/sync-service.ts`
  - sync layer for workbook structure, audit log, and per-sheet cell data
  - communicates with the backend API at `/api` (or local dev API URL)
  - checks API availability and tracks offline state
  - stores pending sync changes in IndexedDB and migrates older localStorage queues
  - merges outgoing cell updates by sheet/date and avoids duplicate queue growth
  - exposes sync state events via `onSyncStateChange()`
  - saves only changed cells for the active sheet/date, rather than overwriting the entire workbook

### Auth

- `src/lib/auth/auth-store.tsx`
  - local authentication provider
  - persists users, current session, and auth token in localStorage
  - integrates with the backend API for login/register when available
  - supports offline fallback for local accounts
  - provides `useAuth()` and `ensureApiSession()` for workbook save flows

## Spreadsheet domain model

### Workbook and sheet model

- `Workbook` represents the entire workbook structure, including:
  - `name`
  - `sheets`
  - `activeSheetId`

- `Sheet` includes:
  - `id`, `name`, `templateId`
  - `columns`, `rowCount`, `headerRows`, `merges`
  - `cells` keyed by A1-style addresses
  - optional `rowDays` and `structuralRows`

- The app preserves both sheet structure and per-sheet date-scoped cells.
- Generated templates come from `src/lib/spreadsheet/reference-sheets.ts` and `src/lib/spreadsheet/templates.ts`.

### Date modes and filtering

- `src/lib/spreadsheet/date-filter.ts`
  - determines how each sheet is scoped to dates:
    - `column` — date column per row
    - `snapshot` — one date in the header for the whole sheet
    - `rows` — rows are stamped with their entry day
  - provides helpers for:
    - parsing label dates and cell dates
    - finding the date column
    - computing available dates in a sheet
    - filtering rows for the active date
    - preserving structural rows across date filtering

- Date scoping is implemented by `renderWorkbookForDate()` in `workbook-store.tsx`.
  - the active sheet is filtered to show only rows matching `activeDate`
  - snapshot sheets are rebuilt to the selected snapshot date
  - rows without explicit day values may be stamped with `todayKey()`

### Formula engine

- `src/lib/spreadsheet/engine.ts`
  - evaluates spreadsheet formulas and resolves cross-sheet references
  - provides utilities for `addr()`, `parseAddr()`, formula shifting, and value formatting
  - used by the workbook provider to compute derived values for filtering and presentation

## Data loading and save flow

1. On startup, `WorkbookProvider` calls `loadLatestWorkbook()`.
2. `syncLoad()` attempts to fetch the latest workbook and audit log from the API.
3. If the API load succeeds:
   - the workbook is normalized and legacy row stamping is applied
   - the workbook is evaluated
   - the active sheet is date-filtered using the current `activeDate`
   - the current sheet's saved cells are loaded from the backend cells table
   - any queued local changes for that sheet/date are merged in
4. If the API is unavailable, the provider falls back to local IndexedDB and then localStorage.
5. When users edit cells:
   - the provider updates workbook state immediately
   - dirty cell addresses are tracked by sheet/date bucket
   - changes are marked pending in the sync state
6. On `saveWorkbook()` or date switch:
   - the current sheet/date changes flush pending cells to the server if possible
   - failed saves are queued locally for later sync
   - the workbook structure and audit log are persisted locally

## Key runtime flows

### Active sheet and date behavior

- `Spreadsheet.tsx` reads `sheet`, `activeDate`, and `setActiveSheetDate` from `useWorkbook()`.
- `DateFilter` and `sheetAvailableDates()` decide which dates the current sheet supports.
- When the current sheet needs a date but none is selected, `Spreadsheet` auto-selects the latest available date.
- Changing `activeDate` triggers a reload of only the active sheet data, not the entire workbook.

### Offline and sync resilience

- The app uses IndexedDB for large state and pending sync data.
- If IndexedDB is unavailable, `src/lib/storage/idb.ts` keeps data in-memory for the session.
- `sync-service.ts` maintains a pending queue across reloads.
- Local auth and workbook structures still work offline; saves queue until connectivity returns.

## Deployment and build

- `package.json` uses Vite as the frontend build tool.
- `src/start.ts` configures server middleware for production and SSR.
- `public/sw.js` powers PWA caching and update behavior.
- Service worker registration is handled in `src/routes/__root.tsx`.

## Notable design decisions

- separation of workbook structure vs per-sheet cell payloads
- date-based sheet rendering through a single `activeDate` in provider state
- persistent sync queue for offline edits
- rollback and audit history baked into the workbook provider
- localStorage is used for small auth/session keys and backward compatibility, while IndexedDB is the canonical large-data store
- file-based TanStack router with a root query context for React Query
