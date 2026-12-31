/** How a Workflow state is drawn, on the web and the phone. No server imports. */

import type { Role } from "./roles";

export type WorkflowStateType = "unstarted" | "started" | "completed" | "cancelled";

/** A Workflow state as the lists draw it. */
export type WorkflowState = {
  name: string;
  type?: WorkflowStateType;
  role?: Role;
};

/** The shapes a status mark can take, in the order work moves through them. */
export type StatusMarkKind = "backlog" | "todo" | "design" | "progress" | "qa" | "done" | "canceled";

/** A state's mark comes from its type and the Role that has the issue there (apps/web/DESIGN.md). */
export function statusMarkKind({ type, role }: Pick<WorkflowState, "type" | "role">): StatusMarkKind {
  switch (type) {
    case "completed":
      return "done";
    case "cancelled":
      return "canceled";
    case "started":
      return role === "designer" ? "design" : role === "qa" ? "qa" : "progress";
    case "unstarted":
      return role ? "todo" : "backlog";
    default:
      return "todo";
  }
}
