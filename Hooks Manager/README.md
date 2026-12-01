# PB Hooks Manager

Adds a Hooks page to the admin dashboard in PocketBase v0.40.0 or later. Use it to browse, create, edit, delete, hide, and disable files in the instance's hooks directory. The page uses the dashboard's layout, form controls, and CSS classes. In Settings > Plugins, use Hidden hooks to show files again and Disabled hooks to re-enable them.

Install the plugin by copying three files and restarting PocketBase. It needs no extra flags, recompilation, executable replacement, packages, collection changes, or migrations. The plugin does not modify the database.

Save draft stores changes outside `pb_hooks` without triggering the hooks watcher. Apply changes asks for confirmation, then applies all saved creations, edits, and deletions. Enabling or disabling a file moves it immediately and is not part of that batch.

## Installing on an existing instance

On Linux, stop PocketBase and run this from the instance's directory or its `pb_hooks` directory:

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Hooks%20Manager/install.sh | bash'
```

The installer installs or replaces only this plugin's three files from the repository's `main` branch. If the current directory is named `pb_hooks`, it installs there. Otherwise, it uses or creates `pb_hooks` directly inside the current directory. It requires Bash, curl, GNU tar, gzip, and GNU coreutils. See the [repository README](../README.md) for destination checks and failure handling.

For manual installation:

1. Use the official executable for PocketBase v0.40.0 or later with the admin dashboard and JavaScript hooks enabled.
2. Stop the instance. Copying files while the hooks watcher is active may restart PocketBase before installation finishes.
3. Merge the package's `pb_hooks` directory into the instance's hooks directory, preserving all other files. In a default installation, that directory is beside the executable and `pb_data`.
4. Start the instance, sign in as a superuser, and reload the dashboard with Ctrl+Shift+R. Open Hooks in the top menu at `/_/#/hooks`.

Installed directory structure:

```text
pocketbase or pocketbase.exe
pb_data/
pb_hooks.drafts/             created automatically; persistent private data
pb_hooks.disabled/           created automatically; disabled hook files
pb_hooks/
    your_existing_files.pb.js
    pb_hooks_manager.pb.js
    pb_hooks_manager/
        api.js
        ui/
            main.js
```

If you use `--hooksDir`, copy the contents of the package's `pb_hooks` directory into that directory. Do not create another `pb_hooks` directory inside it. The plugin reads its location from `__hooks`. Without `--hooksDir`, PocketBase uses `pb_data/../pb_hooks`. A custom data directory can change that location.

The plugin appends `.drafts` to the hooks directory path for draft storage. With the default path, drafts use `pb_hooks.drafts/state.json` and apply progress uses `pb_hooks.drafts/apply.json`. Disabled files use a second directory with `.disabled` appended and keep their relative paths. The PocketBase process needs permission to create and write to both directories.

These directories are outside `pb_data`. Include them in external backups to retain drafts and disabled files. All superusers share this data. Revision checks detect conflicting edits.

The plugin also saves hidden paths in `state.json`. They apply to all superusers and survive browser closure and instance restarts. Updating the plugin keeps existing drafts. If no hidden list exists, it starts empty. Hiding or showing a file changes only this saved preference, not the active hooks or their watcher.

In Docker, keep the hooks, drafts, and disabled directories on persistent storage. Allow PocketBase to create the sibling directories or create them beforehand. Keep the hooks and disabled directories on the same filesystem so the plugin can move files between them. If PocketBase runs as a service, stop and start it through your service manager. The plugin does not run process manager commands.

The PocketBase process needs read and write permissions for the hooks directory. The filesystem must support hard links, which the plugin uses to create files without overwriting an existing name.

## Viewing and managing files

Hooks appears before Settings in the top menu. Its sidebar shares a width setting with Collections and Settings. Resizing one changes the width used on the others. The content field uses a monospace textarea that fills the remaining page height and scrolls for long files. Refresh and Copy are in the header. The file or draft time and size appear below the editor.

- Opening Hooks selects the first visible file, unless the tab has unsaved edits to restore. If no files or drafts exist, it opens New file. If all files are hidden or disabled, it links to their settings lists and still lets you apply pending changes.
- Refresh files reloads the selected file and list. It asks before discarding unsaved edits or a conflict. For a new file, it refreshes only the list. Copy copies the current editor content, including unsaved edits.
- Hide removes the selected file from the sidebar, search, automatic selection, and visible total. It asks before discarding unsaved edits. Saved drafts stay pending and remain part of Apply changes. To show the file again, open Settings > Plugins > Hidden hooks and click Show.
- Disable moves the file out of the active hooks directory after confirmation. Apply or discard its saved draft first. Confirming also discards unsaved edits. To restore the original path, open Settings > Plugins > Disabled hooks and click Enable. The runtime loads the change after PocketBase restarts.
- New file lets you choose a Directory, enter a file name, and Save draft. Folders include existing directories and those needed by saved drafts. Applying creates the file and any missing parent directories. For `lib/orders.js`, choose `lib` and enter `orders.js`.
- To edit a file, open it, change its contents, and click Save draft or press Ctrl+S. This saves to the server without changing the active hook file.
- Import folder opens a drawer where you can Choose folder. Select the package's `pb_hooks` folder or another folder of hooks. The import keeps subfolders without adding another `pb_hooks` level. Review the Added, Changed, and Unchanged entries, then click Save drafts and Apply changes. The preview identifies files that will replace saved drafts. Files absent from the upload stay unchanged.
- Drop one file with a supported extension on the Hooks page while the editor is open. In New file, this fills the name and replaces the content while keeping the selected directory. For an existing file, it replaces the content but keeps the name and path. The editor shows a drop indicator that clears after the drop or when the drag ends. Invalid files leave the editor unchanged. Use Save draft and Apply changes to write imported content to `pb_hooks`.
- Stage deletion marks an existing file for removal when you apply changes. For a new file that exists only as a draft, it discards the draft.
- Discard saved draft removes the pending change and keeps the file in `pb_hooks`. It also cancels a pending deletion.
- Apply changes asks you to confirm the saved `create`, `update`, and `delete` operations. Save or discard unsaved edits first.

The list, selected file, and both settings lists check for changes every three seconds while visible. These checks use polling, not WebSockets, and never discard unsaved edits. If another administrator hides the file you are editing, your content stays in the editor with a Hidden label.

Hidden paths stay hidden until you click Show, even after someone deletes the file on the server. Missing files appear in Hidden hooks so you can clear the preference. The plugin allows up to 10,000 hidden paths within the saved state size limit. Show does not enable a disabled file. Enable keeps its previous visibility preference. Enable a disabled file before creating, editing, deleting, or applying drafts at its path.

Importing a folder preserves unsaved editor content. Save or discard it before applying. A blank new-file form clears after import so it does not block applying.

The editor supports UTF-8 text without null characters, up to 1 MiB per file. Supported extensions are `.js`, `.ts`, `.mjs`, `.cjs`, `.json`, `.txt`, `.md`, `.html`, and `.css`. You can save up to 100 drafts with at most 8 MiB of combined content. A listed file can still fail to open if its size or encoding is invalid. Paths can contain at most 1,024 characters and 20 segments. Listing fails if the active and disabled directories contain more than 10,000 entries combined.

The editor's supported extensions do not determine which files PocketBase executes. At startup, the default runtime loads hooks directly inside `pb_hooks` whose names end in `.pb.js` or `.pb.ts`. Hooks must import files in subdirectories to execute them. The `.pb.ts` extension does not enable TypeScript compilation.

The plugin blocks dot-prefixed names, `node_modules`, server-side symbolic links, and its own files. The hooks, drafts, and disabled directories cannot be symbolic links. The hooks directory cannot be a filesystem root. Drafts and disabled files stay outside the watched directory. The plugin has no rename action or separate directory manager. Importing, enabling, and disabling files keeps relative paths and creates missing destination folders when needed.

Folder selection requires a browser with `webkitdirectory` support. It sends file contents and relative paths, not a server folder path. Imports use the same extension, encoding, and size limits as the editor. Empty folders are not copied. An invalid, unsupported, protected, disabled, or conflicting destination rejects the whole import before saving any drafts. The plugin does not skip files silently. If the files or saved drafts change after preview, review the folder again.

If another administrator changes or disables an open file, the editor keeps your content and reports a conflict. Saving, staging a deletion, and discarding a draft require the revision from the last read. Opening or refreshing a file shows its saved draft if one exists. Otherwise, Refresh files reads the active file from `pb_hooks`. To remove a draft, use Discard saved draft, not refresh. If someone removed the selected file or draft, confirming refresh clears the editor and opens the first visible file if available.

The first draft save records the active file's revision. Apply changes checks it again and rejects the batch if the active file has changed, before modifying any file. Copy your draft, discard it, open the current version, and merge your edits. A draft stays available to view or discard even if the active file is missing or unreadable.

Unsaved edits stay in the tab's memory while you navigate between pages. Switching users or closing the tab discards them. Server-saved drafts survive browser closure and instance restarts.

## Applying a batch and restarting

**Applying a batch is not an atomic transaction across files.** The plugin checks all targets before starting and records each operation's intent and completion in a progress journal. It does not rewrite full draft contents after every file.

On Linux, the watcher may restart PocketBase while the plugin is applying changes. Disk errors, forced termination, or a restart can leave a batch partly applied. After a disconnection, the dashboard reads the saved journal, shows confirmed operations, and keeps the remaining drafts. Click Apply changes and confirm again to resume.

If an operation wrote a file but did not record completion, resuming compares the file with the intended content to avoid repeating the change. The plugin does not apply drafts at startup or undo file changes automatically.

Use your service or process manager for manual restarts. The plugin has no restart action.

On Windows, applying changes writes the files, but you must restart PocketBase yourself. The plugin does not change the watcher's behavior, block restarts, intercept shutdown, or change backup restoration.

Applying drafts, enabling files, or disabling files does not reload registered hooks. If PocketBase does not restart automatically, restart it to load the changes. Modules loaded with `require()` may also remain cached. If an enable or disable request loses its connection, refresh the lists before retrying. The file may already have moved. The manager does not execute saved code to check it.

A syntax error or an initialization change can prevent PocketBase from starting. If that happens, fix the file directly on the server, then start the instance.

## Access and file protection

All file operations require the existing superuser session. The frontend uses the dashboard's PocketBase client. The plugin has no separate account or password.

JavaScript hooks run with the PocketBase process's permissions. A superuser who can edit hooks can change server-side code. Do not grant this access to ordinary auth collection users.

The plugin limits edits to the hooks directory and keeps drafts and disabled files in private sibling directories. It rejects paths outside those directories and symbolic links, and blocks changes to its own files. The public extension serves only `pb_hooks_manager/ui`. **Never expose `pb_hooks`, `pb_hooks.drafts`, or `pb_hooks.disabled` through `publicDir` or your proxy.** The authenticated API provides hook and draft contents.

Revisions use SHA-256. The plugin coordinates writes made through its API. For updates, it writes and syncs a temporary file, then renames it to the target path. For new files, it uses a hard link to avoid overwriting an existing name. If saving succeeds but temporary file cleanup fails, the error says the file was saved. Reload it before retrying.

These checks do not coordinate external editors or other processes. An external change between validation and writing can still cause a race condition. Filesystem transactions and atomic renames are not guaranteed on every platform, especially Windows.

## API

All routes use `/api/pb-hooks-manager` and require superuser authentication. The dashboard reuses the current session. Requests that change data accept JSON. The backend validates them even when they come from outside the dashboard.

| Method and path               | Purpose                                                                    | Input                                                                                                                                |
| ----------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /files`                  | Lists active files, drafts, hidden files, disabled files, and batch status | No body                                                                                                                              |
| `GET /file?path=orders.pb.js` | Reads the saved draft, or the actual file if no draft exists               | URL-encoded `path`; add `disabled=true` to read the disabled file                                                                    |
| `POST /file`                  | Saves a draft for a new file                                               | `path` and `content` in JSON                                                                                                         |
| `PUT /file`                   | Saves an edit as a draft                                                   | `path`, `content`, and `revision` in JSON                                                                                            |
| `DELETE /file`                | Stages a deletion or cancels a pending creation                            | `path` and `revision` in JSON                                                                                                        |
| `POST /discard`               | Discards only the saved draft                                              | `path` and `revision` in JSON                                                                                                        |
| `POST /visibility`            | Hides or shows one file in the manager                                     | `path` and boolean `hidden` in JSON                                                                                                  |
| `POST /activation`            | Moves a file between the active and disabled directories                   | `path`, `revision`, and boolean `disabled` in JSON                                                                                   |
| `POST /import`                | Reviews a folder's files or saves the reviewed batch as drafts             | `files: [{path, content}]`; saving also requires `confirm: true`, the reviewed batch `revision`, and each file's reviewed `revision` |
| `POST /apply`                 | Applies all saved drafts                                                   | `confirm: true`, the batch `revision`, and a unique `requestId`                                                                      |
| `GET /status`                 | Retrieves batch status, the latest progress, and the instance identifier   | No body                                                                                                                              |

Use the revision from the most recent read. An outdated revision or an existing name for a new file returns HTTP 409. Another file operation in progress returns HTTP 423. Try again later. After a conflict, review the current contents instead of substituting a newer revision automatically.

`POST /import` accepts paths relative to the destination hooks directory. The browser removes the selected folder's first path segment before sending them. Without `confirm`, the endpoint validates the request and returns `files` with `path`, `operation`, `revision`, and pending-draft metadata, plus the batch `revision`.

To save, resend the contents with `confirm: true`, that batch revision, and each file's reviewed revision. Use `null` for a new path. The backend rechecks destinations, drafts, conflicts, and combined limits, then saves the batch once. Unchanged files do not add drafts. The response includes updated batch status and `savedCount`. The plugin writes nothing under `pb_hooks` until Apply changes.

`GET /files` returns active files and drafts in `files`, including hidden entries with `hidden: true`. It returns disabled files separately in `disabledFiles` with `disabled: true`. The `hiddenFiles` list includes hidden active and disabled files. It also includes saved hidden paths whose files no longer exist, marked with `missing: true`.

`POST /visibility` changes the visibility preference immediately and returns updated batch status. It needs no file revision. Repeating the same request has no further effect. Hiding does not change API access or enable or disable a file.

`POST /activation` uses `disabled: true` to disable and `false` to enable. It requires the source file's current revision, no saved draft at that path, and no existing file or directory at the destination. Conflicts return HTTP 409. Read disabled content and its revision with `GET /file?path=orders.pb.js&disabled=true`. A successful move returns batch status, `path`, and `disabled`. It sets `restartRequired: true` until the instance restarts. Moves are not part of the apply journal.

`POST /apply` can report a progress status of `complete` or `partial`. HTTP 200 alone does not mean the whole batch was applied. A later status check marks an unfinished journal as `interrupted`. If every expected operation was confirmed, it reports completion even if final state cleanup was interrupted.

`apply.completed` lists confirmed operations. `pendingCount` counts remaining drafts. Reusing the last apply request's ID only retrieves its result. A confirmed resume request uses a different ID. The dashboard does not automatically retry requests that change data after a network failure.

## Compatibility and validation

Use the official executable for PocketBase v0.40.0 or later. PocketBase marks its dashboard extension API as experimental. Custom executables and builds without the dashboard are not supported. Check each new PocketBase version before upgrading.

Runtime behavior and Linux installer execution remain unverified. After installation, check:

- Create, edit, delete, import, and discard drafts. Check that active files change only after Apply changes.
- Hide, show, disable, and enable files. Check the settings lists and restart behavior.
- Edit the same file as two superusers and change it directly on the server. Check that conflicts preserve unsaved content.
- Interrupt a batch in a disposable instance. Check its reported progress before resuming and confirm that completed changes are not repeated.

References for the target version:

- [Registering extensions in the HTTP server startup event](https://ganigeorgiev.com/pocketbase/pocketbase/files/core/events.go?rev=refs%2Ftags%2Fv0.40.0).
- [Native dashboard extension serving](https://ganigeorgiev.com/pocketbase/pocketbase/files/apis/extensions.go?rev=refs%2Ftags%2Fv0.40.0).
- [Loading extensions before initializing the router](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/main.js?rev=refs%2Ftags%2Fv0.40.0).
- [Dashboard routes and authenticated access](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/router.js?rev=refs%2Ftags%2Fv0.40.0).
- [Native Backups page layout](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/settings/backups/pageBackupsSettings.js?rev=refs%2Ftags%2Fv0.40.0) and [list structure](https://ganigeorgiev.com/pocketbase/pocketbase/files/ui/src/settings/backups/backupsList.js?rev=refs%2Ftags%2Fv0.40.0).
- [Official executable initialization](https://ganigeorgiev.com/pocketbase/pocketbase/files/examples/base/main.go?rev=refs%2Ftags%2Fv0.40.0).
- [JavaScript hook loading and watching](https://ganigeorgiev.com/pocketbase/pocketbase/files/plugins/jsvm/jsvm.go?rev=refs%2Ftags%2Fv0.40.0).

PocketBase is distributed under the [MIT license, with attribution to Gani Georgiev](https://ganigeorgiev.com/pocketbase/pocketbase/files/LICENSE.md?rev=refs%2Ftags%2Fv0.40.0). That license applies to PocketBase. This package does not include its executable or full source code.
