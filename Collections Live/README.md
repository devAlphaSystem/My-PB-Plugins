# PB Collections Live

Updates the Collections record list and total count without reloading the dashboard or rebuilding the table after each change. The plugin uses PocketBase's realtime connection and the current superuser session. It manages the list data and uses the dashboard's field renderers, search controls, record drawers, styles, and credits.

The extension loads from `pb_hooks` and works without the other plugins in this repository. Installation does not replace the executable, modify PocketBase source files or collections, or add a separate API or authentication system.

## Installing on an existing instance

On Linux, stop PocketBase and run this from the instance's directory or its `pb_hooks` directory:

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Collections%20Live/install.sh | bash'
```

The installer installs or replaces only this plugin's three files from the repository's `main` branch. If the current directory is named `pb_hooks`, it installs there. Otherwise, it uses or creates `pb_hooks` directly inside the current directory. It requires Bash, curl, GNU tar, gzip, and GNU coreutils.

For manual installation:

1. Use the official executable for PocketBase v0.40.0 or later with the admin dashboard and JavaScript hooks enabled.
2. Stop the instance. Copying files while the hooks watcher is active may restart PocketBase before installation finishes.
3. Merge this package's `pb_hooks` directory into the instance's existing hooks directory, preserving all other files.
4. Start the instance, sign in as a superuser, reload the dashboard with Ctrl+Shift+R, and open Collections at `/_/#/collections`.

Installed directory structure:

```text
pocketbase or pocketbase.exe
pb_data/
pb_hooks/
    your_existing_files.pb.js
    pb_collections_live.pb.js
    pb_collections_live/
        ui/
            main.js
            sync.js
```

For a custom `--hooksDir`, copy the contents of this package's `pb_hooks` directory into that directory. The hook reads its location from `__hooks`. The plugin needs no extra flags, packages, compilation, collections, migrations, or writable storage.

## Live listing

The extension registers its record list before the dashboard starts its router. When the list mounts, it loads `sync.js` from the extension's public asset URL. It keeps the page's search, sort, selected collection, record drawer callbacks, and refresh control. Each loaded record keeps its identity, so a field update can reuse the existing row and the dashboard's renderer for that field.

The plugin groups realtime events that arrive close together before querying the record API. A field update can fetch just the affected record. If the change may affect which records appear or their order, the plugin queries the ordered IDs and total, then fetches affected or newly included records. PocketBase evaluates the filter and sort on the server.

Load more adds 40 records to the loaded range. Later updates keep that capacity. Records that remain in the range keep their rows and selection. Deleted records and records that leave the filter or range leave the selection. If you are at the top of the list, updates keep you there. If you have scrolled down, the plugin tries to keep a visible row at the same position when rows above it move. Changes to field definitions can recreate affected rows.

New rows use the dashboard's green success background. Changed rows use its blue information background. Each highlight lasts 1.5 seconds, and another value change restarts it. Initial loading, changing the collection, filter, or sort, and loading more records do not highlight rows. Repeated notifications with identical values do not restart a highlight. The colors follow the dashboard's light and dark themes.

The refresh button checks the loaded range against the server without reloading the dashboard. Returning to the tab, going back online, or reconnecting realtime also checks for missed updates.

The plugin supplies the total count and replaces only that part of the footer. Credits and Update Notifier notices stay in place. The dashboard's original count calculation may still make requests when you change the collection or filter, or click refresh.

The count shows a connection status: Connecting, Syncing, Live, Offline, Sync error, or Polling. If synchronization fails, the list keeps its last loaded data. Counts and field values may be out of date while the connection is offline or has an error.

Base and auth collections use realtime events. View collections do not emit those events. Views and lists that depend on views check for changes every 10 seconds while the tab is visible and show Polling. The plugin follows relations through at most six levels. Filters containing `@collection.` subscribe to available collections to detect changes. Large loaded ranges and filters that reference many collections increase the number of queries and subscriptions.

The record editor remains the dashboard's drawer. List updates do not overwrite unsaved edits in an open drawer. They also do not refresh that drawer's contents. If another client changes the record, reopen it to edit the server's current version.

The plugin synchronizes record data. It does not detect external changes to collection definitions or direct database writes that bypass PocketBase's events. Dashboard schema changes use the existing collection reload flow. Applications and hooks should use PocketBase APIs and model save and delete methods so PocketBase emits realtime events.

## Compatibility and validation

Use the official dashboard bundled with PocketBase v0.40.0 or later. PocketBase marks its dashboard extension API as experimental. Custom dashboards and extensions that replace the same record list need a separate compatibility check. Check each new PocketBase version before upgrading.

This checkout does not include automated tests or saved browser results for the plugin. Before using it on your instance, check:

- Create, update, and delete records from another client. Check filters, sort order, related fields, empty lists, and totals.
- Load 40 then 80 records. Check that unchanged rows, selection, and scroll position survive later updates.
- Keep unsaved edits in an open record drawer while another client updates the record. Check that the list changes without overwriting the drawer.
- Check view collections and lists that depend on views. Confirm that Polling appears and changes arrive on the 10-second interval.
- Check the green and blue highlights in both themes. They should clear after 1.5 seconds and should not restart after an unchanged refresh or Load more.
- Go offline and reconnect. Check that the list recovers, then verify manual refresh, JSON export, narrow screens, and use with the other plugins.

Linux installer execution and compatibility with custom dashboards or future versions remain unverified.

Integration references:

- [Native Collections page and footer](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/collections/pageCollections.js?rev=refs%2Ftags%2Fv0.40.0).
- [Native record list and field rendering](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/records/recordsList.js?rev=refs%2Ftags%2Fv0.40.0).
- [Dashboard extension loading before router initialization](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/main.js?rev=refs%2Ftags%2Fv0.40.0).
- [Native dashboard extension serving](https://ganigeorgiev.com/pocketbase/pocketbase/files/apis/extensions.go?rev=refs%2Ftags%2Fv0.40.0).
- [PocketBase realtime API](https://pocketbase.io/docs/api-realtime/).
