"use client";

import { api } from "@kumo-toban/backend/convex/_generated/api";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Loader2, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import * as React from "react";
import { toast } from "sonner";
import { PersonAvatar } from "@/components/issues/crew-strip";
import { PictureField } from "@/components/settings/picture-field";
import { SettingsAction, SettingsHeading } from "@/components/settings/settings-heading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Segmented } from "@/components/ui/segmented";
import { ProfileFields } from "@/extensions/slots";
import { getErrorMessage } from "@/lib/utils";

type User = NonNullable<FunctionReturnType<typeof api.auth.getCurrentUser>>;

const THEMES = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
] as const;

export default function ProfileSettingsPage() {
  const user = useQuery(api.auth.getCurrentUser);
  const getUploadUrl = useMutation(api.users.generateAvatarUploadUrl);
  const saveAvatar = useMutation(api.users.saveAvatar);
  const removeAvatar = useMutation(api.users.removeAvatar);
  const { theme = "system", setTheme } = useTheme();
  if (!user) return null;

  return (
    <div className="grid grid-cols-1 gap-8">
      <SettingsHeading title="Profile" description="How you appear to others, the same in every workspace." />
      <div className="grid gap-6">
        <PictureField
          label="Your picture"
          hasPicture={!!user.avatarUrl}
          getUploadUrl={() => getUploadUrl()}
          onSave={(storageId) => saveAvatar({ storageId })}
          onRemove={() => removeAvatar()}
        >
          <PersonAvatar person={user} solid className="size-14 text-lg" />
        </PictureField>
        <ProfileForm user={user} />
        <ProfileFields user={user} />
      </div>
      <div className="border-y">
        <SettingsAction title="Appearance" description="On this device only.">
          <Segmented label="Appearance" value={theme as "light" | "dark" | "system"} options={THEMES} onChange={setTheme} />
        </SettingsAction>
      </div>
    </div>
  );
}

function ProfileForm({ user }: { user: User }) {
  const updateProfile = useMutation(api.users.updateProfile);
  const [name, setName] = React.useState(user.name ?? "");
  const [isSaving, setIsSaving] = React.useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      await updateProfile({ name: name.trim() });
      toast.success("Profile saved");
    } catch (error) {
      toast.error(getErrorMessage(error, "Failed to save your profile"));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="grid gap-5">
      <div className="grid gap-4 @md:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor="profile-name">Name</Label>
          <Input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} autoComplete="name" />
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor="profile-email">Email</Label>
          <Input id="profile-email" value={user.email} readOnly aria-describedby="profile-email-note" className="bg-muted text-muted-foreground" />
          <p id="profile-email-note" className="text-xs text-muted-foreground">
            It cannot be changed.
          </p>
        </div>
      </div>
      <Button type="submit" disabled={isSaving || !name.trim() || name.trim() === (user.name ?? "")} className="justify-self-start">
        {isSaving && <Loader2 className="animate-spin" />}
        Save changes
      </Button>
    </form>
  );
}
