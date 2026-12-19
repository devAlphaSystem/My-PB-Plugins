# PB Database Insights

Open **Database** in the official PocketBase dashboard to see how much space the main and auxiliary databases use. Expand **Record writes per second** to monitor changes. Run a detailed scan to see how collections use storage and how close their records are to field limits.

The plugin works on its own. It uses the dashboard's current superuser session and theme. Scans are read-only. The plugin saves no history and returns no record values.

## Installing on an existing instance

On Linux, stop PocketBase and run this command from the instance's directory or its `pb_hooks` directory.

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Database%20Insights/install.sh | bash'
```

The installer replaces only this plugin's three files. It downloads them from the repository's `main` branch. It requires Bash, curl, GNU tar, gzip and GNU coreutils.

For manual installation, use the official PocketBase executable with the dashboard and JavaScript hooks enabled.

1. Stop PocketBase so the hooks watcher cannot restart it during installation.
2. Copy the contents of this package's `pb_hooks` directory into the instance's hooks directory. Keep any existing hooks. If you use `--hooksDir`, copy the files there.
3. Start PocketBase and sign in as a superuser. Reload the dashboard with Ctrl+Shift+R and open `/_/#/database`.

```text
pb_hooks/
    pb_database_insights.pb.js
    pb_database_insights/
        api.js
        ui/
            main.js
```

No build, dependencies, migrations or extra collections are required. PocketBase treats its dashboard extension API as experimental. Check compatibility before upgrading.

## Reading a scan

Opening the page or pressing Refresh runs a quick scan. It reads SQLite settings, page counts, file sizes and collection definitions without scanning records. The time shown is local to your browser.

- Allocated space is the page count times the page size. It includes free pages SQLite can reuse. Reusable space may still occupy disk space.
- The SQLite limit is the reported maximum page count times the page size. The filesystem, a quota or available disk space can limit growth sooner. The plugin cannot measure free disk space.
- The database files and write-ahead logs (WAL) have separate sizes. A WAL can contain changes that SQLite has yet to copy into the database file. Adding its size to the allocated space would double-count some data.
- The dashboard uses binary units. One KB is 1,024 bytes. SQLite reports some settings per connection. The column limit comes from the SQLite build's `MAX_COLUMN` option.

Choose **Run detailed scan** to count records and measure fields. This can take time on large databases. Only one detailed scan runs at a time per PocketBase process. A successful quick scan replaces the details. If a request fails, the last successful result stays visible.

The detailed scan uses one query per non-system collection. For wide tables, SQLite may read the table more than once within that query to keep each group of calculations within its aggregate limit. The scan skips views, primary keys, passwords, hidden fields and system fields. The database can change between queries.

### Storage distribution

When SQLite supports `dbstat`, the detailed scan divides the allocated space in `data.db` among collection tables, their indexes, internal and other pages, and reusable pages. The first two categories include system collections. Internal and other pages cover the remaining space, including SQLite metadata and tables outside PocketBase collections. WAL sizes appear separately.

Each collection's share includes its indexes. Expand the collection for the table size, combined index size and a breakdown by index. Average record size divides allocated table bytes by the record count, rounded to the nearest byte. It includes page overhead and excludes indexes and file uploads. Empty tables have no average.

### Field usage

**Filled** shows the percentage and number of records with a value. Empty strings, missing values, empty lists, the default geographic point and PocketBase's empty JSON values count as empty. Stored numbers and booleans count as filled even when they are zero or false. The plugin cannot tell whether a user entered a default value.

| Field               | Largest observed value | PocketBase limit                       |
| ------------------- | ---------------------- | -------------------------------------- |
| Text                | Unicode characters     | Configured maximum or 5,000 characters |
| Editor              | Stored HTML bytes      | Configured maximum or 5 MB             |
| JSON                | Stored bytes           | Configured maximum or 1 MB             |
| Select and relation | Items per record       | Maximum selections                     |
| File                | File names per record  | Maximum files                          |

**Near limit** counts records at 90% through 100% of a positive maximum. **Over limit** counts records above the current maximum. These checks use the units in the table and configured numeric maxima. The scan does not return numeric field values. Select, relation and file fields limited to one entry do not contribute to the near count.

The summary counts each record once. If one field is near its limit and another exceeds it, the record counts only toward **Over limit**. Each field row counts its own matches. For example, 254 characters in a 256-character field use 99.2% of its limit.

The file size limit applies to each upload. The scan reads only the names stored in SQLite and never opens uploads or contacts object storage. Empty collections have no observed maximum. A text value containing a null character prevents SQLite from measuring that field's full length.

## Monitoring writes

Expand **Record writes per second** to start sampling. The first sample sets the baseline. Each subsequent reading divides the change in record counts by the elapsed time on the server. The panel shows creates, updates, deletes and their combined rate. Closing the panel, leaving the page or hiding the tab stops polling. Reopening the panel or returning to the tab starts a fresh sample.

Three counters in process memory track successful PocketBase record events in non-system collections. Each record change counts separately, including changes committed together in one transaction. Failed operations, rollbacks, direct SQL and writes from other processes do not count. The counters reset when PocketBase restarts. The plugin stores no samples on disk.

## API

`GET /api/pb-database-insights?scan=quick` and `GET /api/pb-database-insights?scan=detailed` require superuser authentication. Omitting `scan` runs a quick scan. The endpoint accepts no SQL, file paths or collection names.

The response includes the scan time in Unix milliseconds, the SQLite version and column limit, database metrics, collection summaries and the status of table size measurements. A missing or null measurement means no value was available. Successful requests skip the PocketBase activity log. An invalid scan mode returns HTTP 400. A concurrent detailed scan returns HTTP 423.

`GET /api/pb-database-insights/writes` requires a superuser. It returns the process start marker (`started`), the sample time (`sampled`) in Unix milliseconds and the cumulative `create`, `update` and `delete` counts. Compare samples from the same process only. This request reads memory without querying collection tables.
