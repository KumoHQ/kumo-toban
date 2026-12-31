"use client";

import { Check, Copy } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** A value to take away: an invite link, a new API key. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const [isCopied, setIsCopied] = React.useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setIsCopied(true);
    } catch {
      toast.error("Failed to copy. Select the text and copy it yourself.");
    }
  }

  return (
    <div className="flex gap-2">
      <Input readOnly value={value} aria-label={label} onFocus={(e) => e.target.select()} className="font-mono text-xs" />
      <Button type="button" onClick={copy} className="shrink-0">
        {isCopied ? <Check /> : <Copy />}
        <span aria-live="polite">{isCopied ? "Copied" : "Copy"}</span>
      </Button>
    </div>
  );
}
