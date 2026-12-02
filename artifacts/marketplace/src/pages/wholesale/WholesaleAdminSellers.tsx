import { WholesaleSimplePage } from "@/pages/wholesale/WholesaleSimplePage";

export default function WholesaleAdminSellers() {
  return (
    <WholesaleSimplePage
      titleKey="wholesale.adminSellers"
      title="Admin · sellers"
      requireAuth
      items={[]}
      emptyTitle="No seller queue"
      emptyBody="Verified wholesale sellers from live warehouse review will appear here. Demo seller cards are not shown."
    />
  );
}
