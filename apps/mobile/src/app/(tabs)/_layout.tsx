import { AppTabs } from "@/components/app-tabs";
import { usePush } from "@/lib/use-push";

export default function TabsLayout() {
  // Here, not in the root layout, so a tapped push opens once the tabs exist.
  usePush();
  return <AppTabs />;
}
