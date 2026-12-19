function read(path) {
  try {
    return toString($os.readFile(path)).trim();
  } catch (_) {
    return "";
  }
}

function output(program, ...args) {
  try {
    return toString($os.cmd(program, ...args).output()).trim();
  } catch (_) {
    return "";
  }
}

function number(value) {
  return value && /^\d+$/.test(value) ? Number(value) : null;
}

function counters(path) {
  const result = {};
  for (const line of read(path).split("\n")) {
    const match = /^(\w+):\s+(\d+)( kB)?$/.exec(line);
    if (match) result[match[1]] = Number(match[2]) * (match[3] ? 1024 : 1);
  }
  return result;
}

function cpuTimes() {
  const rows = [];
  for (const line of read("/proc/stat").split("\n")) {
    if (!/^cpu\d*\s/.test(line)) break;
    const [name, ...values] = line.split(/\s+/);
    const [user, nice, system, idle, wait, irq, softirq, steal] = values.map(Number);
    // Guest time is already part of user and nice time.
    const busy = user + nice + system + irq + softirq;
    const total = busy + idle + wait + steal;
    if (Number.isFinite(total)) rows.push({ name, busy, total, wait, steal });
  }
  return rows;
}

function processInfo(uptime, hz) {
  const stat = read("/proc/self/stat");
  // The process name may itself contain spaces and parentheses.
  const fields = stat.slice(stat.lastIndexOf(")") + 2).split(/\s+/);
  const status = counters("/proc/self/status");
  const io = counters("/proc/self/io");
  const limit = /^Max open files\s+(\d+|unlimited)/m.exec(read("/proc/self/limits"));
  let open = null;
  try {
    // Reading this directory briefly adds its own file descriptor.
    open = $os.readDir("/proc/self/fd").length - 1;
  } catch (_) {
    // The service may not have access to its descriptor list.
  }
  return {
    uptime: uptime != null && hz && fields[19] ? Math.max(0, uptime - fields[19] / hz) : null,
    ticks: fields[12] ? +fields[11] + +fields[12] : null,
    rss: status.VmRSS,
    peak: status.VmHWM,
    virtual: status.VmSize,
    swap: status.VmSwap,
    threads: status.Threads,
    open,
    limit: limit?.[1] === "unlimited" ? "max" : number(limit?.[1]),
    read: io.read_bytes,
    write: io.write_bytes,
  };
}

function network() {
  const devices = [];
  for (const line of read("/proc/net/dev").split("\n")) {
    const i = line.lastIndexOf(":");
    if (i < 0) continue;
    const name = line.slice(0, i).trim();
    const values = line
      .slice(i + 1)
      .trim()
      .split(/\s+/);
    if (name && values.length >= 16) devices.push({ name, rx: number(values[0]), tx: number(values[8]) });
  }
  return devices;
}

function disks() {
  const devices = [];
  for (const line of read("/proc/diskstats").split("\n")) {
    const values = line.trim().split(/\s+/);
    const name = values[2];
    if (values.length < 14 || !/^[\w.-]+$/.test(name) || /^(loop|ram|zram|sr)\d+$/.test(name)) continue;
    try {
      // Whole disks with a backing device. Skip partitions and stacked devices.
      $os.stat("/sys/block/" + name + "/device");
    } catch (_) {
      continue;
    }
    devices.push({ name, read: +values[5] * 512, write: +values[9] * 512 });
  }
  return devices;
}

function volume(app, now) {
  const store = app.store();
  const key = "pb_server_insights.volume";
  const cached = store.get(key);
  if (cached && now >= cached.at && now - cached.at < 10000) return cached.value;
  const match = /(\d+)\s+(\d+)\s+(-?\d+)$/.exec(output("/usr/bin/df", "-B1", "--output=size,used,avail", "--", app.dataDir()));
  const value = match ? { size: +match[1], used: +match[2], available: +match[3] } : null;
  store.set(key, { at: now, value });
  return value;
}

function groupLimit(root, path, version, cpu) {
  if (!path || path[0] !== "/" || path.split("/").includes("..")) return null;
  let limit = null;
  let current = null;
  const parts = path.split("/").filter(Boolean);
  // A parent can impose a tighter quota than the process's own group.
  do {
    const dir = root + "/" + parts.join("/") + "/";
    let value;
    if (cpu) {
      const [quota, period] = version === 2 ? read(dir + "cpu.max").split(/\s+/) : [read(dir + "cpu.cfs_quota_us"), read(dir + "cpu.cfs_period_us")];
      if (quota === "max" || quota === "-1") value = "max";
      else if (+quota > 0 && +period > 0) value = +quota / +period;
    } else {
      const max = read(dir + (version === 2 ? "memory.max" : "memory.limit_in_bytes"));
      value = max === "max" || (version === 1 && +max >= 2 ** 60) ? "max" : number(max);
    }
    if (value != null && (limit == null || (value !== "max" && (limit === "max" || value < limit)))) {
      limit = value;
      if (!cpu) current = number(read(dir + (version === 2 ? "memory.current" : "memory.usage_in_bytes")));
    }
  } while (parts.pop());
  return limit == null ? null : { limit, current };
}

function cgroups() {
  const groups = read("/proc/self/cgroup").split("\n");
  const result = { cpu: null, memory: null };
  for (const line of groups) {
    const match = /^\d+:([^:]*):(\/.*)$/.exec(line);
    if (!match) continue;
    const controllers = match[1].split(",");
    for (const kind of ["cpu", "memory"]) {
      if (match[1] && !controllers.includes(kind)) continue;
      const root = "/sys/fs/cgroup" + (match[1] ? "/" + kind : "");
      const value = groupLimit(root, match[2], match[1] ? 1 : 2, kind === "cpu");
      if (value) result[kind] = value;
    }
  }
  return result;
}

function apiActivity(e, sampled) {
  const logs = e.app.settings().logs;
  if (!logs.maxDays || logs.minLevel > 0) return null;

  const query = e.request.url.query();
  const after = number(query.get("after"));
  const since = number(query.get("since"));
  const db = e.app.auxConcurrentDB();
  const context = e.request.context();
  const head = new DynamicModel({ cursor: 0 });
  db.newQuery("SELECT coalesce(max(rowid), 0) AS cursor FROM _logs").withContext(context).one(head);
  const cursor = head.cursor;
  // Establish a fresh baseline after opening the page or clearing the log.
  if (!Number.isSafeInteger(after) || !since || since > sampled || after > cursor || cursor - after > 50000) {
    return { cursor, since: sampled };
  }

  const totals = new DynamicModel({ requests: 0, errors: 0, ms: nullFloat() });
  db.newQuery(
    `SELECT count(*) AS requests, count(*) FILTER (WHERE data->>'status' >= 400) AS errors,
      total(data->>'execTime') AS ms
    FROM _logs WHERE rowid > {:after} AND rowid <= {:cursor} AND created >= {:since}
      AND data->>'type' = 'request' AND data->>'url' GLOB '/api/*'
      AND data->>'url' NOT GLOB '/api/pb-server-insights*'
      AND NOT (data->>'method' = 'GET' AND data->>'url' GLOB '/api/realtime*')`,
  )
    .bind({ after, cursor, since: new Date(since).toISOString().replace("T", " ") })
    .withContext(context)
    .one(totals);
  return { cursor, since, requests: totals.requests, errors: totals.errors, ms: totals.ms };
}

module.exports.sample = function (e) {
  e.response.header().set("Cache-Control", "no-store");
  if (read("/proc/sys/kernel/ostype") !== "Linux") {
    return e.json(200, { supported: false });
  }

  const app = e.app;
  const store = app.store();
  let system = store.get("pb_server_insights.system");
  if (!system) {
    system = {
      kernel: read("/proc/sys/kernel/osrelease"),
      arch: output("/usr/bin/uname", "-m"),
      hz: number(output("/usr/bin/getconf", "CLK_TCK")),
    };
    store.set("pb_server_insights.system", system);
  }
  const disk = volume(app, Date.now());
  const mem = counters("/proc/meminfo");
  const uptime = parseFloat(read("/proc/uptime"));
  const load = read("/proc/loadavg").split(/\s+/);
  const sampled = Date.now();
  return e.json(200, {
    supported: true,
    sampled,
    started: store.get("pb_server_insights.started"),
    process: processInfo(Number.isFinite(uptime) ? uptime : null, system.hz),
    clients: app.subscriptionsBroker().totalClients(),
    http: apiActivity(e, sampled),
    host: {
      kernel: system.kernel,
      arch: system.arch,
      uptime: Number.isFinite(uptime) ? uptime : null,
      load: load.length >= 3 ? load.slice(0, 3).map(Number) : null,
      cpus: cpuTimes(),
      total: mem.MemTotal,
      available: mem.MemAvailable,
      cache: mem.Cached,
      swap: mem.SwapTotal,
      swapFree: mem.SwapFree,
      disk,
      devices: disks(),
      interfaces: network(),
    },
    cgroup: cgroups(),
  });
};
