import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { MessageCircle, Package, Search } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleShell,
  WholesaleStat,
} from "@/components/wholesale/WholesaleShell";

const forestBtn =
  "inline-flex h-11 items-center justify-center rounded-xl bg-[#FF6A00] px-4 text-sm font-bold text-white shadow-sm hover:bg-[#E85F00]";
const forestOutlineBtn =
  "inline-flex h-11 items-center justify-center rounded-xl border border-[#FF6A00]/30 bg-white px-4 text-sm font-bold text-[#FF6A00] shadow-sm hover:bg-[#FFF4EC]";

const STEPS = [
  {
    title: "Browse depot catalog",
    body: "Find verified wholesale stock in your country — prices and terms stay in chat.",
    icon: Search,
  },
  {
    title: "Open an inquiry",
    body: "Message the supplier to negotiate quantity, pickup, and payment offline.",
    icon: MessageCircle,
  },
  {
    title: "Close in chat",
    body: "Flexa does not record paid deal histories or invent transactions from conversations.",
    icon: Package,
  },
] as const;

export default function WholesaleDeals() {
  const { t } = useTranslation();

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.dealsTitle", { defaultValue: "Deals" })}
        subtitle={t("wholesale.dealsSubtitle", {
          defaultValue: "Chat-only negotiations — no fabricated deal history.",
        })}
      >
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <WholesaleStat
            label={t("wholesale.trackedDeals", { defaultValue: "Tracked deals" })}
            value={0}
          />
          <WholesaleStat
            label={t("wholesale.openInquiries", { defaultValue: "Open chats" })}
            value="—"
          />
        </div>

        <WholesaleEmpty
          title="No tracked deals"
          body="Wholesale deals close in chat. Flexa does not invent paid deal histories from conversations."
          action={
            <>
              <Link href="/wholesale" className={forestBtn}>
                {t("wholesale.browseCatalog", { defaultValue: "Browse catalog" })}
              </Link>
              <Link href="/wholesale/inquiries" className={forestOutlineBtn}>
                {t("wholesale.viewInquiries", { defaultValue: "Buyer inquiries" })}
              </Link>
            </>
          }
        />

        <DealsStepsPanel />
      </WholesaleShell>
    </WholesalePageGate>
  );
}

function DealsStepsPanel() {
  const { t } = useTranslation();
  return (
    <div className="mt-6 rounded-2xl border border-[#FFE0C2] bg-[#FFF4EC]/40 p-4 shadow-sm">
      <p className="text-xs font-bold uppercase tracking-wide text-[#FF6A00]">
        {t("wholesale.howDealsWork", { defaultValue: "How wholesale deals work" })}
      </p>
      <ol className="mt-3 space-y-3">
        {STEPS.map((step, i) => {
          const Icon = step.icon;
          return (
            <li key={step.title} className="flex gap-3 rounded-xl bg-white/80 p-3 shadow-sm">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FFF4EC] text-[#146C43]">
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-[#E85F00]">
                  <span className="mr-1.5 text-[#146C43]">{i + 1}.</span>
                  {step.title}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{step.body}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}