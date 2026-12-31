"use client";

import * as React from "react";
import { authClient } from "@/lib/auth-client";

/** `slug` is its workspace's, on a page that shows several workspaces. */
type IssueRef = { _id: string; identifier: string; slug?: string };

interface KeyboardNavigationContextValue {
  /** The issues on screen, in the order they are shown. Empty where no list is showing. */
  order: IssueRef[];
  /** The last list or board shown, kept so an issue's own page can step through it. */
  lastOrder: IssueRef[];
  setOrder: (order: IssueRef[], lane: number) => void;
}

const KeyboardNavigationContext =
  React.createContext<KeyboardNavigationContextValue>({
    order: [],
    lastOrder: [],
    setOrder: () => {},
  });

export function KeyboardNavigationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  /** Whole-number keys come out of an object lowest first, so top lane first. */
  const [lanes, setLanes] = React.useState<Record<number, IssueRef[]>>({});
  const [lastOrder, setLastOrder] = React.useState<IssueRef[]>([]);

  // Signing out keeps this mounted, and the next person must not step through the last one's list.
  const { data: session } = authClient.useSession();
  const userId = session?.user?.id;
  const [orderOf, setOrderOf] = React.useState(userId);
  if (userId !== orderOf) {
    setOrderOf(userId);
    if (orderOf) setLastOrder([]);
  }

  const order = React.useMemo(() => Object.values(lanes).flat(), [lanes]);
  React.useEffect(() => {
    if (order.length > 0) setLastOrder(order);
  }, [order]);

  const setOrder = React.useCallback((next: IssueRef[], lane: number) => {
    setLanes((prev) => ({ ...prev, [lane]: next }));
  }, []);

  const value = React.useMemo(
    () => ({ order, lastOrder, setOrder }),
    [order, lastOrder, setOrder]
  );

  return (
    <KeyboardNavigationContext.Provider value={value}>
      {children}
    </KeyboardNavigationContext.Provider>
  );
}

export function useKeyboardNavigation() {
  return React.useContext(KeyboardNavigationContext);
}

/**
 * Tells J, K and the arrows on an open issue the order the issues are shown in.
 * Where a page has several boards below each other, `lane` is this one's place.
 */
export function useIssueOrder(issues: { _id: string; identifier: string; workspace?: { slug: string } | null }[], lane = 0) {
  const { setOrder } = useKeyboardNavigation();
  // A string, so a re-render with the same issues does not set the order again.
  const key = issues.map((i) => `${i._id}:${i.identifier}:${i.workspace?.slug ?? ""}`).join();
  React.useEffect(() => {
    setOrder(
      key
        ? key.split(",").map((pair) => {
            const [_id = "", identifier = "", slug] = pair.split(":");
            return { _id, identifier, slug: slug || undefined };
          })
        : [],
      lane,
    );
    return () => setOrder([], lane);
  }, [key, setOrder, lane]);
}

/** Where an issue sits in a list, and the ones on either side of it. */
export function neighbours(order: IssueRef[], issueId: string) {
  const index = order.findIndex((i) => i._id === issueId);
  if (index === -1) return null;
  return { index, count: order.length, previous: order[index - 1], next: order[index + 1] };
}
