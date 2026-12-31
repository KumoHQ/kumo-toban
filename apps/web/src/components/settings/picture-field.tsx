"use client";

import type { Id } from "@kumo-toban/backend/convex/_generated/dataModel";
import { Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getErrorMessage } from "@/lib/utils";

const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** Uploads and removes a picture as soon as it is chosen. `children` is the picture as it is now. */
export function PictureField({
  label,
  hasPicture,
  getUploadUrl,
  onSave,
  onRemove,
  children,
}: {
  label: string;
  hasPicture: boolean;
  getUploadUrl: () => Promise<string>;
  onSave: (storageId: Id<"_storage">) => Promise<unknown>;
  onRemove: () => Promise<unknown>;
  children: React.ReactNode;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const noteId = React.useId();
  const [isBusy, setIsBusy] = React.useState(false);

  async function run(change: () => Promise<unknown>, failure: string) {
    setIsBusy(true);
    try {
      await change();
    } catch (error) {
      toast.error(getErrorMessage(error, failure));
    } finally {
      setIsBusy(false);
    }
  }

  function choose(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!TYPES.includes(file.type)) return toast.error("Choose a JPG, PNG, WebP or GIF picture");
    if (file.size > MAX_BYTES) return toast.error("Choose a picture smaller than 5 MB");
    run(async () => {
      const response = await fetch(await getUploadUrl(), { method: "POST", headers: { "Content-Type": file.type }, body: file });
      if (!response.ok) throw new Error("The upload failed");
      const { storageId } = await response.json();
      await onSave(storageId);
    }, "Failed to upload the picture");
  }

  return (
    <div role="group" aria-label={label} className="flex items-center gap-4">
      {children}
      <div className="grid gap-2">
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" disabled={isBusy} aria-describedby={noteId} onClick={() => inputRef.current?.click()}>
            {isBusy && <Loader2 className="animate-spin" />}
            {hasPicture ? "Change picture" : "Upload a picture"}
          </Button>
          {hasPicture && (
            <Button type="button" variant="ghost" size="sm" disabled={isBusy} onClick={() => run(onRemove, "Failed to remove the picture")}>
              Remove
            </Button>
          )}
        </div>
        <p id={noteId} className="text-xs text-muted-foreground">
          JPG, PNG, WebP or GIF, up to 5 MB.
        </p>
      </div>
      <input ref={inputRef} type="file" accept={TYPES.join(",")} aria-label={label} className="hidden" onChange={choose} />
    </div>
  );
}
