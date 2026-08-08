# Disappearing data with the date filter

## Symptoms

Typing into a cell either cleared the cell immediately, or the value survived
until the page was reloaded or a different day was selected, then vanished.

## Causes found and fixed

1. **Render loop resetting the sheet** — `Spreadsheet.tsx` picked a default day
   in a `useEffect` that depended on the `availableDates` *array*. That array is
   rebuilt on every render, so the effect re-ran forever, and each run rebuilt
   the sheet view from the stored copy, throwing away what had just been typed.
   Fixed by depending on the array's contents (a joined string key) and never
   re-setting the filter to `null` when it is already `null`.

2. **Re-selecting the active day rebuilt the view** — `setActiveSheetDate` now
   returns early when the requested day equals the current one, so a no-op
   selection can never discard in-memory edits.

3. **No day selected meant "empty template"** — `filterSheetByDate` returned a
   blank template when the filter was `null`, so every saved row disappeared
   right after a reload (before a day was auto-selected). It now returns the
   full sheet when no day is selected.

4. **A full reload on every date switch** — the mount effect depended on
   `loadLatestWorkbook`, which closes over `activeDate`. Changing the day
   re-ran a complete load and overwrote the edited in-memory workbook (and
   `rawWorkbookRef`) with the copy on disk. The load now runs once on mount.

## Known remaining issue

For sheets whose rows are stamped with an entry day (KITCHEN, A.CASH SUMMARY,
PAY ROLL), a value typed while no day filter is active is still not present in
the persisted workbook after switching to another day and back — the cell is
missing from storage entirely, which points at the row-stamp/flush path in
`setActiveSheetDate` rather than at the filter logic above.
