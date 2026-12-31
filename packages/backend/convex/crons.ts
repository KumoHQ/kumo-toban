import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
import { addExtensionCrons } from "./extensions/crons";

const crons = cronJobs();

// Snapshot remaining issues for all active cycles — daily at midnight UTC
crons.daily(
  "snapshot active cycles",
  { hourUTC: 0, minuteUTC: 0 },
  internal.analytics.snapshotActiveCycles,
);

addExtensionCrons(crons);

export default crons;
