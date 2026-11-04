# PB Update Notifier

Adds an "Update available: v..." link beside the current PocketBase version in the admin dashboard footer. The link opens that version's official release on `ganigeorgiev.com` in a new tab. The current version and Docs link stay in place.

The plugin works without the other plugins in this repository. It adds the notice to `app.store.creditLinks`, so every page that uses the dashboard's credits component shows it, including the Hooks page. It uses the dashboard's styles and themes.

## Installing on an existing instance

On Linux, stop PocketBase and run this from the instance's directory or its `pb_hooks` directory:

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Update%20Notifier/install.sh | bash'
```

The installer installs or replaces only this plugin's three files from the repository's `main` branch. If the current directory is named `pb_hooks`, it installs there. Otherwise, it uses or creates `pb_hooks` directly inside the current directory. It requires Bash, curl, GNU tar, gzip, and GNU coreutils.

For manual installation:

1. Use the official executable for PocketBase v0.40.0 or later with the admin dashboard and JavaScript hooks enabled.
2. Stop the instance. Copying files while the hooks watcher is active may restart PocketBase before installation finishes.
3. Merge this package's `pb_hooks` directory into the instance's existing hooks directory, preserving all other files.
4. Start the instance, sign in as a superuser, and reload the dashboard with Ctrl+Shift+R. Open any page with the dashboard footer, such as Collections.

Installed directory structure:

```text
pocketbase or pocketbase.exe
pb_data/
pb_hooks/
    your_existing_files.pb.js
    pb_update_notifier.pb.js
    pb_update_notifier/
        api.js
        ui/
            main.js
```

For a custom `--hooksDir`, copy the contents of this package's `pb_hooks` directory into that directory. The plugin reads its location from `__hooks`. It needs no extra flags, packages, compilation, collections, migrations, or writable storage. The PocketBase process needs read access to the installed files and outbound HTTPS access to `ganigeorgiev.com`.

## Update checks

- The first check runs when a signed-in superuser opens the dashboard in a visible, online tab. Checks resume when you return to the tab or reconnect.
- The backend queries the BugStage release API on `ganigeorgiev.com`. It selects one release from the `default` channel for `pocketbase/pocketbase`, sorted by `-semver`. This selects the highest version rather than the most recently published release, which could be a backport. The plugin rejects drafts, prereleases, and invalid version tags.
- The server caches a successful response in memory for one hour and shares it across tabs and superusers. Only one outbound check runs at a time. A visible dashboard checks again when the cache expires, so a new release may not appear immediately.
- The plugin reads the current version from the footer's `PocketBase v...` label. It compares major, minor, and patch numbers. Equal or older releases show no notice. Build metadata does not affect ordering. A stable release is newer than a prerelease with the same version numbers.
- Clicking the notice opens the release notes. The plugin does not install an update, download a binary, execute shell commands, or restart PocketBase.
- Signing out removes the notice and stops scheduled checks. The plugin ignores responses from an earlier user session.

Release requests time out after 10 seconds. Network failures and invalid responses return HTTP 503 and delay the next outbound check for 15 minutes. HTTP 403 and 429 responses delay it for one hour. A concurrent check returns HTTP 423, and the dashboard retries after 15 seconds. Failed checks clear the notice and retry without repeated error toasts. **A missing notice may mean the check failed, not that PocketBase is up to date.**

Restarting PocketBase clears the cache. The plugin does not save it to the database or disk. Requests to the release host use fixed public headers. They do not send the dashboard session or require a token. After upgrading PocketBase, reload the dashboard so the footer shows the installed version.

## API

`GET /api/pb-update-notifier/latest` requires superuser authentication and accepts no input. The dashboard reuses the current session. A successful response contains:

| Field               | Meaning                                                    |
| ------------------- | ---------------------------------------------------------- |
| `latestVersion`     | Validated stable release tag from the official repository. |
| `checkedAt`         | Time of the successful check, in Unix milliseconds.        |
| `retryAfterSeconds` | Seconds until the server cache expires.                    |

HTTP 423 means a check is already running. HTTP 503 means the last check failed. Both include a `Retry-After` header. Successful polling requests do not add entries to the activity log.

## Compatibility and validation

Use the official dashboard bundled with PocketBase v0.40.0 or later. Custom dashboards that change or remove the version credit are not supported. PocketBase marks its dashboard extension API as experimental. Check compatibility before upgrading.

Runtime behavior and Linux installer execution remain unverified. After installation, check:

- A newer, equal, and older release. Check numeric ordering when a version component changes from one digit to two.
- Navigation between Collections, Settings, and Hooks. Check that the notice stays beside the version.
- Sign-out, sign-in, concurrent tabs, and network failures. A failed check should remove the notice.
- Light and dark themes and narrow screens.

Integration references:

- [Native credits component](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/base/credits.js?rev=refs%2Ftags%2Fv0.40.0).
- [Shared dashboard store and credit links](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/store.js?rev=refs%2Ftags%2Fv0.40.0).
- [Native dashboard extension serving](https://ganigeorgiev.com/pocketbase/pocketbase/files/apis/extensions.go?rev=refs%2Ftags%2Fv0.40.0).
- [PocketBase HTTP request helper](https://pocketbase.io/docs/js-sending-http-requests/).
- [Native BugStage release query](https://ganigeorgiev.com/pocketbase/pocketbase/files/plugins/update/update.go?rev=refs%2Ftags%2Fv0.40.0).
