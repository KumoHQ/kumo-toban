/**
 * Workspace template definitions.
 *
 * Hardcoded presets that define teams and their workflow states.
 * Importable from both backend mutations and frontend components.
 */

import { ROLES, type Role } from "./roles";

// ─── Types ───────────────────────────────────────────────────────────────────

export interface WorkflowStateTemplate {
  name: string;
  color: string;
  type: "unstarted" | "started" | "completed" | "cancelled";
  position: number;
  isDefault: boolean;
  /** Who has an issue in this state (lib/roles.ts). Absent: nobody. */
  role?: Role;
}

export interface TeamTemplate {
  name: string;
  identifier: string;
  workflowStates: WorkflowStateTemplate[];
}

export interface WorkspaceTemplate {
  id: string;
  name: string;
  description: string;
  teams: TeamTemplate[];
}

// ─── Templates ───────────────────────────────────────────────────────────────

export const WORKSPACE_TEMPLATES: WorkspaceTemplate[] = [
  {
    id: "product-development",
    name: "Product Development",
    description:
      "Complete workflow for product, design, development, and QA teams",
    teams: [
      {
        name: "Product Team",
        identifier: "PROD",
        workflowStates: [
          { name: "Open", color: "#6B7280", type: "unstarted", position: 0, isDefault: true, role: "productLead" },
          { name: "To Be Discussed", color: "#3B82F6", type: "started", position: 1, isDefault: false, role: "productLead" },
          { name: "In Planning", color: "#8B5CF6", type: "started", position: 2, isDefault: false, role: "productLead" },
          { name: "Product Review TBD", color: "#F59E0B", type: "started", position: 3, isDefault: false, role: "productLead" },
          { name: "Team Review TBD", color: "#F97316", type: "started", position: 4, isDefault: false, role: "productLead" },
          { name: "Planning Done", color: "#10B981", type: "completed", position: 5, isDefault: false },
          { name: "Hold/Abandoned", color: "#EF4444", type: "cancelled", position: 6, isDefault: false },
        ],
      },
      {
        name: "Design Team",
        identifier: "DES",
        workflowStates: [
          { name: "Ready For Design", color: "#6B7280", type: "unstarted", position: 0, isDefault: true, role: "designer" },
          { name: "In Design", color: "#8B5CF6", type: "started", position: 1, isDefault: false, role: "designer" },
          { name: "Internal Design Review/Feedback TBD", color: "#F59E0B", type: "started", position: 2, isDefault: false, role: "productLead" },
          { name: "Client Review/Feedback TBD", color: "#F97316", type: "started", position: 3, isDefault: false, role: "productLead" },
          { name: "Design Completed", color: "#10B981", type: "completed", position: 4, isDefault: false },
        ],
      },
      {
        name: "Dev Team",
        identifier: "DEV",
        workflowStates: [
          { name: "Ready For Dev", color: "#6B7280", type: "unstarted", position: 0, isDefault: true, role: "developer" },
          { name: "In Dev", color: "#3B82F6", type: "started", position: 1, isDefault: false, role: "developer" },
          { name: "Review/Feedback TBD", color: "#F59E0B", type: "started", position: 2, isDefault: false, role: "productLead" },
          { name: "Testing", color: "#8B5CF6", type: "started", position: 3, isDefault: false, role: "qa" },
          { name: "Dev Complete", color: "#10B981", type: "completed", position: 4, isDefault: false },
        ],
      },
      {
        name: "QA Team",
        identifier: "QA",
        workflowStates: [
          { name: "Ready For Testing", color: "#6B7280", type: "unstarted", position: 0, isDefault: true, role: "qa" },
          { name: "In Internal Testing", color: "#3B82F6", type: "started", position: 1, isDefault: false, role: "qa" },
          { name: "Internal Feedback TBD", color: "#F59E0B", type: "started", position: 2, isDefault: false, role: "developer" },
          { name: "Internal Testing Success", color: "#10B981", type: "started", position: 3, isDefault: false, role: "productLead" },
          { name: "Client Review/Feedback", color: "#F97316", type: "started", position: 4, isDefault: false, role: "productLead" },
          { name: "Deployed On Live", color: "#14B8A6", type: "completed", position: 5, isDefault: false, role: "qa" },
          { name: "Live Feedback TBD", color: "#A855F7", type: "started", position: 6, isDefault: false, role: "developer" },
          { name: "Verified On Live", color: "#22C55E", type: "completed", position: 7, isDefault: false },
        ],
      },
    ],
  },
];

// ─── A New Team ──────────────────────────────────────────────────────────────

/**
 * The states a new Team starts with: work passes through one for each Role that
 * works on its issues. Todo is with the first of them, and a Team without a
 * designer, developer or tester gets In Progress for that one person.
 */
export function workflowFor(roles: readonly Role[]): WorkflowStateTemplate[] {
  const has = (role: Role) => roles.includes(role);
  const first = ROLES.find(has);
  const states: Omit<WorkflowStateTemplate, "position" | "isDefault">[] = [
    { name: "Backlog", color: "#6B7280", type: "unstarted" },
    { name: "Todo", color: "#3B82F6", type: "unstarted", role: first },
  ];
  if (has("designer")) states.push({ name: "In Design", color: "#8B5CF6", type: "started", role: "designer" });
  if (has("developer")) states.push({ name: "In Progress", color: "#F59E0B", type: "started", role: "developer" });
  if (has("qa")) states.push({ name: "In QA", color: "#F97316", type: "started", role: "qa" });
  if (states.length === 2) states.push({ name: "In Progress", color: "#F59E0B", type: "started", role: first });
  states.push(
    { name: "Done", color: "#10B981", type: "completed" },
    { name: "Cancelled", color: "#EF4444", type: "cancelled" },
  );
  return states.map((state, position) => ({ ...state, position, isDefault: position === 0 }));
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function getTemplateById(id: string): WorkspaceTemplate | undefined {
  return WORKSPACE_TEMPLATES.find((t) => t.id === id);
}
