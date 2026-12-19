const percent = new Intl.NumberFormat("en-US", { style: "percent", maximumSignificantDigits: 3 });

function count(value) {
  return value == null ? "Unavailable" : value.toLocaleString("en-US");
}

function quantity(value, unit) {
  const singular = unit === "indexes" ? "index" : unit.slice(0, -1);
  return count(value) + " " + (value === 1 ? singular : unit);
}

function schemaName(name) {
  if (name.length <= 18) return name;
  return t.span(
    null,
    name.match(/[\s\S]{1,18}/g).flatMap((part) => [part, t.wbr()]),
  );
}

function size(bytes) {
  if (bytes == null) return "Unavailable";
  const exact = count(bytes) + " bytes";
  return t.span({ title: exact }, bytes < 1024 ** 5 ? app.utils.formattedFileSize(bytes) : exact);
}

function share(value, limit) {
  const label = percent.format(value / limit);
  if (label === "100%" && value !== limit) return value < limit ? ">99.9%" : ">100%";
  return label;
}

function usage(value, limit) {
  if (value == null || !limit) return "Unavailable";
  const label = share(value, limit);
  return t.div({ className: "inline-flex flex-wrap gap-5" }, t.meter({ min: 0, max: limit, value, ariaHidden: true }), t.span({ className: value > limit ? "txt-danger txt-bold" : "txt-bold" }, label));
}

function table(label, headings, rows) {
  const content = t.table(
    { className: "responsive-table", ariaLabel: label },
    t.thead(
      null,
      t.tr(
        null,
        headings.map((heading) => t.th({ scope: "col" }, heading)),
      ),
    ),
    t.tbody(
      null,
      rows.map((cells) =>
        t.tr(
          null,
          cells.map((cell, i) => t.td({ "html-data-name": headings[i] }, cell)),
        ),
      ),
    ),
  );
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
    content,
  );
}

function storageDistribution(result) {
  const { distribution, storage } = result;
  if (storage !== "measured") return null;
  if (!distribution) return t.p({ className: "alert warning" }, "The page totals do not match the collection sizes. Retry the detailed scan.");
  const main = result.databases[0];
  const allocated = main.pages * main.pageSize;
  return t.div(
    { className: "m-b-sm" },
    t.h3({ className: "txt-lg m-b-sm" }, "Storage distribution"),
    table(
      "Main database storage distribution",
      ["data.db", "Size", "Share of database"],
      [
        ["Collection tables", size(distribution.tables), usage(distribution.tables, allocated)],
        ["Collection indexes", size(distribution.indexes), usage(distribution.indexes, allocated)],
        ["Internal and other pages", size(distribution.other), usage(distribution.other, allocated)],
        ["Reusable pages", size(distribution.reusable), usage(distribution.reusable, allocated)],
      ],
    ),
    t.p({ className: "txt-sm txt-hint m-t-sm" }, "Includes system collections. The separate WAL file is excluded from the total. ", main.walBytes == null ? "WAL size unavailable." : t.span(null, "WAL size ", size(main.walBytes), ".")),
  );
}

function storageOverview(result) {
  const [main, auxiliary] = result.databases;
  const settings = [
    ["File size", (db) => size(db.fileBytes)],
    ["WAL file", (db) => (db.walBytes == null ? "Absent or unreadable" : size(db.walBytes))],
    ["Page size", (db) => size(db.pageSize)],
    ["Journal mode", (db) => db.journal.toUpperCase()],
    ["Synchronous", (db) => ["Off", "Normal", "Full", "Extra"][db.synchronous]],
    ["Foreign keys", (db) => (db.foreignKeys ? "On" : "Off")],
    ["Auto-vacuum", (db) => ["None", "Full", "Incremental"][db.autoVacuum]],
    ["Cache setting", (db) => (db.cache < 0 ? size(-db.cache * 1024) : count(db.cache) + " pages")],
    ["Busy timeout", (db) => count(db.busyTimeout) + " ms"],
  ];
  return t.div(
    { className: "m-b-base" },
    table(
      "SQLite capacity",
      ["Database", "Allocated", "SQLite limit", "Limit used", "Reusable"],
      result.databases.map((db) => [t.div(null, t.strong(null, db.name), t.div({ className: "txt-sm txt-hint" }, db.name === main.name ? "Main" : "Auxiliary")), t.div(null, size(db.pages * db.pageSize), t.div({ className: "txt-sm txt-hint" }, quantity(db.pages, "pages"))), t.div(null, size(db.maxPages * db.pageSize), t.div({ className: "txt-sm txt-hint" }, quantity(db.maxPages, "pages"))), usage(db.pages, db.maxPages), t.div(null, size(db.reusable * db.pageSize), t.div({ className: "txt-sm txt-hint" }, quantity(db.reusable, "pages")))]),
    ),
    t.p({ className: "txt-sm txt-hint m-t-sm" }, "Allocated space includes reusable pages. The SQLite limit depends on the page size and maximum page count. Disk space can run out sooner. Sizes use 1,024 bytes per KB."),
    storageDistribution(result),
    t.details(
      { className: "accordion" },
      t.summary(null, t.i({ className: "ri-settings-3-line", ariaHidden: true }), t.span({ className: "txt" }, "SQLite settings"), t.small({ className: "txt-hint m-l-auto" }, result.version)),
      table(
        "SQLite settings",
        ["Setting", main.name, auxiliary.name],
        settings.map(([label, read]) => [label, read(main), read(auxiliary)]),
      ),
    ),
  );
}

function collectionDetails(item, result) {
  if (item.type === "view") return t.p({ className: "m-0" }, "Views have no stored rows or indexes. The scan skips view queries.");
  const fields = item.fields;
  const measured = result.detailed && !item.failed && item.records > 0;
  const storage = result.storage === "measured";
  const main = result.databases[0];
  const headers = ["Field", "Type", "Limit"];
  if (measured) headers.push("Largest value", "Limit used", "Filled", "Near limit", "Over limit");
  return t.div(
    { className: "grid sm" },
    t.div({ className: "col-12 flex flex-wrap gap-sm" }, t.span(null, result.maxColumns ? count(item.columns) + " of " + count(result.maxColumns) + " columns in this SQLite build" : "SQLite column limit unavailable"), usage(item.columns, result.maxColumns)),
    storage ? t.div({ className: "col-12" }, table(item.name + " storage", ["Table", "Indexes", "Share of data.db", "Average record size (excluding indexes)"], [[size(item.tableBytes), size(item.indexBytes), usage(item.bytes, main.pages * main.pageSize), measured && item.tableBytes != null ? size(Math.round(item.tableBytes / item.records)) : "Unavailable"]])) : null,
    measured ? t.div({ className: "col-12 flex flex-wrap gap-sm" }, t.span(null, "Empty fields ", t.strong(null, count(fields.filter((field) => field.filled === 0).length))), t.span(null, "Records near a limit ", t.strong(null, count(item.near))), t.span(null, "Records over a limit ", t.strong({ className: item.over ? "txt-danger" : "" }, count(item.over)))) : null,
    item.system ? t.div({ className: "col-12 txt-sm txt-hint" }, "The scan skips records in system collections.") : null,
    item.failed || item.columns == null ? t.div({ className: "col-12 alert danger" }, "Could not measure this table. Check the collection schema and retry the scan.") : null,
    item.records === 0 ? t.div({ className: "col-12 txt-hint" }, "No records to measure.") : null,
    fields.length
      ? t.div(
          { className: "col-12" },
          table(
            item.name + " field limits",
            headers,
            fields.map((field) => {
              const row = [schemaName(field.name), field.type, field.unit ? t.div(null, quantity(field.limit, field.unit), field.maxFileBytes ? t.div({ className: "txt-sm txt-hint" }, size(field.maxFileBytes), " per file") : null) : field.limit == null ? "N/A" : count(field.limit)];
              if (measured) {
                row.push(field.unit ? count(field.observed) : "N/A", field.unit ? usage(field.observed, field.limit) : "N/A", t.div(null, field.filled === 0 ? t.strong(null, "Empty") : share(field.filled, item.records), t.div({ className: "txt-sm txt-hint" }, count(field.filled) + " of " + count(item.records))), field.near === null || field.limit == null ? "N/A" : count(field.near), field.limit == null ? "N/A" : t.span({ className: field.over ? "txt-danger txt-bold" : "" }, count(field.over)));
              }
              return row;
            }),
          ),
        )
      : !item.system
        ? t.div({ className: "col-12 txt-hint" }, "No visible fields to measure.")
        : null,
    measured && fields.length ? t.div({ className: "col-12 txt-sm txt-hint" }, "Near means 90% through 100% of a positive limit. Single selections, relations and files with a limit of one are excluded. Each record counts once in the summary. Exceeding a limit takes priority.") : null,
    item.indexes.length
      ? t.div(
          { className: "col-12" },
          table(
            item.name + " indexes",
            storage ? ["Index", "Size"] : ["Index"],
            item.indexes.map((index) => (storage ? [schemaName(index.name), size(index.bytes)] : [schemaName(index.name)])),
          ),
        )
      : null,
  );
}

function collectionList(result, id) {
  const order = store({ value: result.storage === "measured" ? "bytes" : result.detailed ? "records" : "name" });
  const options = [
    { value: "name", label: "Name (A to Z, system last)" },
    { value: "columns", label: "Most columns" },
    { value: "indexes", label: "Most indexes" },
  ];
  if (result.detailed) options.push({ value: "records", label: "Most records" });
  if (result.storage === "measured") options.push({ value: "bytes", label: "Largest tables and indexes" });

  const items = result.collections;
  const allocated = result.databases[0].pages * result.databases[0].pageSize;
  const tables = items.filter((item) => !item.system && item.type !== "view");
  const counted = tables.filter((item) => item.records != null);
  const total = counted.reduce((sum, item) => sum + item.records, 0);
  const open = new Set();
  return t.div(
    { className: "m-b-base" },
    t.div({ className: "grid sm center m-b-sm" }, t.div({ className: "col-12 col-md-7" }, t.h2({ className: "txt-lg" }, "Collections (", count(items.length), ")"), result.detailed ? t.div({ className: "m-t-5" }, t.strong(null, counted.length ? quantity(total, "records") : "Count unavailable"), " in " + count(counted.length) + " of " + quantity(tables.length, "non-system tables"), counted.length < tables.length ? " (partial count)" : "") : null, t.div({ className: "txt-sm txt-hint m-t-5" }, result.detailed ? "The scan skips views, hidden fields and system fields." : "Run a detailed scan for record counts and field usage. Reading all records can take time.")), t.div({ className: "col-12 col-md-5", hidden: items.length < 2 }, t.div({ className: "field" }, t.label({ htmlFor: id }, "Sort collections by"), app.components.select({ id, required: true, options, value: () => order.value, onchange: (selected) => (order.value = selected[0].value) })))),
    result.storage === "unsupported" ? t.p({ className: "txt-sm txt-hint" }, "This SQLite build lacks dbstat. Table and index sizes are unavailable.") : null,
    result.storage === "failed" ? t.div({ className: "alert warning m-b-sm" }, "SQLite could not measure table and index sizes. Retry the detailed scan.") : null,
    !items.length ? t.div({ className: "txt-hint" }, "No collections found.") : null,
    () => {
      const key = order.value;
      const value = (item) => (key === "indexes" ? item.indexes.length : (item[key] ?? -1));
      return items
        .slice()
        .sort((a, b) => (key === "name" ? Number(a.system) - Number(b.system) : value(b) - value(a)) || a.name.localeCompare(b.name))
        .map((item) =>
          t.details(
            {
              className: "accordion",
              open: open.has(item.name),
              ontoggle: (event) => {
                if (event.target.open) open.add(item.name);
                else open.delete(item.name);
              },
            },
            t.summary({ className: "flex-wrap" }, t.span({ className: "txt txt-bold txt-ellipsis", title: item.name }, item.name), t.small({ className: "txt-hint" }, item.system ? "System" : item.type), t.div({ className: "flex flex-wrap gap-sm m-l-auto" }, t.small(null, quantity(item.columns, "columns")), item.type !== "view" ? t.small(null, quantity(item.indexes.length, "indexes")) : null, result.detailed && !item.system && item.type !== "view" ? t.small(null, item.records == null ? "Count unavailable" : quantity(item.records, "records")) : null, result.storage === "measured" && item.type !== "view" ? t.small({ className: "txt-bold" }, size(item.bytes), item.bytes != null && allocated ? " (" + share(item.bytes, allocated) + ")" : "") : null)),
            collectionDetails(item, result),
          ),
        );
    },
  );
}

function writeMonitor(owner, requestKey) {
  const data = store({ state: "Expand to monitor", rates: null });
  const format = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  let timer;
  let source;

  function stop() {
    clearInterval(timer);
    source?.close();
    source = null;
    app.pb.cancelRequest(requestKey);
    data.rates = null;
    data.state = "Expand to monitor";
  }

  function sync() {
    stop();
    if (!panel.open || document.hidden || !panel.isConnected || app.pb.authStore.record?.id !== owner) return;
    const options = encodeURIComponent(JSON.stringify({ query: { fields: "id" } }));
    const subscriptions = app.store.collections.filter((c) => !c.system && c.type !== "view").map((c) => c.id + "/*?options=" + options);
    if (!subscriptions.length) {
      data.state = "No writable collections";
      return;
    }

    // A separate stream closes immediately and leaves other dashboard subscriptions intact.
    const stream = new EventSource(app.pb.buildURL("/api/realtime"));
    source = stream;
    data.state = "Connecting...";
    let create = 0;
    let update = 0;
    let remove = 0;
    function count(event) {
      const { action } = JSON.parse(event.data);
      if (action === "create") create++;
      if (action === "update") update++;
      if (action === "delete") remove++;
    }
    for (const topic of subscriptions) stream.addEventListener(topic, count);
    stream.onerror = () => {
      if (source !== stream) return;
      clearInterval(timer);
      data.rates = null;
      data.state = stream.readyState === EventSource.CLOSED ? "Unavailable" : "Reconnecting...";
    };
    stream.addEventListener("PB_CONNECT", async (event) => {
      if (source !== stream) return;
      if (app.pb.authStore.record?.id !== owner) return stop();
      const { clientId } = JSON.parse(event.data);
      create = update = remove = 0;
      let previous = performance.now();
      try {
        await app.pb.send("/api/realtime", { method: "POST", body: { clientId, subscriptions }, requestKey });
        if (source !== stream || stream.readyState !== EventSource.OPEN) return;
        data.state = "Measuring...";
        timer = setInterval(() => {
          if (app.pb.authStore.record?.id !== owner) return stop();
          const now = performance.now();
          const seconds = (now - previous) / 1000;
          data.rates = [create + update + remove, create, update, remove].map((n) => format.format(n / seconds));
          data.state = "Live";
          previous = now;
          create = update = remove = 0;
        }, 1000);
      } catch (err) {
        if (source !== stream || err.isAbort) return;
        stop();
        data.state = "Unavailable";
        app.checkApiError(err, false);
      }
    });
  }

  const panel = t.details(
    {
      className: "accordion m-b-base",
      ontoggle: sync,
      onmount: () => document.addEventListener("visibilitychange", sync),
      onunmount: () => {
        document.removeEventListener("visibilitychange", sync);
        stop();
      },
    },
    t.summary(
      { className: "flex-wrap" },
      t.i({ className: "ri-pulse-line", ariaHidden: true }),
      t.span({ className: "txt" }, "Record writes per second"),
      t.small({ className: "txt-hint m-l-auto", role: "status" }, () => data.state),
    ),
    t.div({ className: "alert danger m-b-sm", role: "alert", hidden: () => data.state !== "Unavailable" }, "Could not read write counts. Close and reopen the monitor to retry."),
    table("Record writes per second", ["Total/s", "Creates/s", "Updates/s", "Deletes/s"], [[0, 1, 2, 3].map((i) => () => data.rates?.[i] ?? "...")]),
    t.p({ className: "txt-sm txt-hint m-t-sm" }, "Counts Realtime events received from non-system collections. Direct SQL is excluded. Close this panel to disconnect."),
  );
  return panel;
}

function pageDatabase() {
  app.store.title = "Database";
  const owner = app.pb.authStore.record.id;
  const id = "database_insights_" + app.utils.randomString();
  const data = store({ loading: "", result: null, error: "" });
  let alive = true;
  let generation = 0;

  function syncScan() {
    if (!document.hidden) {
      if (!data.result && !data.error) scan("quick");
      return;
    }
    generation++;
    app.pb.cancelRequest(id);
    data.loading = "";
  }

  async function scan(mode) {
    if (!alive || document.hidden || data.loading || app.pb.authStore.record?.id !== owner) return;
    const active = generation;
    data.loading = mode;
    data.error = "";
    try {
      const result = await app.pb.send("/api/pb-database-insights", { method: "GET", query: { scan: mode }, requestKey: id });
      if (alive && generation === active && app.pb.authStore.record?.id === owner) data.result = result;
    } catch (err) {
      if (!alive || generation !== active || err.isAbort || app.pb.authStore.record?.id !== owner) return;
      data.error = err.response?.message || "Could not reach PocketBase. Check your connection and retry the scan.";
      app.checkApiError(err, false);
    } finally {
      if (alive && generation === active) data.loading = "";
    }
  }

  return t.div(
    {
      pbEvent: "pageDatabaseInsights",
      className: "page",
      onmount: () => {
        document.addEventListener("visibilitychange", syncScan);
        syncScan();
      },
      onunmount: () => {
        alive = false;
        document.removeEventListener("visibilitychange", syncScan);
        app.pb.cancelRequest(id);
      },
    },
    t.div(
      { className: "page-content full-height" },
      t.header({ className: "page-header" }, t.nav({ className: "breadcrumbs" }, t.div(null, "Database")), t.div({ className: "page-header-secondary-btns" }, app.components.refreshButton({ tooltip: "Run quick scan", disabled: () => !!data.loading, onclick: () => scan("quick") })), t.div({ className: "page-header-primary-btns" }, t.button({ type: "button", className: () => "btn" + (data.loading === "detailed" ? " loading" : ""), ariaLabel: app.attrs.tooltip("Run detailed scan"), disabled: () => !!data.loading, onclick: () => scan("detailed") }, t.i({ className: "ri-scan-line", ariaHidden: true }), t.span({ className: "txt" }, "Run detailed scan")))),
      t.div({ className: "alert danger m-b-sm", role: "alert", hidden: () => !data.error }, () => data.error),
      writeMonitor(owner, id + "_writes"),
      t.div(
        { className: "flex flex-wrap gap-10 m-b-sm" },
        t.h2({ className: "txt-lg" }, "Storage"),
        t.small({ className: "txt-hint", role: "status" }, () => {
          if (data.loading) return data.loading === "quick" ? "Running quick scan..." : "Running detailed scan...";
          if (!data.result) return "";
          return (data.result.detailed ? "Detailed scan" : "Quick scan") + " at " + app.utils.toLocalDatetime(data.result.checkedAt);
        }),
      ),
      t.div({ className: "list", hidden: () => !!data.result || !data.loading }, t.div({ className: "list-item" }, t.div({ className: "skeleton-loader" }))),
      () => (data.result ? [storageOverview(data.result), collectionList(data.result, id)] : null),
      t.footer({ className: "page-footer" }, app.components.credits()),
    ),
  );
}

app.store.headerLinks.splice(
  app.store.headerLinks.findIndex((link) => link.href === "#/settings"),
  0,
  {
    href: "#/database",
    icon: "ri-database-line",
    label: "Database",
  },
);
app.routes.superuserOnly("#/database", pageDatabase);
