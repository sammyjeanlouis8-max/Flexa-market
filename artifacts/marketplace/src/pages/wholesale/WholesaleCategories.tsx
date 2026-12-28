import { catalogText } from "../../../../../lib/wholesale/catalog";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { ChevronRight, Grid2X2, Package } from "lucide-react";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { WHOLESALE_CATEGORIES } from "@/lib/wholesaleCategories";

export default function WholesaleCategories() {
  const { i18n } = useTranslation();
  const copy = catalogText(i18n.language);
  return (
    <WholesalePageGate>
      <WholesaleShell>
        <section className="px-3 py-4 lg:px-0">
          <h2 className="mb-3 text-xl font-extrabold text-slate-900">{copy("categories")}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[{ slug: "all" }, ...WHOLESALE_CATEGORIES].map(({ slug }) => (
              <Link key={slug} href={slug === "all" ? "/wholesale/search" : `/wholesale/search?category=${encodeURIComponent(slug)}`}
                className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm font-bold text-slate-900"
                data-testid={`wholesale-category-${slug}`}>
                {slug === "all" ? <Grid2X2 size={20} className="text-[#005C40]" /> : <Package size={20} className="text-[#005C40]" />}
                <span className="flex-1">{copy(slug)}</span><ChevronRight size={16} className="text-[#005C40]" />
              </Link>
            ))}
          </div>
        </section>
      </WholesaleShell>
    </WholesalePageGate>
  );
}
