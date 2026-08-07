# Date Filter

The date filter restricts the visible rows of a sheet to a single day. It lives in
the spreadsheet toolbar (`Spreadsheet.tsx`), has a calendar UI (`DateFilter.tsx`),
and the parsing/detection logic is centralized in `src/lib/spreadsheet/date-filter.ts`.

## Day key format

Every date in the system is normalized to a **day key** string: `"YYYY-MM-DD"`
(e.g. `"2026-08-05"`). All filtering, dot highlighting, and the selected value
are compared using these keys.

## Two ways a sheet can be filtered

A sheet is date-filterable in one of three modes (`sheetDayMode`):

1. **Date column** — a column of per-row dates (detected by `findDateColumn`).
   Rows are shown when their date cell matches the selected day.
2. **Snapshot sheet** — a sheet with no date column whose header label carries a
   single date such as `"Wed, 5th Aug 2026"` (detected by `sheetDate`).
   The whole sheet belongs to one day, so it is shown only when the filter
   matches that day.
3. **Row-stamped sheet** — no date column and no header date. Every row a user
   writes to is stamped with the day it was entered in `sheet.rowDays`
   (`{ "<row>": "YYYY-MM-DD" }`), written by the workbook store on cell edit,
   paste and fill. Rows are then shown only on their stamped day. Workbooks
   saved before stamping existed are migrated on load: non-empty rows are
   attributed to the day the workbook is first opened after the update.

Blank rows are always visible so new data can be entered on any selected day.
A column named "DATE" only counts as a date column once it actually contains
parseable dates; until then the sheet is snapshot- or row-stamped.

## Detection

- `findDateColumn(sheet)` (`date-filter.ts:81`) returns the index of the date
  column:
  1. Prefer a column whose header/label mentions "date" (case-insensitive).
  2. Otherwise scan data cells below the header rows for the first cell that
     parses as a date.
- `sheetDate(sheet)` (`date-filter.ts:40`) returns a day key only for snapshot
  sheets: it returns `null` if a date column exists, otherwise it looks for a
  parseable date in any column header/label.

## Parsing

- `parseLabelDate(label)` (`date-filter.ts:21`) parses a header label. Supported
  formats:
  - Written day: `"Wed, 5th Aug 2026"` (ordinal suffix optional, month abbreviated).
  - ISO: `2026-08-05`, `2026/08/05`, `2026.08.05` (optional trailing time).
  - DMY: `05/08/2026` or `05/08/26` (2-digit years are `2000 + yy`).
- `parseDayValue(v, raw, isDateColumn)` (`date-filter.ts:56`) parses a cell value
  into a day key:
  - Numeric values are treated as **Excel serial dates** only when the column is
    a known date column, and only within a sane range (`25569` = `1970-01-01` to
    `80000` = `2089`).
  - Strings use the same ISO / DMY rules as labels.
  - Anything else returns `null`.

## Available dates and default selection

`Spreadsheet.tsx:114` computes `availableDates`:

- **Date column mode:** walks every data row, resolves the date cell (respecting
  merged cells via `rowDay`), and collects the sorted, unique day keys.
- **Snapshot mode:** `availableDates` is the single `sheetDate` value.

`Spreadsheet.tsx:134` then sets `filterDate`:

- Sheets with no date support: filter cleared (`null`).
- Otherwise the default selection is the **newest available date**
  (`availableDates` is sorted ascending, so the last entry). This means a sheet
  whose data has no entry for "today" still shows rows.
- A date column with no parseable dates at all is left unfiltered.
- The selection resets only when the sheet changes.

The toolbar renders the filter with
`hasDateColumn={hasDateColumn || hasSnapshotDate}` (`Spreadsheet.tsx:556`).

## UI (`DateFilter.tsx`)

- A button shows the currently selected date (`DD/MM/YY`), or today if none.
  When the sheet has no date support it is dimmed and the calendar shows the
  notice "This sheet has no date column."
- Clicking the button opens a month calendar:
  - `ChevronLeft` / `ChevronRight` change the displayed month.
  - Days that appear in `availableDates` get a dot under the number; hovering
    shows `"<day key> has data"`.
  - The selected day is highlighted, today is shown with a subtle background.
  - Clicking a day calls `onChange(dayKey)` and closes the popover.
- Footer actions:
  - **Today** selects today's day key.
  - **Clear** (only when a filter is active) calls `onChange(null)` to unfilter.
- The popover closes on outside click.

## Filtering applied (`Grid.tsx:82`)

`Grid.tsx` builds the visible rows in a `useMemo` keyed on `sheet`, `values`, and
`filterDate`:

- No filter → all data rows.
- Date column present → keep rows where `rowDay(...) === filterDate`.
- Snapshot sheet → show all rows only if `sheetDate(sheet) === filterDate`,
  otherwise none.

`rowDay` (`date-filter.ts:98`) finds the date cell for a row and, when the cell
sits inside a merged range, resolves the merge anchor so merged date cells are
treated correctly. It parses using the evaluated cell value (`values`) so formula
results are honored.
