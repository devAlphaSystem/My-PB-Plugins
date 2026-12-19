const BUSY_KEY = "pb_database_insights.busy";

function fileSize(directory, name) {
  try {
    const file = $os.stat($filepath.join(directory, name));
    return file.mode().isRegular() ? file.size() : null;
  } catch (_) {
    return null;
  }
}

function databaseInfo(db, context, directory, name) {
  const info = new DynamicModel({ pageSize: 0, pages: 0, maxPages: 0, reusable: 0, journal: "", synchronous: 0, foreignKeys: 0, cache: 0, autoVacuum: 0, busyTimeout: 0 });
  db.newQuery(
    `SELECT page_size AS pageSize, page_count AS pages, max_page_count AS maxPages,
      freelist_count AS reusable, journal_mode AS journal, synchronous, foreign_keys AS foreignKeys,
      cache_size AS cache, auto_vacuum AS autoVacuum, timeout AS busyTimeout
    FROM pragma_page_size, pragma_page_count, pragma_max_page_count, pragma_freelist_count,
      pragma_journal_mode, pragma_synchronous, pragma_foreign_keys, pragma_cache_size,
      pragma_auto_vacuum, pragma_busy_timeout`,
  )
    .withContext(context)
    .one(info);
  return {
    name,
    fileBytes: fileSize(directory, name),
    walBytes: fileSize(directory, name + "-wal"),
    pageSize: info.pageSize,
    pages: info.pages,
    maxPages: info.maxPages,
    reusable: info.reusable,
    journal: info.journal,
    synchronous: info.synchronous,
    foreignKeys: info.foreignKeys === 1,
    cache: info.cache,
    autoVacuum: info.autoVacuum,
    busyTimeout: info.busyTimeout,
  };
}

function fieldLimits(collection) {
  const fields = [];
  for (const field of collection.fields) {
    if (field.getHidden() || field.getSystem()) continue;
    const name = field.getName();
    const type = field.type();
    if (type === "password" || (type === "text" && field.primaryKey)) continue;
    if (type === "text") {
      fields.push({ name, type, limit: field.max || 5000, unit: "characters" });
    } else if (type === "json" || type === "editor") {
      fields.push({ name, type, limit: field.calculateMaxBodySize(), unit: "bytes" });
    } else if (type === "select" || type === "relation" || type === "file") {
      const metric = { name, type, limit: Math.max(1, field.maxSelect), unit: type === "file" ? "files" : "items" };
      if (type === "file") metric.maxFileBytes = field.maxSize || 5 * 1024 * 1024;
      fields.push(metric);
    } else {
      fields.push({ name, type, limit: type === "number" ? field.max : null });
    }
  }
  return fields;
}

function identifier(name) {
  if (!/^\w+$/.test(name)) throw new Error("Invalid PocketBase identifier.");
  return '"' + name + '"';
}

function measureCollection(db, context, item, maxColumns) {
  const shape = { totals: "" };
  const columns = [];
  const atRisk = [];
  const above = [];
  item.fields.forEach(function (field, i) {
    const column = "c." + identifier(field.name);
    let filled = column + " <> ''";
    let measure;
    if (field.unit === "characters") {
      measure = "length(" + column + ")";
    } else if (field.unit === "bytes") {
      measure = "octet_length(" + column + ")";
      if (field.type === "json") filled = "trim(" + column + ") NOT IN ('', 'null', '\"\"', '[]', '{}')";
    } else if (field.unit) {
      measure = field.limit === 1 ? "(" + filled + ")" : "json_array_length(" + column + ")";
      filled = measure + " > 0";
    } else if (field.type === "number" || field.type === "bool") {
      filled = column + " IS NOT NULL";
      if (field.type === "number" && field.limit != null) measure = "NULLIF(" + column + ", 0)";
    } else if (field.type === "geoPoint") {
      filled = "json_extract(" + column + ", '$.lat') <> 0 OR json_extract(" + column + ", '$.lon') <> 0";
    }

    const metrics = ["COUNT(*) FILTER (WHERE " + filled + ")"];
    if (measure) {
      // Never return actual numeric field values. A NUL makes SQLite's text length incomplete.
      let largest = field.unit ? "MAX(" + measure + ")" : "NULL";
      if (field.type === "text") largest = "CASE WHEN MAX(instr(" + column + ", char(0))) = 0 THEN " + largest + " END";
      metrics.push(largest);
      if (field.limit > 0 && !(field.limit === 1 && (field.unit === "items" || field.unit === "files"))) {
        const threshold = field.unit ? Math.ceil(field.limit * 0.9) : field.limit * 0.9;
        const near = measure + " BETWEEN " + threshold + " AND " + field.limit;
        metrics.push("COUNT(*) FILTER (WHERE " + near + ")");
        atRisk.push(near);
      } else {
        metrics.push("NULL");
      }
      const over = measure + " > " + field.limit;
      metrics.push("COUNT(*) FILTER (WHERE " + over + ")");
      above.push(over);
    }
    // Keep one result column per field, including on tables near SQLite's column limit.
    shape["m" + i] = "";
    columns.push("json_array(" + metrics.join(", ") + ") AS m" + i);
  });

  // A record counts once. An exceeded limit takes precedence over a near limit.
  const countAny = (tests) => (tests.length ? "COUNT(CASE WHEN " + tests.join(" THEN 1 WHEN ") + " THEN 1 END)" : "0");
  columns.unshift("json_array(COUNT(*), " + countAny(above.concat(atRisk)) + ", " + countAny(above) + ") AS totals");
  // SQLite caps aggregate terms per SELECT. A text field uses five, and the totals use three.
  // Join single-row groups in one statement so wide tables keep a consistent snapshot.
  const groupSize = Math.max(1, Math.floor((maxColumns ?? 2000) / 5));
  const source = " FROM main." + identifier(item.name) + " AS c";
  const groups = [];
  for (let i = 0; i < columns.length; i += groupSize) {
    groups.push("SELECT " + columns.slice(i, i + groupSize).join(", ") + source);
  }
  const sql = groups.length === 1 ? groups[0] : "SELECT * FROM (" + groups.join(") CROSS JOIN (") + ")";
  const result = new DynamicModel(shape);
  db.newQuery(sql).withContext(context).one(result);
  const [records, affected, over] = JSON.parse(result.totals);
  item.records = records;
  item.near = affected - over;
  item.over = over;
  item.fields.forEach(function (field, i) {
    const [filled, observed, near, exceeded] = JSON.parse(result["m" + i]);
    field.filled = filled;
    if (field.limit == null) return;
    if (field.unit) field.observed = observed;
    if (field.type === "text" && filled && observed == null) {
      item.near = item.over = null;
      return;
    }
    field.near = near;
    field.over = exceeded;
  });
}

function report(app, context, detailed) {
  const db = app.concurrentDB();
  const sqlite = new DynamicModel({ version: "", maxColumns: nullInt(), dbstat: 0 });
  db.newQuery(
    `SELECT sqlite_version() AS version,
      (SELECT CAST(substr(compile_options, 12) AS INTEGER) FROM pragma_compile_options WHERE compile_options GLOB 'MAX_COLUMN=*') AS maxColumns,
      EXISTS(SELECT 1 FROM pragma_module_list WHERE name = 'dbstat') AS dbstat`,
  )
    .withContext(context)
    .one(sqlite);
  const databases = [databaseInfo(db, context, app.dataDir(), "data.db"), databaseInfo(app.auxConcurrentDB(), context, app.dataDir(), "auxiliary.db")];

  const sizes = new Map();
  let storage = sqlite.dbstat ? "pending" : "unsupported";
  if (detailed && sqlite.dbstat) {
    try {
      const rows = arrayOf(new DynamicModel({ name: "", bytes: 0, pages: 0, reusable: 0 }));
      db.newQuery("SELECT lower(name) AS name, pgsize AS bytes, page_count AS pages, freelist_count AS reusable FROM dbstat('main', 1), pragma_page_count, pragma_freelist_count").withContext(context).all(rows);
      // Use page counts from the same read as the table and index sizes.
      databases[0].pages = rows[0].pages;
      databases[0].reusable = rows[0].reusable;
      for (const row of rows) sizes.set(row.name, row.bytes);
      storage = "measured";
    } catch (_) {
      storage = "failed";
    }
  }

  const indexes = new Map();
  const indexRows = arrayOf(new DynamicModel({ name: "", key: "", owner: "" }));
  db.newQuery("SELECT name, lower(name) AS key, lower(tbl_name) AS owner FROM main.sqlite_schema WHERE type = 'index' ORDER BY name").withContext(context).all(indexRows);
  for (const row of indexRows) {
    if (!indexes.has(row.owner)) indexes.set(row.owner, []);
    indexes.get(row.owner).push({ name: row.name, bytes: sizes.get(row.key) ?? null });
  }

  const tables = new Map();
  const tableRows = arrayOf(new DynamicModel({ name: "", columns: 0 }));
  db.newQuery(
    `SELECT lower(t.name) AS name, (SELECT COUNT(*) FROM pragma_table_xinfo(t.name, 'main')) AS columns
    FROM main.sqlite_schema AS t WHERE t.type = 'table' AND t.name COLLATE NOCASE IN (SELECT name FROM main._collections)`,
  )
    .withContext(context)
    .all(tableRows);
  for (const row of tableRows) tables.set(row.name, row.columns);

  const collections = [];
  const main = databases[0];
  const allocated = main.pages * main.pageSize;
  let distribution = storage === "measured" ? { tables: 0, indexes: 0, reusable: main.reusable * main.pageSize } : null;
  for (const collection of app.findAllCollections()) {
    const name = collection.name;
    // A case-only collection rename keeps the original SQLite table name.
    const key = name.toLowerCase();
    const view = collection.type === "view";
    const item = {
      name,
      type: collection.type,
      system: collection.system,
      columns: view ? collection.fields.length : (tables.get(key) ?? null),
      indexes: indexes.get(key) || [],
      tableBytes: sizes.get(key) ?? null,
      fields: view || collection.system ? [] : fieldLimits(collection),
      records: null,
      indexBytes: null,
      bytes: null,
    };
    if (storage === "measured" && !view) {
      if (item.tableBytes != null && item.indexes.every((index) => index.bytes != null)) {
        item.indexBytes = item.indexes.reduce((sum, index) => sum + index.bytes, 0);
        item.bytes = item.tableBytes + item.indexBytes;
        if (distribution) {
          distribution.tables += item.tableBytes;
          distribution.indexes += item.indexBytes;
        }
      } else {
        distribution = null;
      }
    }
    if (detailed && !view && !collection.system && tables.has(key)) {
      try {
        measureCollection(db, context, item, sqlite.maxColumns);
      } catch (_) {
        if (context.err()) throw new Error("Scan cancelled.");
        item.failed = true;
      }
    }
    collections.push(item);
  }
  if (distribution) {
    distribution.other = allocated - distribution.tables - distribution.indexes - distribution.reusable;
    if (distribution.other < 0) distribution = null;
  }
  return { detailed, checkedAt: Date.now(), version: sqlite.version, maxColumns: sqlite.maxColumns, databases, storage, distribution, collections };
}

module.exports.scan = function (e) {
  e.response.header().set("Cache-Control", "no-store");
  const scan = e.request.url.query().get("scan");
  if (scan && scan !== "quick" && scan !== "detailed") throw new ApiError(400, "Choose a quick or detailed scan.");
  const detailed = scan === "detailed";
  if (detailed) {
    let acquired = false;
    e.app.store().setFunc(BUSY_KEY, function (busy) {
      if (busy) return busy;
      acquired = true;
      return true;
    });
    if (!acquired) throw new ApiError(423, "A detailed scan is already running. Try again when it finishes.");
  }
  try {
    const result = report(e.app, e.request.context(), detailed);
    return e.json(200, result);
  } catch (_) {
    throw new ApiError(500, "Could not read the database statistics. Retry the scan.");
  } finally {
    if (detailed) e.app.store().set(BUSY_KEY, false);
  }
};
