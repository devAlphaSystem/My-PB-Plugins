# PocketBase Plugins

I created these six plugins for my own PocketBase instances. They add tools to the admin dashboard and use its existing components and styles.

Use PocketBase v0.40.0 or later with the official admin dashboard and JavaScript hooks enabled. Check plugin compatibility before upgrading to a newer release.

On Linux, stop PocketBase and run an installation command from your instance's directory or its `pb_hooks` directory. The installers require Bash, curl, GNU tar, gzip, and GNU coreutils.

The installers select the destination based on the current working directory:

- If the current directory is named `pb_hooks`, they install there.
- Otherwise, they use the `pb_hooks` directory directly inside the current directory.
- If that directory does not exist, they create it.

The installers do not search subdirectories. The destination must be a directory, not a file or symbolic link. Your account needs write and execute permissions on it. If the installer needs to create `pb_hooks`, your account also needs those permissions on the current directory.

## [Hooks Manager](Hooks%20Manager/README.md)

Adds a Hooks page to browse, create, edit, and delete hook files. Save drafts before applying changes to `pb_hooks`.

### One-command installation on Linux

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Hooks%20Manager/install.sh | bash'
```

or

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/install.sh | bash -s -- "$@"' -- --hooks-manager
```

## [Cron Manager](Cron%20Manager/README.md)

Adds controls to Settings > Crons to create JavaScript jobs, change schedules, pause or resume jobs, run them manually, and read their execution history.

### One-command installation on Linux

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Cron%20Manager/install.sh | bash'
```

or

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/install.sh | bash -s -- "$@"' -- --cron-manager
```

## [Update Notifier](Update%20Notifier/README.md)

Checks for official PocketBase releases and adds an "Update available: v..." link beside the current version in the dashboard footer. Checks use the existing superuser session and a server cache shared across users and tabs.

### One-command installation on Linux

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Update%20Notifier/install.sh | bash'
```

or

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/install.sh | bash -s -- "$@"' -- --update-notifier
```

## [Collections Live](Collections%20Live/README.md)

Updates the Collections record list and total count through PocketBase realtime events. It updates affected rows without rebuilding the table or clearing the selection of records that remain in the list.

### One-command installation on Linux

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Collections%20Live/install.sh | bash'
```

or

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/install.sh | bash -s -- "$@"' -- --collections-live
```

## [Database Insights](Database%20Insights/README.md)

Adds a Database page that compares current use with SQLite and collection limits. Expand the write monitor to count Realtime events per second or run a detailed scan for storage distribution, record counts, field usage and records near or over a limit.

### One-command installation on Linux

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Database%20Insights/install.sh | bash'
```

or

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/install.sh | bash -s -- "$@"' -- --database-insights
```

## [Server Insights](Server%20Insights/README.md)

Adds a Server page for Linux instances. Compare PocketBase with the host, monitor realtime clients and check available memory, disk space and cgroup limits. The page samples while visible and uses existing PocketBase logs for API traffic and latency.

### One-command installation on Linux

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Server%20Insights/install.sh | bash'
```

or

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/install.sh | bash -s -- "$@"' -- --server-insights
```

After installation, start PocketBase and reload the admin dashboard with Ctrl+Shift+R. Download commands use the files published on the repository's `main` branch.

## Install multiple plugins on Linux

The root `install.sh` installs or updates the plugins you select. This command selects all six.

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/install.sh | bash -s -- "$@"' -- --hooks-manager --cron-manager --update-notifier --collections-live --database-insights --server-insights
```

| Argument              | Plugin            |
| --------------------- | ----------------- |
| `--hooks-manager`     | Hooks Manager     |
| `--cron-manager`      | Cron Manager      |
| `--update-notifier`   | Update Notifier   |
| `--collections-live`  | Collections Live  |
| `--database-insights` | Database Insights |
| `--server-insights`   | Server Insights   |

Keep the `--` after the closing quote so Bash passes the following plugin flags to the installer. Use `--help` instead of plugin flags to display usage without installing anything.

The script checks all arguments before installing. It requires at least one plugin and ignores repeated flags. It runs each plugin's installer in the order you specify. Keep PocketBase stopped until the command finishes.

If a download or installation fails, the command stops and skips the remaining plugins. It does not undo completed installations. The failing installer may also have replaced some files. Keep PocketBase stopped, fix the error, and run the command again.
