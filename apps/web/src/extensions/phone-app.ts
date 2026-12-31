/** The phone app that opens issue links on this site, when you build one (docs/self-hosting.md). */
export const PHONE_APP: { iosAppId?: string; androidAppId?: string; androidCertSha256?: string } = {
  iosAppId: process.env.IOS_APP_ID, // Apple team ID, then the app's: ABCDE12345.com.example.kumotoban
  androidAppId: process.env.ANDROID_APP_ID,
  androidCertSha256: process.env.ANDROID_CERT_SHA256, // `eas credentials` shows it
};
