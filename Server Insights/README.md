# PB Server Insights

Open **Server** in the PocketBase dashboard to compare the PocketBase process with its Linux host. The page shows live charts, API activity and storage capacity. Only superusers can open the page or call `GET /api/pb-server-insights`.

## Installing on an existing instance

Use the official PocketBase executable on Linux with JavaScript hooks and the dashboard enabled. The plugin runs under the PocketBase service account. It needs no root access, monitoring agent, migrations or extra collections.

For a manual installation from this checkout, stop PocketBase and copy the following three files into the instance's hooks directory. Preserve the directory structure and any existing hooks. If you use `--hooksDir`, copy them there.

```text
pb_hooks/
    pb_server_insights.pb.js
    pb_server_insights/
        api.js
        ui/
            main.js
```

To install the version published on the repository's `main` branch, stop PocketBase and run this command from the instance directory or its `pb_hooks` directory.

```bash
bash -o pipefail -c 'curl -fsSL https://raw.githubusercontent.com/devAlphaSystem/My-PB-Plugins/main/Server%20Insights/install.sh | bash'
```

The installer replaces only the three files above. It requires Bash, curl, GNU tar, gzip and GNU coreutils. Start PocketBase, sign in as a superuser, reload the dashboard with Ctrl+Shift+R and open `/_/#/server`. PocketBase treats its dashboard extension API as experimental. Check compatibility before upgrading.

## Using the monitor

The page samples every two seconds by default. Choose an interval of 1, 2, 5 or 10 seconds. Rates need two samples. Switch charts without losing the last 60 readings. Move the pointer over the chart to inspect a reading. Times use your browser's timezone.

**Pause monitoring** freezes the last reading. Hiding the tab also pauses sampling. Resuming, refreshing or changing the interval starts a fresh series. Leaving the page discards the history. If a request fails, the page keeps the last successful reading and stops sampling. Press Refresh to retry.

## Reading the metrics

- **CPU** shows the percentage of all logical CPU time used by PocketBase and by Linux. A process occupying one full core on a four-core host uses about 25%. Linux busy time excludes idle, I/O wait and steal. Expand **CPU and load** for individual CPUs and load averages.
- **Memory** compares resident process memory (RSS) with Linux total minus available memory. Peak RSS, virtual memory, process swap, threads, kernel, architecture and CPU quota appear under **Process and system**. One KB is 1,024 bytes.
- **Capacity** shows the filesystem containing the PocketBase data directory. The disk percentage uses the space available to ordinary users, excluding reserved blocks. The server caches this reading for ten seconds. File descriptors use the process's soft limit.
- **Cgroups** can constrain PocketBase even when Linux reports spare capacity. The plugin checks the current group and its visible ancestors under `/sys/fs/cgroup` for [cgroup v2](https://docs.kernel.org/admin-guide/cgroup-v2.html) and conventional v1 CPU and memory mounts. It shows the lowest visible quota for each resource. Memory usage belongs to the group supplying that limit, including other processes in the group. CPU quota is expressed in equivalent CPUs and does not account for CPU affinity.
- **Disk I/O** uses the [Linux process I/O counters](https://docs.kernel.org/filesystems/proc.html) for PocketBase and [whole-device counters](https://docs.kernel.org/admin-guide/iostats.html) for Linux. The disk total excludes partitions and virtual layers without a backing device entry in sysfs. Caching and delayed writes can cause the two readings to differ.
- **Network** covers the interfaces visible to the process. It includes traffic from other processes. The chart excludes loopback. The table includes it. Virtual interfaces and bridges can report the same traffic more than once.
- **API activity** uses new PocketBase request logs for `/api/`. The first sample sets a baseline. Later samples count logged requests and HTTP 4xx and 5xx responses and show the mean execution time in milliseconds. PocketBase writes logs in batches, so rates may briefly show zero and then spike. Monitor polls, realtime streams and requests excluded by the native logger do not count. Realtime client counts come directly from PocketBase.

## Access and overhead

The plugin reads Linux `/proc` and `/sys` files, using `/usr/bin/getconf CLK_TCK` for process uptime, `/usr/bin/uname -m` for architecture and GNU `/usr/bin/df` for capacity. A restricted service or minimal container may hide individual sources. Those readings show **Unavailable**. The dashboard uses its bundled uPlot library.

Server Insights registers no request middleware. Each sample reads the latest log position from the auxiliary database. The browser passes the previous position and the start time back as `after` and `since` so the server can aggregate just the new entries. A gap larger than 50,000 log positions starts a fresh baseline to bound the cost of a read. The response contains no raw log entries.

Request rates and latency require log retention with a minimum log level of Info or lower. Other metrics remain available when logging is off. The plugin leaves PocketBase logging settings unchanged. Pausing, hiding the tab or leaving Server stops the plugin's requests. It runs no background jobs, writes no data and sends no metrics to third parties.

To uninstall, stop PocketBase, remove the three plugin files listed above and restart PocketBase.
