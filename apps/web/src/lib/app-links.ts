/**
 * The files that let the production phone app open issue links on this domain
 * instead of the browser. Only issue pages, `/<workspace>/issue/<identifier>`,
 * are claimed; every other page keeps opening in the browser. The dev build of
 * the app claims none, and without an app both files are empty.
 */

import { PHONE_APP } from "@/extensions/phone-app";

/** iOS universal links, in the iOS 13+ form only: the app needs iOS 26. */
export const appleAppSiteAssociation = ({ iosAppId } = PHONE_APP) => ({
  applinks: {
    details: iosAppId ? [{ appIDs: [iosAppId], components: [{ "/": "/*/issue/*", comment: "Kumo issue pages" }] }] : [],
  },
});

/** Android App Links: verifies the app's `autoVerify` intent filter for this host. */
export const assetLinks = ({ androidAppId, androidCertSha256 } = PHONE_APP) =>
  androidAppId && androidCertSha256
    ? [
        {
          relation: ["delegate_permission/common.handle_all_urls"],
          target: { namespace: "android_app", package_name: androidAppId, sha256_cert_fingerprints: [androidCertSha256] },
        },
      ]
    : [];
