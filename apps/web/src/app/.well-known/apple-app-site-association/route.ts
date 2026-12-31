import { appleAppSiteAssociation } from "@/lib/app-links";

// Apple's CDN fetches it, and it must be JSON at this extensionless path, with no redirect.
// Not built in: a server that runs a ready-made image names its app in the environment.
export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(appleAppSiteAssociation());
}
