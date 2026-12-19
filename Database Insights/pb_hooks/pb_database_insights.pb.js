/// <reference path="../pb_data/types.d.ts" />

$app.onServe().bindFunc(function (e) {
  e.uiExtensions = (e.uiExtensions || []).concat([
    {
      name: "pb-database-insights",
      fs: $os.dirFS(__hooks + "/pb_database_insights/ui"),
    },
  ]);
  return e.next();
});

routerAdd(
  "GET",
  "/api/pb-database-insights",
  function (e) {
    return require(__hooks + "/pb_database_insights/api.js").scan(e);
  },
  $apis.requireSuperuserAuth(),
  $apis.skipSuccessActivityLog(),
);
