# PB Cron Manager

Adds controls to the existing Settings > Crons list in PocketBase v0.40.0 or later. Create JavaScript jobs, change schedules, pause or resume jobs, run them manually, and read their saved execution history. The plugin uses the dashboard's components and CSS classes and keeps its settings sidebar. Paused jobs and jobs that could not be registered stay in the same list so you can edit or resume them.

Install the plugin by copying three files and restarting PocketBase. It needs no extra flags, recompilation, executable replacement, packages, collections, or migrations. It works without Hooks Manager.

## Installing on an existing instance

On Linux, stop PocketBase and run this from the instance's directory or its `pb_hooks` directory:

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Cron%20Manager/install.sh | bash'
```

The installer installs or replaces only this plugin's three files from the repository's `main` branch. If the current directory is named `pb_hooks`, it installs there. Otherwise, it uses or creates `pb_hooks` directly inside the current directory. It requires Bash, curl, GNU tar, gzip, and GNU coreutils. See the [repository README](../README.md) for destination checks and failure handling.

For manual installation:

1. Use the official executable for PocketBase v0.40.0 or later with the admin dashboard and JavaScript hooks enabled.
2. Stop the instance. Copying hook files while the watcher is active may restart PocketBase before installation finishes.
3. Merge this package's `pb_hooks` directory into your instance's existing hooks directory, preserving all other files.
4. Start the instance, sign in as a superuser, reload the dashboard with Ctrl+Shift+R, and open Settings > Crons at `/_/#/settings/crons`.

Installed directory structure:

```text
pocketbase or pocketbase.exe
pb_data/
    pb_cron_manager/              created automatically; private persistent data
        jobs.json
        history.json
pb_hooks/
    your_existing_files.pb.js
    pb_cron_manager.pb.js
    pb_cron_manager/
        api.js
        ui/
            main.js
```

If you use `--hooksDir`, copy the contents of the package's `pb_hooks` directory into that directory. Do not create another `pb_hooks` directory inside it. The plugin reads its location from `__hooks`. It stores `pb_cron_manager/jobs.json` and `history.json` inside the configured data directory, including when you use a custom data directory.

The PocketBase process needs permission to read the installed files and create and write to its private data directory. In Docker, keep the data directory on persistent storage. Back up the plugin's data with the instance data. Do not expose these files through `publicDir` or your proxy. They contain executable code and execution details.

## Managing jobs

- Click New cron at the bottom of the list and enter a name, schedule, and JavaScript code. New jobs start paused. Saving one does not enable its schedule.
- To edit a job, change its code, name, or schedule and save. Saving an enabled job updates its scheduler registration immediately.
- Pause removes a job from the scheduler but keeps its saved definition and list entry. Resume registers its saved schedule again. Pausing does not interrupt code that is already running.
- Run now executes the saved code once after confirmation. It works for paused jobs without enabling their schedules.
- Delete removes a managed job's schedule and saved definition after confirmation. Its execution history remains until the history limit removes older entries.

The editor uses a drawer with scrollable fields. The save button's menu offers Save and continue, also available with Ctrl+S or Cmd+S, and Reset form. Reset form restores the last loaded or saved values without writing to the server.

The plugin uses PocketBase's cron registration API to save, pause, resume, and delete jobs. These actions do not edit `pb_hooks` or require a restart. At startup, the plugin registers saved jobs whose schedules are enabled. It does not replay executions missed during downtime.

The plugin manages only jobs it creates. Their native cron IDs start with `pb_cron_manager.`. The manager's API uses each job's generated 20-character ID without that prefix. Jobs registered by PocketBase, Go code, or other hooks keep their existing controls. The manager does not import, edit, pause, or delete those jobs, or change the global cron interval or timezone.

The refresh button updates scheduler registrations and managed job details. The history icon beside it opens history for all managed jobs. On devices that support hovering, row actions appear on hover or keyboard focus. Search matches names, native IDs, and schedule expressions.

Managed rows show the saved name and a badge when paused, running, or unable to register. Hover over the name to see its native ID. Use the row's history button for execution details. Renaming does not change the ID or its history. Displaying a paused job does not register a placeholder in the scheduler or change the native cron API response.

All superusers share saved jobs and history. Revision checks reject changes based on an outdated version. On a conflict, reopen the job and merge your edits before saving again. The backend blocks edits and deletion while the job is running.

Scheduler registration and saving to disk are not one transaction. The plugin may skip a scheduled callback if an update has changed its revision. It does not retry missed executions or guarantee exactly-once execution. If a job reports a registration error, correct its expression or JavaScript and save again.

If the plugin cannot read or write its storage at startup, the dashboard shows an error until the instance restarts. Restoring file access alone does not register all saved schedules. Fix the storage problem, then restart PocketBase to load the jobs and register enabled schedules.

## Schedules

Schedules use PocketBase's native five-field format:

```text
minute  hour  day-of-month  month  day-of-week
0-59    0-23  1-31          1-12   0-6
```

Sunday is `0`, and Saturday is `6`. You can use wildcards such as `*`, ranges such as `1-5`, steps such as `*/5` or `1-20/2`, and comma-separated lists such as `1,10,20`. Seconds, month names, weekday names, and Sunday as `7` are not supported.

Choose a schedule preset, enter a custom expression, or use a PocketBase macro: `@hourly`, `@daily`, `@midnight`, `@weekly`, `@monthly`, `@yearly`, or `@annually`.

| Expression    | Schedule                                   |
| ------------- | ------------------------------------------ |
| `*/5 * * * *` | Every five minutes                         |
| `0 * * * *`   | At the start of every hour                 |
| `0 9 * * 1-5` | At 09:00, Monday through Friday            |
| `0 0 1 * *`   | At midnight on the first day of each month |

PocketBase uses UTC by default. If application code changes the scheduler's timezone, managed jobs use that timezone too. The browser's timezone does not determine when jobs run. The plugin has no per-job timezone setting.

When both day fields are restricted, PocketBase requires both to match. For example, `0 9 1 * 1` runs at 09:00 only when the first day of the month is a Monday. Some cron implementations treat those restrictions as alternatives. See the [schedule parser](https://ganigeorgiev.com/pocketbase/pocketbase/files/tools/cron/schedule.go?rev=refs%2Ftags%2Fv0.40.0) and [scheduler](https://ganigeorgiev.com/pocketbase/pocketbase/files/tools/cron/cron.go?rev=refs%2Ftags%2Fv0.40.0).

## Writing JavaScript jobs

Enter a synchronous JavaScript function body, not a `cronAdd()` registration or a `.pb.js` hook file. The manager registers the schedule and calls your code. Available values include:

- `$app` and the PocketBase JavaScript runtime globals, including `__hooks`.
- Read-only `job` metadata with `id`, `name`, and `expression`.
- `log(message)` to add a string, number, or boolean to execution history. Convert objects to strings before logging them.

Start with a job that only logs a message:

```javascript
log("Job completed.");
```

Save it paused, run it manually, and read its history before enabling a schedule. Use the [PocketBase JavaScript documentation](https://pocketbase.io/js-overview/) for access to records, files, and external services. Jobs run in PocketBase's JavaScript runtime, not Node.js or a browser.

Job code runs synchronously with the PocketBase process's permissions. Async functions and promises are not supported. **There is no sandbox, execution timeout, or cancellation control.** Run only code the instance's administrators trust. A job that runs too long or never finishes can occupy execution resources. The manager does not put database or external changes in a transaction or undo them after an error.

Only one execution of a managed job can run at a time, whether started manually or by its schedule. Different jobs can run at the same time, and other application code can still change their data. Pausing does not cancel a running job. Restarting PocketBase can interrupt a job after it has already changed data or contacted an external service.

## Execution history

The history drawer shows all managed jobs or one selected job. Each execution lists its job name, time, and status. Expand an entry to see its details, error, and logs. Only one entry can be expanded at a time.

The manager saves a running entry before executing code, then records success or failure. History survives dashboard reloads and instance restarts. The interface polls for updates rather than using WebSockets. It saves `log(message)` output within the limits below. Do not log credentials or sensitive record contents.

A manual execution request waits for the job to finish. **Losing the connection or reaching a client timeout does not cancel the job.** Check history before running it again. A request ID prevents the same manual request from starting another execution while its record remains in history. Once that record leaves history, the ID no longer prevents a repeat execution.

When reading history, the plugin marks a running entry from an earlier instance startup as Interrupted. It marks an entry from the current startup as Unconfirmed if the execution is no longer active but its result could not be saved.

Both states leave `finished: ""` and `durationMs: null` in the API. The dashboard shows Unknown for the completion time and duration. Neither status tells you whether the code succeeded or which changes it made. Check the affected data or external system before running the job again. The plugin does not retry these executions.

History covers managed jobs only. The native cron list can start other registered jobs, but its response does not report whether their code succeeded. The plugin cannot reconstruct those results. PocketBase's [cron API](https://ganigeorgiev.com/pocketbase/pocketbase/files/apis/cron.go?rev=refs%2Ftags%2Fv0.40.0) starts jobs asynchronously.

For managed jobs, Run now uses the manager's execution endpoint and records `trigger: "manual"`. Other jobs keep their original run action. A scheduled start and a direct call to `/api/crons/{nativeId}` both record `trigger: "schedule"` for managed jobs. The native callback does not distinguish those sources.

| Limit                           | Value                                                |
| ------------------------------- | ---------------------------------------------------- |
| Saved managed jobs              | 50                                                   |
| Job name                        | Up to 120 characters. Must be unique, ignoring case. |
| Cron expression                 | 128 characters                                       |
| JavaScript source per job       | 32 KiB                                               |
| Retained execution records      | 200 across all managed jobs                          |
| Captured messages per execution | 10                                                   |
| Length of each captured message | 256 characters                                       |

History keeps only the most recent executions. Use separate logging or auditing if you need longer retention or stronger delivery guarantees.

## API

All endpoints use `/api/pb-cron-manager` and require superuser authentication. The dashboard reuses the current session. Requests that change data accept JSON. The backend validates them even when they come from outside the dashboard.

| Method and path          | Purpose                                       | Input                                                      |
| ------------------------ | --------------------------------------------- | ---------------------------------------------------------- |
| `GET /jobs`              | Lists job metadata                            | No body                                                    |
| `GET /jobs/{id}`         | Reads a job, including its code               | Job identifier in the path                                 |
| `POST /jobs`             | Creates a managed job                         | `name`, `expression`, `code`, and boolean `enabled`        |
| `PUT /jobs/{id}`         | Updates a managed job                         | All four configuration fields and the last read `revision` |
| `DELETE /jobs/{id}`      | Removes a managed job                         | `confirm: true` and `revision`                             |
| `POST /jobs/{id}/toggle` | Pauses or resumes a job                       | `enabled` and `revision`                                   |
| `POST /jobs/{id}/run`    | Runs saved code once and waits for completion | `confirm: true`, `revision`, and a unique `requestId`      |
| `GET /history`           | Reads retained execution history              | Optional `jobId` query parameter                           |

Use the revision from the most recent read. After a conflict, review the job instead of substituting a newer revision automatically. A manual `requestId` must contain exactly 32 letters or digits. A completed manual request returns HTTP 200 with a `run` object. Read its status to find out whether the code succeeded. HTTP 200 alone does not tell you that.

## Compatibility and validation

Use the official executable for PocketBase v0.40.0 or later. PocketBase marks its dashboard extension API as experimental. Custom builds and builds without the dashboard are not supported. Check each new PocketBase version before upgrading.

The plugin does not modify the PocketBase executable, core code, authentication rules, collections, backup behavior, or other cron registrations. Saved job code can change application data and behavior with the permissions of the PocketBase process.

The plugin disables caching for its dashboard assets and the shared `/_/extensions.js` entry point so reloads can fetch updates. That entry point includes other extensions, but their own asset cache settings stay unchanged.

Runtime behavior and Linux installer execution remain unverified. After installation, check job creation, paused and enabled saves, schedule changes, manual runs, execution history, conflicts between superusers, and restart recovery. Check that jobs created elsewhere keep their original controls.

Integration references:

- [Native Crons settings page](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/settings/crons/pageCronsSettings.js?rev=refs%2Ftags%2Fv0.40.0).
- [Native registered cron list](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/settings/crons/cronsList.js?rev=refs%2Ftags%2Fv0.40.0).
- [Dashboard extension serving](https://ganigeorgiev.com/pocketbase/pocketbase/files/apis/extensions.go?rev=refs%2Ftags%2Fv0.40.0).
- [JavaScript runtime](https://ganigeorgiev.com/pocketbase/pocketbase/files/plugins/jsvm/jsvm.go?rev=refs%2Ftags%2Fv0.40.0).

PocketBase is distributed under the [MIT license, with attribution to Gani Georgiev](https://ganigeorgiev.com/pocketbase/pocketbase/files/LICENSE.md?rev=refs%2Ftags%2Fv0.40.0). That license applies to PocketBase. This package does not include its executable or full source code.
