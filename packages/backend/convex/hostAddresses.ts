"use node";

import { lookup as dnsLookup } from "node:dns/promises";
import { v } from "convex/values";
import { internalAction } from "./_generated/server";

/** The IP addresses a host name points at, for `fetchPublic`. In Node, because the default runtime can't look names up. */
export const lookup = internalAction({
  args: { host: v.string() },
  handler: async (_ctx, { host }): Promise<string[]> => (await dnsLookup(host, { all: true })).map((a) => a.address),
});
