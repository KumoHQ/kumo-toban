/** Run with: bun apps/web/src/lib/app-links.test.ts */
import assert from "node:assert/strict";
import { GET as getAasa } from "../app/.well-known/apple-app-site-association/route";
import { GET as getAssetLinks } from "../app/.well-known/assetlinks.json/route";
import { appleAppSiteAssociation, assetLinks } from "./app-links";

const cert = Array(32).fill("AB").join(":");
const app = { iosAppId: "ABCDE12345.com.example.kumo", androidAppId: "com.example.kumo", androidCertSha256: cert };

// iOS: the production app claims issue pages only.
assert.deepEqual(appleAppSiteAssociation(app), {
  applinks: { details: [{ appIDs: [app.iosAppId], components: [{ "/": "/*/issue/*", comment: "Kumo issue pages" }] }] },
});

// Android: the production package, verified by its certificate's SHA-256.
assert.deepEqual(assetLinks(app), [
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: { namespace: "android_app", package_name: app.androidAppId, sha256_cert_fingerprints: [cert] },
  },
]);

// No app: files that claim nothing.
assert.deepEqual(appleAppSiteAssociation({}), { applinks: { details: [] } });
assert.deepEqual(assetLinks({}), []);

// The route handlers serve them as JSON, status 200.
for (const [get, body] of [
  [getAasa, appleAppSiteAssociation()],
  [getAssetLinks, assetLinks()],
] as const) {
  const response = get();
  assert.equal(response.status, 200);
  // Next's runtime says "application/json"; Bun's, here, adds a charset.
  assert.match(response.headers.get("content-type") ?? "", /^application\/json(;|$)/);
  assert.deepEqual(await response.json(), body);
}

console.log("app-links.test.ts: all assertions passed");
