# Collections Live

## Overview

This guide covers the records table in [Collections Live](Collections%20Live/pb_hooks/pb_collections_live/ui/main.js). The plugin renders Shablon components and uses PocketBase styles from `upstream/ui/src/css/table.css` and `base.css`.

Workspace mapping was offered on 2026-12-19. The workspace instructions already refer to this file.

## Patterns

Above 600px, size each column from the field type and name. Reserve space for the icon, padding and sort arrow. Keep the header on one line with `txt-ellipsis` and set `title` to the full field name. Record values can wrap without moving adjacent columns.

Keep the dashboard's horizontal scrolling and sticky controls. At 600px and below, the stacked layout uses each cell's `data-name` as its label.

## Formats and language

Use the field name as defined in the collection. Preserve case and underscores.

## Deviations

Collections Live uses fixed table layout on desktop to keep live updates from resizing columns. The name contributes up to 30ch to the width estimate.

## Open questions

None for this scope.

## How to use this file

1. Read the relevant entries before editing.
2. Check the current implementation.
3. Update only the affected patterns.

## Last updated

2026-12-19. Confirmed in code only. Checks covered simulated records, sorting, field visibility and font metrics for six headings. Browser layout remains unverified.
