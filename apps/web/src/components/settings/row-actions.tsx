import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The edit and delete buttons at the end of a settings row. */
export function RowActions({ name, onEdit, onDelete }: { name: string; onEdit: () => void; onDelete?: () => void }) {
  return (
    <span className="flex shrink-0">
      <Button variant="ghost" size="icon-sm" aria-label={`Edit ${name}`} title="Edit" onClick={onEdit}>
        <Pencil />
      </Button>
      {onDelete && (
        <Button variant="ghost" size="icon-sm" aria-label={`Delete ${name}`} title="Delete" onClick={onDelete}>
          <Trash2 />
        </Button>
      )}
    </span>
  );
}
