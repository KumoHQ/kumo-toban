import { redirect } from "next/navigation";

/** Where a team's settings were before they moved in with the workspace's. */
export default async function OldTeamSettingsPage({ params }: { params: Promise<{ workspaceSlug: string; teamId: string }> }) {
  const { workspaceSlug, teamId } = await params;
  redirect(`/${workspaceSlug}/settings/teams/${teamId}` as any);
}
