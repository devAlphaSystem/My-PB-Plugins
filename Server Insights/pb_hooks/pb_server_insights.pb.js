/// <reference path="../pb_data/types.d.ts" />

$app.onServe().bindFunc(function (e) {
  e.app.store().set("pb_server_insights.started", Date.now());
  e.uiExtensions = (e.uiExtensions || []).concat([
    {
      name: "pb-server-insights",
      fs: $os.dirFS(__hooks + "/pb_server_insights/ui"),
    },
  ]);
  return e.next();
});

routerAdd(
  "GET",
  "/api/pb-server-insights",
  function (e) {
    return require(__hooks + "/pb_server_insights/api.js").sample(e);
  },
  $apis.requireSuperuserAuth(),
  $apis.skipSuccessActivityLog(),
);
