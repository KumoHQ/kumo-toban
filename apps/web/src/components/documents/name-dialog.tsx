"use client";

import { Loader2 } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Asks for the name of something new, or the new name of something. The caller closes it once `onSubmit` has worked. */
export function NameDialog({
  title,
  name = "",
  action,
  onOpenChange,
  onSubmit,
}: {
  title: string;
  name?: string;
  action: string;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => Promise<unknown>;
}) {
  const [value, setValue] = React.useState(name);
  const [isSaving, setIsSaving] = React.useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    await onSubmit(value.trim());
    setIsSaving(false);
  }

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form onSubmit={save} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="document-name">Name</Label>
            <Input id="document-name" value={value} onChange={(e) => setValue(e.target.value)} onFocus={(e) => e.target.select()} required autoFocus />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={isSaving || !value.trim() || value.trim() === name}>
              {isSaving && <Loader2 className="animate-spin" />}
              {action}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
