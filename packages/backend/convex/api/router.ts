/**
 * Unified API router for Convex HTTP actions.
 *
 * Convex httpRouter uses exact string matching for `path` routes,
 * so path parameters like {workspaceId} are treated as literals.
 * This router uses `pathPrefix` matching and dispatches to the
 * appropriate handler based on parsed URL path segments.
 *
 * URL pattern: /api/v1/workspaces/{workspaceId}/{resource}/{resourceId}/{subResource}
 * Path parts:  0:api  1:v1  2:workspaces  3:{wid}  4:{resource}  5:{rid}  6:{sub}
 */

import { httpAction } from "../_generated/server";
import { corsPreflightResponse, errorResponse } from "./helpers";

import { listIssues, createIssue, getIssue, updateIssue, deleteIssue } from "./issues";
import { listProjects, createProject, getProject, updateProject } from "./projects";
import { listTeams, getTeam } from "./teams";
import { listLabels, createLabel } from "./labels";
import { listMembers } from "./members";
import { updateTestRun, reportTestRunStep, getUploadUrl } from "./testRuns";

function parsePath(url: URL) {
  const parts = url.pathname.split("/").filter(Boolean);
  return {
    resource: parts[4],    // issues, projects, teams, labels, members, test-runs, storage
    resourceId: parts[5],  // specific resource ID
    subResource: parts[6], // e.g. "steps" for test-runs/{id}/steps
  };
}

// ─── GET Router ─────────────────────────────────────────────────────────────

export const apiGet = httpAction(async (ctx, request) => {
  const { resource, resourceId } = parsePath(new URL(request.url));

  switch (resource) {
    case "issues":
      return resourceId ? getIssue(ctx, request) : listIssues(ctx, request);
    case "projects":
      return resourceId ? getProject(ctx, request) : listProjects(ctx, request);
    case "teams":
      return resourceId ? getTeam(ctx, request) : listTeams(ctx, request);
    case "labels":
      return listLabels(ctx, request);
    case "members":
      return listMembers(ctx, request);
    default:
      return errorResponse("NOT_FOUND", `Unknown resource: ${resource}`, 404);
  }
});

// ─── POST Router ────────────────────────────────────────────────────────────

export const apiPost = httpAction(async (ctx, request) => {
  const { resource, resourceId, subResource } = parsePath(new URL(request.url));

  switch (resource) {
    case "issues":
      return createIssue(ctx, request);
    case "projects":
      return createProject(ctx, request);
    case "labels":
      return createLabel(ctx, request);
    case "test-runs":
      if (resourceId && subResource === "steps") {
        return reportTestRunStep(ctx, request);
      }
      return errorResponse("NOT_FOUND", "Not found", 404);
    case "storage":
      if (resourceId === "upload-url") {
        return getUploadUrl(ctx, request);
      }
      return errorResponse("NOT_FOUND", "Not found", 404);
    default:
      return errorResponse("NOT_FOUND", `Unknown resource: ${resource}`, 404);
  }
});

// ─── PATCH Router ───────────────────────────────────────────────────────────

export const apiPatch = httpAction(async (ctx, request) => {
  const { resource, resourceId } = parsePath(new URL(request.url));

  if (!resourceId) {
    return errorResponse("BAD_REQUEST", "Resource ID required for PATCH", 400);
  }

  switch (resource) {
    case "issues":
      return updateIssue(ctx, request);
    case "projects":
      return updateProject(ctx, request);
    case "test-runs":
      return updateTestRun(ctx, request);
    default:
      return errorResponse("NOT_FOUND", `Unknown resource: ${resource}`, 404);
  }
});

// ─── DELETE Router ──────────────────────────────────────────────────────────

export const apiDelete = httpAction(async (ctx, request) => {
  const { resource, resourceId } = parsePath(new URL(request.url));

  if (!resourceId) {
    return errorResponse("BAD_REQUEST", "Resource ID required for DELETE", 400);
  }

  switch (resource) {
    case "issues":
      return deleteIssue(ctx, request);
    default:
      return errorResponse("NOT_FOUND", `Unknown resource: ${resource}`, 404);
  }
});

// ─── OPTIONS Router (CORS preflight) ────────────────────────────────────────

export const apiOptions = httpAction(async () => {
  return corsPreflightResponse();
});
