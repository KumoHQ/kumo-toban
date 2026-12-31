/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as activities from "../activities.js";
import type * as analytics from "../analytics.js";
import type * as api_helpers from "../api/helpers.js";
import type * as api_internal from "../api/internal.js";
import type * as api_issues from "../api/issues.js";
import type * as api_labels from "../api/labels.js";
import type * as api_members from "../api/members.js";
import type * as api_projects from "../api/projects.js";
import type * as api_router from "../api/router.js";
import type * as api_teams from "../api/teams.js";
import type * as api_testRuns from "../api/testRuns.js";
import type * as apiKeys from "../apiKeys.js";
import type * as attachments from "../attachments.js";
import type * as auth from "../auth.js";
import type * as checklists from "../checklists.js";
import type * as clientUpdateGenerator from "../clientUpdateGenerator.js";
import type * as clientUpdates from "../clientUpdates.js";
import type * as comments from "../comments.js";
import type * as crons from "../crons.js";
import type * as cycles from "../cycles.js";
import type * as documentActions from "../documentActions.js";
import type * as documentFolders from "../documentFolders.js";
import type * as documents from "../documents.js";
import type * as environments from "../environments.js";
import type * as extensions_comments from "../extensions/comments.js";
import type * as extensions_crons from "../extensions/crons.js";
import type * as extensions_http from "../extensions/http.js";
import type * as extensions_mcp from "../extensions/mcp.js";
import type * as extensions_roles from "../extensions/roles.js";
import type * as extensions_scopes from "../extensions/scopes.js";
import type * as extensions_tables from "../extensions/tables.js";
import type * as githubActions from "../githubActions.js";
import type * as githubRepositories from "../githubRepositories.js";
import type * as githubTokens from "../githubTokens.js";
import type * as healthCheck from "../healthCheck.js";
import type * as hostAddresses from "../hostAddresses.js";
import type * as http from "../http.js";
import type * as invitations from "../invitations.js";
import type * as issueAgent from "../issueAgent.js";
import type * as issueChat from "../issueChat.js";
import type * as issueChatQueries from "../issueChatQueries.js";
import type * as issueRelations from "../issueRelations.js";
import type * as issueSubscriptions from "../issueSubscriptions.js";
import type * as issueTemplates from "../issueTemplates.js";
import type * as issues from "../issues.js";
import type * as labels from "../labels.js";
import type * as lib_appConsent from "../lib/appConsent.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_chatThread from "../lib/chatThread.js";
import type * as lib_commentMedia from "../lib/commentMedia.js";
import type * as lib_crew from "../lib/crew.js";
import type * as lib_dates from "../lib/dates.js";
import type * as lib_deleteIssue from "../lib/deleteIssue.js";
import type * as lib_discordMarkdown from "../lib/discordMarkdown.js";
import type * as lib_email from "../lib/email.js";
import type * as lib_emailHtml from "../lib/emailHtml.js";
import type * as lib_googleDrive from "../lib/googleDrive.js";
import type * as lib_handoff from "../lib/handoff.js";
import type * as lib_identifier from "../lib/identifier.js";
import type * as lib_issueContext from "../lib/issueContext.js";
import type * as lib_issueHistory from "../lib/issueHistory.js";
import type * as lib_issuePointers from "../lib/issuePointers.js";
import type * as lib_issueReads from "../lib/issueReads.js";
import type * as lib_llm from "../lib/llm.js";
import type * as lib_markdown from "../lib/markdown.js";
import type * as lib_mentions from "../lib/mentions.js";
import type * as lib_milestones from "../lib/milestones.js";
import type * as lib_myIssues from "../lib/myIssues.js";
import type * as lib_notificationText from "../lib/notificationText.js";
import type * as lib_pastStates from "../lib/pastStates.js";
import type * as lib_permissions from "../lib/permissions.js";
import type * as lib_platformRoles from "../lib/platformRoles.js";
import type * as lib_pushMessage from "../lib/pushMessage.js";
import type * as lib_richTextClasses from "../lib/richTextClasses.js";
import type * as lib_roles from "../lib/roles.js";
import type * as lib_sanitizeHtml from "../lib/sanitizeHtml.js";
import type * as lib_signInProblem from "../lib/signInProblem.js";
import type * as lib_snippet from "../lib/snippet.js";
import type * as lib_statusMark from "../lib/statusMark.js";
import type * as lib_tokens from "../lib/tokens.js";
import type * as lib_uploads from "../lib/uploads.js";
import type * as lib_visibility from "../lib/visibility.js";
import type * as lib_workspaceTemplates from "../lib/workspaceTemplates.js";
import type * as mcp_errors from "../mcp/errors.js";
import type * as mcp_executor from "../mcp/executor.js";
import type * as mcp_handler from "../mcp/handler.js";
import type * as mcp_tools from "../mcp/tools.js";
import type * as members from "../members.js";
import type * as notifications from "../notifications.js";
import type * as privateData from "../privateData.js";
import type * as projectUpdates from "../projectUpdates.js";
import type * as projects from "../projects.js";
import type * as push from "../push.js";
import type * as rag from "../rag.js";
import type * as search from "../search.js";
import type * as slackTokens from "../slackTokens.js";
import type * as smtp from "../smtp.js";
import type * as teams from "../teams.js";
import type * as testRuns from "../testRuns.js";
import type * as uploadLinks from "../uploadLinks.js";
import type * as users from "../users.js";
import type * as views from "../views.js";
import type * as workflows from "../workflows.js";
import type * as workspaceAgent from "../workspaceAgent.js";
import type * as workspaceChat from "../workspaceChat.js";
import type * as workspaceChatActions from "../workspaceChatActions.js";
import type * as workspaceChatQueries from "../workspaceChatQueries.js";
import type * as workspaces from "../workspaces.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  activities: typeof activities;
  analytics: typeof analytics;
  "api/helpers": typeof api_helpers;
  "api/internal": typeof api_internal;
  "api/issues": typeof api_issues;
  "api/labels": typeof api_labels;
  "api/members": typeof api_members;
  "api/projects": typeof api_projects;
  "api/router": typeof api_router;
  "api/teams": typeof api_teams;
  "api/testRuns": typeof api_testRuns;
  apiKeys: typeof apiKeys;
  attachments: typeof attachments;
  auth: typeof auth;
  checklists: typeof checklists;
  clientUpdateGenerator: typeof clientUpdateGenerator;
  clientUpdates: typeof clientUpdates;
  comments: typeof comments;
  crons: typeof crons;
  cycles: typeof cycles;
  documentActions: typeof documentActions;
  documentFolders: typeof documentFolders;
  documents: typeof documents;
  environments: typeof environments;
  "extensions/comments": typeof extensions_comments;
  "extensions/crons": typeof extensions_crons;
  "extensions/http": typeof extensions_http;
  "extensions/mcp": typeof extensions_mcp;
  "extensions/roles": typeof extensions_roles;
  "extensions/scopes": typeof extensions_scopes;
  "extensions/tables": typeof extensions_tables;
  githubActions: typeof githubActions;
  githubRepositories: typeof githubRepositories;
  githubTokens: typeof githubTokens;
  healthCheck: typeof healthCheck;
  hostAddresses: typeof hostAddresses;
  http: typeof http;
  invitations: typeof invitations;
  issueAgent: typeof issueAgent;
  issueChat: typeof issueChat;
  issueChatQueries: typeof issueChatQueries;
  issueRelations: typeof issueRelations;
  issueSubscriptions: typeof issueSubscriptions;
  issueTemplates: typeof issueTemplates;
  issues: typeof issues;
  labels: typeof labels;
  "lib/appConsent": typeof lib_appConsent;
  "lib/auth": typeof lib_auth;
  "lib/chatThread": typeof lib_chatThread;
  "lib/commentMedia": typeof lib_commentMedia;
  "lib/crew": typeof lib_crew;
  "lib/dates": typeof lib_dates;
  "lib/deleteIssue": typeof lib_deleteIssue;
  "lib/discordMarkdown": typeof lib_discordMarkdown;
  "lib/email": typeof lib_email;
  "lib/emailHtml": typeof lib_emailHtml;
  "lib/googleDrive": typeof lib_googleDrive;
  "lib/handoff": typeof lib_handoff;
  "lib/identifier": typeof lib_identifier;
  "lib/issueContext": typeof lib_issueContext;
  "lib/issueHistory": typeof lib_issueHistory;
  "lib/issuePointers": typeof lib_issuePointers;
  "lib/issueReads": typeof lib_issueReads;
  "lib/llm": typeof lib_llm;
  "lib/markdown": typeof lib_markdown;
  "lib/mentions": typeof lib_mentions;
  "lib/milestones": typeof lib_milestones;
  "lib/myIssues": typeof lib_myIssues;
  "lib/notificationText": typeof lib_notificationText;
  "lib/pastStates": typeof lib_pastStates;
  "lib/permissions": typeof lib_permissions;
  "lib/platformRoles": typeof lib_platformRoles;
  "lib/pushMessage": typeof lib_pushMessage;
  "lib/richTextClasses": typeof lib_richTextClasses;
  "lib/roles": typeof lib_roles;
  "lib/sanitizeHtml": typeof lib_sanitizeHtml;
  "lib/signInProblem": typeof lib_signInProblem;
  "lib/snippet": typeof lib_snippet;
  "lib/statusMark": typeof lib_statusMark;
  "lib/tokens": typeof lib_tokens;
  "lib/uploads": typeof lib_uploads;
  "lib/visibility": typeof lib_visibility;
  "lib/workspaceTemplates": typeof lib_workspaceTemplates;
  "mcp/errors": typeof mcp_errors;
  "mcp/executor": typeof mcp_executor;
  "mcp/handler": typeof mcp_handler;
  "mcp/tools": typeof mcp_tools;
  members: typeof members;
  notifications: typeof notifications;
  privateData: typeof privateData;
  projectUpdates: typeof projectUpdates;
  projects: typeof projects;
  push: typeof push;
  rag: typeof rag;
  search: typeof search;
  slackTokens: typeof slackTokens;
  smtp: typeof smtp;
  teams: typeof teams;
  testRuns: typeof testRuns;
  uploadLinks: typeof uploadLinks;
  users: typeof users;
  views: typeof views;
  workflows: typeof workflows;
  workspaceAgent: typeof workspaceAgent;
  workspaceChat: typeof workspaceChat;
  workspaceChatActions: typeof workspaceChatActions;
  workspaceChatQueries: typeof workspaceChatQueries;
  workspaces: typeof workspaces;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
  agent: import("@convex-dev/agent/_generated/component.js").ComponentApi<"agent">;
  rag: import("@convex-dev/rag/_generated/component.js").ComponentApi<"rag">;
  resend: import("@convex-dev/resend/_generated/component.js").ComponentApi<"resend">;
};
