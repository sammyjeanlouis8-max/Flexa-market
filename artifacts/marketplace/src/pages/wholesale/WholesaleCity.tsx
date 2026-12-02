import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleCity() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.cityTitle"
      subtitleKey="wholesale.citySubtitle"
      requireAuth={false}
      items={[]}
      emptyTitle="No depots in this city yet"
      emptyBody="City pages only list verified warehouses and live products from the catalog API."
    />
  );
}
