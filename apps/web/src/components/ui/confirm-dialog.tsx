"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Asks before something is deleted, or gone in another way that `action` names. It stays open while `onConfirm` runs, and the caller closes it. */
export function ConfirmDialog({
  title,
  description,
  action = "Delete",
  open,
  onOpenChange,
  onConfirm,
}: {
  title: string;
  description: string;
  action?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<unknown>;
}) {
  const [isBusy, setIsBusy] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={isBusy}
            onClick={async () => {
              setIsBusy(true);
              await onConfirm();
              setIsBusy(false);
            }}
          >
            {action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A button that asks before it does something. In a row that opens on a click, neither the button nor the question opens it. */
export function ConfirmButton({
  title,
  description,
  action,
  onConfirm,
  ...button
}: Omit<React.ComponentProps<typeof Button>, "onClick" | "title"> & {
  title: string;
  description: string;
  action?: string;
  onConfirm: () => Promise<unknown>;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  return (
    <span className="contents" onClick={(e) => e.stopPropagation()}>
      <Button {...button} onClick={() => setIsOpen(true)} />
      <ConfirmDialog
        title={title}
        description={description}
        action={action}
        open={isOpen}
        onOpenChange={setIsOpen}
        onConfirm={async () => {
          await onConfirm();
          setIsOpen(false);
        }}
      />
    </span>
  );
}
