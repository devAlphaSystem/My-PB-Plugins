/// <reference path="../pb_data/types.d.ts" />

$app.onServe().bindFunc(function (e) {
  e.app.store().set("pb_database_insights.started", Date.now());
  e.uiExtensions = (e.uiExtensions || []).concat([
    {
      name: "pb-database-insights",
      fs: $os.dirFS(__hooks + "/pb_database_insights/ui"),
    },
  ]);
  return e.next();
});

function countRecordWrite(e) {
  if (!e.record.collection().system) {
    e.app.store().setFunc("pb_database_insights.writes." + e.type, (count) => (count || 0) + 1);
  }
  return e.next();
}

onRecordAfterCreateSuccess(countRecordWrite);
onRecordAfterUpdateSuccess(countRecordWrite);
onRecordAfterDeleteSuccess(countRecordWrite);

routerUse(function (e) {
  const path = e.request.url.path;
  if (path === "/_/extensions.js" || path.indexOf("/_/extensions/pb-database-insights/") === 0) {
    e.response.header().set("Cache-Control", "no-store");
  }
  return e.next();
});

routerAdd(
  "GET",
  "/api/pb-database-insights/writes",
  function (e) {
    const counters = e.app.store();
    e.response.header().set("Cache-Control", "no-store");
    return e.json(200, {
      started: counters.get("pb_database_insights.started"),
      sampled: Date.now(),
      create: counters.get("pb_database_insights.writes.create") || 0,
      update: counters.get("pb_database_insights.writes.update") || 0,
      delete: counters.get("pb_database_insights.writes.delete") || 0,
    });
  },
  $apis.requireSuperuserAuth(),
  $apis.skipSuccessActivityLog(),
);

routerAdd(
  "GET",
  "/api/pb-database-insights",
  function (e) {
    return require(__hooks + "/pb_database_insights/api.js").scan(e);
  },
  $apis.requireSuperuserAuth(),
  $apis.skipSuccessActivityLog(),
);
