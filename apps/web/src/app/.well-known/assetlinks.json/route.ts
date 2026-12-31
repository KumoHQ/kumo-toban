import { assetLinks } from "@/lib/app-links";

// Android fetches it at install to verify the app's https intent filter, with no redirect.
// Not built in: a server that runs a ready-made image names its app in the environment.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(assetLinks());
}
