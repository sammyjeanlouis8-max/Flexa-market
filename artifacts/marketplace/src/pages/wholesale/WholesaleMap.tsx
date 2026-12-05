import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleMap() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.mapTitle"
      subtitleKey="wholesale.mapSubtitle"
      requireAuth={false}
      items={[]}
      emptyTitle="Map data loading from live depots"
      emptyBody="Depot counts come from verified warehouses in your country — never hardcoded totals."
    />
  );
}
