import { TabStack } from "@/components/tab-stack";

// A link that launches the app opens its issue over the Inbox list, not alone.
export const unstable_settings = { anchor: "index" };

export default function InboxLayout() {
  return <TabStack title="Inbox" />;
}
