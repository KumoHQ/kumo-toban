import { ROLE_NAMES, type Role } from "./roles";

type Notification = {
  type: "assigned" | "mentioned" | "commented" | "subscribed";
  /** What the change was (convex/activities.ts). Old rows have none. */
  data?: { roles?: unknown; field?: unknown; handed?: unknown };
};

const FIELDS: Record<string, string> = {
  status: "changed the status",
  priority: "changed the priority",
  title: "changed the title",
  description: "changed the description",
  dueDate: "changed the due date",
  startDate: "changed the start date",
  estimate: "changed the estimate",
  type: "changed the type",
  labels: "changed the labels",
  projectId: "changed the project",
  milestoneId: "changed the milestone",
  cycleId: "changed the cycle",
  parentIssueId: "changed the parent issue",
  team: "moved it to another team",
  assigneeId: "changed who is on it",
  productLeadId: "changed who is on it",
  designerId: "changed who is on it",
  developerId: "changed who is on it",
  qaId: "changed who is on it",
};

/** What someone did, to follow their name: "commented", "handed this to you", "assigned you as Designer and QA". */
export function notificationText({ type, data }: Notification): string {
  if (data?.handed) return "handed this to you";
  switch (type) {
    case "mentioned":
      return "mentioned you";
    case "commented":
      return "commented";
    case "assigned": {
      const roles = (Array.isArray(data?.roles) ? data.roles : []).flatMap((role) => ROLE_NAMES[role as Role] ?? []);
      if (!roles.length) return "assigned you";
      // By hand: the phone's Hermes has no Intl.ListFormat.
      const last = roles.pop();
      return `assigned you as ${roles.length > 1 ? `${roles.join(", ")}, and ${last}` : roles.length ? `${roles[0]} and ${last}` : last}`;
    }
    case "subscribed":
      return FIELDS[String(data?.field)] ?? "made a change";
  }
}
