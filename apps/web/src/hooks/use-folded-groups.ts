"use client";

import { useStoredValue } from "@/hooks/use-stored-value";

/**
 * Which groups are folded away, one memory for the whole app: "Done" folded in
 * one team stays folded in the next. A group that starts folded is remembered
 * when it is opened instead.
 */
export function useFoldedGroups() {
  const [stored, store] = useStoredValue("kumo:collapsed-groups");
  const toggled = stored?.split("\n") ?? [];
  return {
    isOpen: (id: string, startsClosed = false) => toggled.includes(id) === startsClosed,
    toggle: (id: string) => store((toggled.includes(id) ? toggled.filter((t) => t !== id) : [...toggled, id]).join("\n")),
  };
}
