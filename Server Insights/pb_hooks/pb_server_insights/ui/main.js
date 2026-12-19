const unavailable = "Unavailable";
const decimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function format(value, unit = "") {
  if (value === "max") return "Unlimited";
  if (!Number.isFinite(value)) return unavailable;
  return (value > 0 && value < 0.01 ? "<0.01" : decimal.format(value)) + unit;
}

function size(bytes, unit = "") {
  if (!Number.isFinite(bytes) || bytes < 0) return bytes === "max" ? "Unlimited" : unavailable;
  if (bytes >= 1024 ** 5 || (bytes > 0 && bytes < 1)) return format(bytes, " B" + unit);
  return app.utils.formattedFileSize(bytes) + unit;
}

function duration(seconds) {
  if (seconds == null) return unavailable;
  const days = Math.floor(seconds / 86400);
  return (days ? days + "d " : "") + [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, Math.floor(seconds % 60)].map((v) => String(v).padStart(2, "0")).join(":");
}

function percent(value, total) {
  return Number.isFinite(value) && Number.isFinite(total) && total > 0 ? (100 * value) / total : null;
}

function delta(value, before) {
  return Number.isFinite(value) && Number.isFinite(before) && value >= before ? value - before : null;
}

function devices(current, previous, fields, rate) {
  const prior = new Map(previous?.map((item) => [item.name, item]));
  return current.map((item) => {
    const result = { name: item.name };
    const last = prior.get(item.name);
    for (const key of fields) {
      result[key] = rate(delta(item[key], last?.[key]));
    }
    return result;
  });
}

function sum(items, key) {
  if (!items.length || items.some((item) => item[key] == null)) return null;
  return items.reduce((total, item) => total + item[key], 0);
}

function measure(sample, previous) {
  const { host, process, http, clients, cgroup, sampled } = sample;
  const seconds = previous ? (sampled - previous.sampled) / 1000 : 0;
  function rate(difference) {
    return seconds > 0 && difference != null ? difference / seconds : null;
  }
  const prior = new Map(previous?.host.cpus.map((cpu) => [cpu.name, cpu]));
  const cpus = host.cpus.map((cpu) => {
    const before = prior.get(cpu.name);
    const total = delta(cpu.total, before?.total);
    return {
      name: cpu.name,
      busy: percent(delta(cpu.busy, before?.busy), total),
      wait: percent(delta(cpu.wait, before?.wait), total),
      steal: percent(delta(cpu.steal, before?.steal), total),
    };
  });
  const totalTicks = delta(host.cpus[0]?.total, prior.get("cpu")?.total);
  const activity = previous?.http && http?.since === previous.http.since ? http : null;
  const interfaces = devices(host.interfaces, previous?.host.interfaces, ["rx", "tx"], rate);
  const network = interfaces.filter((device) => device.name !== "lo");
  const disks = devices(host.devices, previous?.host.devices, ["read", "write"], rate);
  const disk = host.disk;
  return {
    sampled,
    host,
    process,
    clients,
    cgroup,
    cpus,
    disks,
    interfaces,
    processCpu: percent(delta(process.ticks, previous?.process.ticks), totalTicks),
    hostCpu: cpus[0]?.busy ?? null,
    rss: process.rss ?? null,
    used: delta(host.total, host.available),
    diskPercent: disk ? percent(disk.used, disk.used + Math.max(0, disk.available)) : null,
    fdPercent: percent(process.open, process.limit),
    groupPercent: percent(cgroup.memory?.current, cgroup.memory?.limit),
    read: rate(delta(process.read, previous?.process.read)),
    write: rate(delta(process.write, previous?.process.write)),
    diskRead: sum(disks, "read"),
    diskWrite: sum(disks, "write"),
    rx: sum(network, "rx"),
    tx: sum(network, "tx"),
    requests: rate(activity?.requests),
    errors: rate(activity?.errors),
    latency: activity?.requests ? activity.ms / activity.requests : null,
  };
}

const charts = {
  cpu: {
    title: "CPU",
    unit: "%",
    series: [
      ["processCpu", "PocketBase"],
      ["hostCpu", "Linux"],
    ],
  },
  memory: {
    title: "Memory",
    bytes: true,
    series: [
      ["rss", "PocketBase RSS"],
      ["used", "Linux used"],
    ],
  },
  process: {
    title: "PocketBase disk I/O",
    bytes: true,
    unit: "/s",
    series: [
      ["read", "Read"],
      ["write", "Write"],
    ],
  },
  disk: {
    title: "Linux disk I/O",
    bytes: true,
    unit: "/s",
    series: [
      ["diskRead", "Read"],
      ["diskWrite", "Write"],
    ],
  },
  network: {
    title: "Network",
    bytes: true,
    unit: "/s",
    series: [
      ["rx", "Received"],
      ["tx", "Sent"],
    ],
  },
  realtime: { title: "Realtime connections", series: [["clients", "Connected clients"]] },
  api: {
    title: "API requests",
    unit: "/s",
    series: [
      ["requests", "Requests"],
      ["errors", "Errors"],
    ],
  },
  latency: { title: "API latency", unit: " ms", series: [["latency", "Mean latency"]] },
};

function chart(data, history) {
  let plot, observer, watcher;
  const hover = store({ point: null });
  function dimensions(el) {
    return { width: el.clientWidth, height: document.body.clientWidth > 600 && document.body.clientHeight >= 720 ? 150 : 100 };
  }
  function draw(el) {
    if (!history.length || !el.clientWidth || typeof uPlot === "undefined") return;
    const metric = charts[data.metric];
    const values = [history.map((item) => item.sampled / 1000), ...metric.series.map(([key]) => history.map((item) => item[key]))];
    if (plot) {
      plot.setData(values);
      return;
    }
    const css = window.getComputedStyle(el);
    const axis = { stroke: css.getPropertyValue("--surfaceTxtHintColor"), grid: { stroke: css.getPropertyValue("--surfaceAlt2Color") }, ticks: { show: false } };
    const colors = ["--infoColor", "--successColor"];
    plot = new uPlot(
      {
        ...dimensions(el),
        legend: { show: false },
        cursor: { drag: { setScale: false, x: false, y: false }, y: false },
        scales: {
          x: { range: (_, min, max) => [Math.min(min, max - Number(data.interval) * 10), max] },
          y: { range: (_, min, max) => [0, metric.unit === "%" ? 100 : Math.max(1, (max || 0) * 1.1)] },
        },
        series: [{}, ...metric.series.map(([, label], i) => ({ label, stroke: css.getPropertyValue(colors[i]), width: 2, dash: i ? [6, 4] : [], points: { show: () => history.length < 3, size: 4 } }))],
        axes: [
          { ...axis, size: 30, space: 75, values: (_, ticks) => ticks.map((ts) => app.utils.toLocalDatetime(ts * 1000).slice(11, 19)) },
          { ...axis, size: metric.bytes ? 94 : 60, values: (_, ticks) => ticks.map((value) => (metric.bytes ? size : format)(value, metric.unit)) },
        ],
        hooks: {
          setCursor: [
            (u) => {
              hover.point = history[u.cursor.idx] || null;
            },
          ],
        },
      },
      values,
      el,
    );
  }

  function reset(el) {
    plot?.destroy();
    plot = null;
    hover.point = null;
    if (el) draw(el);
  }

  return t.div(
    { className: "m-b-base" },
    t.div({ className: "flex flex-wrap gap-sm m-b-sm" }, () => {
      const point = hover.point || data.latest;
      const metric = charts[data.metric];
      return [...metric.series.map(([key, label], i) => t.span(null, t.i({ className: "ri-checkbox-blank-circle-fill " + (i ? "txt-success" : "txt-info"), ariaHidden: true }), " ", label, " ", t.strong(null, point ? (metric.bytes ? size : format)(point[key], metric.unit) : "..."))), t.small({ className: "txt-hint m-l-auto" }, point ? app.utils.toLocalDatetime(point.sampled).slice(0, 19) : "")];
    }),
    typeof uPlot === "undefined"
      ? t.p({ className: "txt-sm txt-hint" }, "This dashboard does not include uPlot. Use the tables below.")
      : t.div({
          ariaHidden: true,
          onmount: (el) => {
            watcher = watch(
              () => [data.metric, app.store.activeColorScheme, data.latest],
              ([metric, scheme], before) => {
                if (!before || metric !== before[0] || scheme !== before[1]) reset(el);
                else draw(el);
              },
            );
            observer = new ResizeObserver(() => {
              if (el.clientWidth && plot) plot.setSize(dimensions(el));
              else draw(el);
            });
            observer.observe(el);
          },
          onunmount: () => {
            watcher?.unwatch();
            observer?.disconnect();
            reset();
          },
        }),
  );
}

function table(label, headings, rows) {
  let observer;
  return t.div(
    {
      className: "rate-limit-table-wrapper",
      onmount: (el) => {
        observer = new ResizeObserver(() => {
          el.tabIndex = el.scrollWidth > el.clientWidth ? 0 : -1;
        });
        observer.observe(el);
      },
      onunmount: () => observer.disconnect(),
    },
    t.table(
      { className: "responsive-table", ariaLabel: label, style: "table-layout: fixed; overflow-wrap: anywhere; font-variant-numeric: tabular-nums;" },
      t.thead(
        null,
        t.tr(
          null,
          headings.map((heading) => t.th({ scope: "col", style: "width: 8.5em;" }, heading)),
        ),
      ),
      t.tbody(null, () => {
        const values = rows();
        if (!values.length) return t.tr(null, t.td({ colSpan: headings.length }, unavailable));
        return values.map((cells) =>
          t.tr(
            null,
            cells.map((cell, i) => t.td({ "html-data-name": headings[i] }, cell)),
          ),
        );
      }),
    ),
  );
}

function usage(value) {
  if (value == null) return unavailable;
  return t.div({ className: "inline-flex flex-wrap gap-5" }, t.meter({ min: 0, max: 100, value, ariaHidden: true }), t.strong(null, format(value, "%")));
}

function overview(data) {
  return t.div(
    { className: "m-b-base" },
    table("Resource use", ["Scope", "CPU", "Memory", "Disk read/s", "Disk write/s", "Uptime"], () => {
      const m = data.latest;
      return [
        [t.strong(null, "PocketBase"), format(m.processCpu, "%"), size(m.rss), size(m.read), size(m.write), duration(m.process.uptime)],
        [t.strong(null, "Linux"), format(m.hostCpu, "%"), size(m.used), size(m.diskRead), size(m.diskWrite), duration(m.host.uptime)],
      ];
    }),
    t.p({ className: "txt-sm txt-hint m-t-sm" }, "CPU is a share of all logical CPUs. Memory shows PocketBase resident memory (RSS) and Linux total minus available memory."),
    t.h2({ className: "txt-lg m-b-sm" }, "API activity"),
    table("PocketBase API", ["Requests/s", "Errors/s", "Mean latency", "Realtime clients"], () => {
      const m = data.latest;
      return [[format(m.requests), format(m.errors), m.requests === 0 ? "No requests" : format(m.latency, " ms"), format(m.clients)]];
    }),
    t.p({ className: "txt-sm txt-hint m-t-sm" }, "Rates and latency use new PocketBase request logs. Batched logs can delay readings. These metrics require log retention at Info level or lower."),
    t.h2({ className: "txt-lg m-b-sm" }, "Capacity"),
    table("Capacity", ["Resource", "Used", "Available", "Total or limit", "Usage"], () => {
      const { host, process, cgroup, used, diskPercent, fdPercent, groupPercent } = data.latest;
      const { disk, swap, swapFree } = host;
      const memory = cgroup.memory;
      return [
        ["Linux memory", size(used), size(host.available), size(host.total), usage(percent(used, host.total))],
        ["Swap", size(delta(swap, swapFree)), size(swapFree), size(swap), swap === 0 ? "Disabled" : usage(percent(delta(swap, swapFree), swap))],
        ["Data volume", size(disk?.used), size(disk?.available), size(disk?.size), usage(diskPercent)],
        ["PocketBase file descriptors", format(process.open), format(delta(process.limit, process.open)), format(process.limit), usage(fdPercent)],
        ["Cgroup memory", size(memory?.current), size(delta(memory?.limit, memory?.current)), size(memory?.limit), usage(groupPercent)],
      ];
    }),
    t.p({ className: "txt-sm txt-hint m-t-sm" }, "The data volume contains the PocketBase data directory. Usage excludes reserved space. Volume readings refresh every 10 seconds."),
  );
}

function details(icon, title, ...children) {
  const panel = store({ open: false });
  return t.details(
    {
      className: "accordion",
      ontoggle: (e) => {
        panel.open = e.target.open;
      },
    },
    t.summary(null, t.i({ className: icon, ariaHidden: true }), t.span({ className: "txt" }, title)),
    () => (panel.open ? children : null),
  );
}

function systemDetails(data) {
  return [
    details(
      "ri-server-line",
      "Process and system",
      table("PocketBase process", ["Peak RSS", "Virtual memory", "Process swap", "Threads"], () => {
        const p = data.latest.process;
        return [[size(p.peak), size(p.virtual), size(p.swap), format(p.threads)]];
      }),
      t.div(
        { className: "m-t-sm" },
        table("Linux system", ["Kernel", "Architecture", "Logical CPUs", "Page cache", "Cgroup CPU quota"], () => {
          const { host, cgroup } = data.latest;
          return [[host.kernel || unavailable, host.arch || unavailable, host.cpus.length > 1 ? format(host.cpus.length - 1) : unavailable, size(host.cache), format(cgroup.cpu?.limit, cgroup.cpu?.limit === 1 ? " CPU" : " CPUs")]];
        }),
      ),
      t.p({ className: "txt-sm txt-hint m-t-sm m-b-0" }, "Linux readings can cover the whole host. Cgroup quotas apply to all processes in the group and may be lower than host capacity."),
    ),
    details(
      "ri-cpu-line",
      "CPU and load",
      table("Load averages", ["1 minute", "5 minutes", "15 minutes"], () => [[0, 1, 2].map((i) => format(data.latest.host.load?.[i]))]),
      t.div(
        { className: "m-t-sm" },
        table("CPU time", ["CPU", "Busy", "I/O wait", "Steal"], () => data.latest.cpus.map((item) => [item.name === "cpu" ? "All CPUs" : item.name, usage(item.busy), format(item.wait, "%"), format(item.steal, "%")])),
      ),
      t.p({ className: "txt-sm txt-hint m-t-sm m-b-0" }, "Busy time excludes idle, I/O wait and steal time. Steal is time a virtual CPU spent waiting for the hypervisor."),
    ),
    details(
      "ri-router-line",
      "Network and disks",
      table("Network traffic", ["Interface", "Received/s", "Sent/s"], () => data.latest.interfaces.map((item) => [item.name, size(item.rx), size(item.tx)])),
      t.p({ className: "txt-sm txt-hint m-t-sm" }, "The network chart adds all visible interfaces except loopback. Bridged traffic can appear on more than one interface."),
      table("Disk throughput", ["Disk", "Read/s", "Write/s"], () => data.latest.disks.map((item) => [item.name, size(item.read), size(item.write)])),
      t.p({ className: "txt-sm txt-hint m-t-sm m-b-0" }, "Disk totals include whole devices visible to Linux. PocketBase I/O comes from the process counters and can differ due to caching."),
    ),
  ];
}

function pageServer() {
  app.store.title = "Server";
  const owner = app.pb.authStore.record.id;
  const id = "server_insights_" + app.utils.randomString();
  const data = store({ interval: "2", metric: "cpu", latest: null, ready: false, paused: false, unsupported: false, loading: false, state: "Connecting...", error: "" });
  const history = [];
  let previous;
  let timer;
  let generation = 0;

  function stop() {
    generation++;
    clearTimeout(timer);
    app.pb.cancelRequest(id);
    data.loading = false;
    previous = null;
  }

  async function sample(active) {
    if (active !== generation || app.pb.authStore.record?.id !== owner) return;
    data.loading = true;
    try {
      const query = previous?.http ? { after: previous.http.cursor, since: previous.http.since } : {};
      const current = await app.pb.send("/api/pb-server-insights", { method: "GET", query, requestKey: id });
      if (active !== generation || app.pb.authStore.record?.id !== owner) return;
      data.error = "";
      data.unsupported = !current.supported;
      if (data.unsupported) {
        data.state = "Unavailable";
        data.ready = false;
        return;
      }
      if (previous && (current.started !== previous.started || current.sampled <= previous.sampled)) previous = null;
      if (!previous) history.length = 0;
      const point = measure(current, previous);
      const values = { sampled: point.sampled };
      for (const chart of Object.values(charts)) {
        for (const [key] of chart.series) values[key] = point[key];
      }
      history.push(values);
      if (history.length > 60) history.shift();
      data.latest = point;
      data.ready = true;
      data.state = previous ? "Live" : "Measuring rates...";
      previous = current;
      timer = setTimeout(() => sample(active), Number(data.interval) * 1000);
    } catch (err) {
      if (active !== generation || err.isAbort || app.pb.authStore.record?.id !== owner) return;
      data.state = "Stopped";
      data.error = err.response?.message || "Could not read server metrics. Check your connection and refresh to retry.";
      app.checkApiError(err, false);
    } finally {
      if (active === generation) data.loading = false;
    }
  }

  function sync() {
    stop();
    if (document.hidden || data.paused) {
      data.state = "Paused";
      return;
    }
    data.state = "Connecting...";
    sample(generation);
  }

  function select(key, label, options) {
    return t.div(
      { className: "col-12 col-sm-6 col-lg-4" },
      t.div(
        { className: "field" },
        t.label({ htmlFor: id + key }, label),
        app.components.select({
          id: id + key,
          required: true,
          options,
          value: () => data[key],
          onchange: ([selected]) => {
            if (!selected || selected.value === data[key]) return;
            data[key] = selected.value;
            if (key === "interval") sync();
          },
        }),
      ),
    );
  }

  const pauseLabel = () => (data.paused ? "Resume monitoring" : "Pause monitoring");
  return t.div(
    {
      pbEvent: "pageServerInsights",
      className: "page",
      onmount: () => {
        document.addEventListener("visibilitychange", sync);
        sync();
      },
      onunmount: () => {
        document.removeEventListener("visibilitychange", sync);
        stop();
        history.length = 0;
      },
    },
    t.div(
      { className: "page-content full-height" },
      t.header(
        { className: "page-header" },
        t.nav({ className: "breadcrumbs" }, t.div(null, "Server")),
        t.div({ className: "page-header-secondary-btns" }, app.components.refreshButton({ tooltip: "Restart sampling", disabled: () => (!data.ready && data.loading) || data.paused, onclick: sync })),
        t.div(
          { className: "page-header-primary-btns" },
          t.button(
            {
              type: "button",
              className: "btn",
              ariaLabel: app.attrs.tooltip(pauseLabel),
              disabled: () => !data.ready || !!data.error,
              onclick: () => {
                data.paused = !data.paused;
                sync();
              },
            },
            t.i({ className: () => (data.paused ? "ri-play-line" : "ri-pause-line"), ariaHidden: true }),
            t.span({ className: "txt" }, pauseLabel),
          ),
        ),
      ),
      t.p({ className: "txt-sm txt-danger m-b-sm", role: "status", hidden: () => !data.error }, () => data.error),
      t.p({ className: "txt-sm txt-hint m-b-sm", hidden: () => !data.unsupported }, "Server Insights requires PocketBase on Linux with a readable /proc filesystem."),
      t.div({ className: "list", hidden: () => data.ready || !data.loading }, t.div({ className: "list-item" }, t.div({ className: "skeleton-loader" }))),
      () =>
        data.ready
          ? [
              t.div(
                { className: "grid sm center m-b-sm" },
                select(
                  "metric",
                  "Chart",
                  Object.entries(charts).map(([value, item]) => ({ value, label: item.title })),
                ),
                select(
                  "interval",
                  "Refresh interval",
                  ["1", "2", "5", "10"].map((value) => ({ value, label: value + (value === "1" ? " second" : " seconds") })),
                ),
                t.div(
                  { className: "col-12 col-lg-4" },
                  t.span({ className: "txt-hint", role: "status" }, () => data.state),
                ),
              ),
              chart(data, history),
              overview(data),
              t.div({ className: "m-b-base" }, ...systemDetails(data)),
            ]
          : null,
      t.footer({ className: "page-footer" }, app.components.credits()),
    ),
  );
}

app.store.headerLinks.splice(
  app.store.headerLinks.findIndex((link) => link.href === "#/settings"),
  0,
  { href: "#/server", icon: "ri-server-line", label: "Server" },
);
app.routes.superuserOnly("#/server", pageServer);
