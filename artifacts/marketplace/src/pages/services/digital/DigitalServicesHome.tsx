import { useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { Loader2, Sparkles } from "lucide-react";
import { ServicesShell } from "@/components/services/ServicesShell";
import {serviceCopy,phase,phases,ServiceGallery} from "@/components/services/ServiceGallery";
import { useAuth } from "@/contexts/auth";

type Listing = {
  id: number;
  title: string;
  description?: string;
  category?: string;
  coverImage?:string; gallery?:string[]; sellerName?:string; status?:string; startingPriceCents?:number; startingCurrency?:string;deliveryDays?:number;reviewCount?:number;avgRating?:number;
  country?: string;
};

export default function DigitalServicesHome() {
  const { t,i18n } = useTranslation();
  const copy=serviceCopy(i18n.language);
  const [mine,setMine]=useState(false);
  const [filter,setFilter]=useState<typeof phases[number]>("all");
  const [error,setError]=useState(false);
  const { token } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(new URLSearchParams(window.location.search).get("q")||"");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    const qs=new URLSearchParams({q:q.trim(),limit:"40"});
    if(mine&&token)qs.set("mine","1");
    fetch(`/api/services/digital/listings?${qs}`,{headers:token?{Authorization:`Bearer ${token}`}:{}})
      .then((r) => {if(!r.ok)throw Error();return r.json()})
      .then((data) => {
        const list = Array.isArray(data.listings) ? data.listings : Array.isArray(data) ? data : [];
        if (!cancelled) setListings(list);
      })
      .catch(() => {
        if (!cancelled){setError(true);setListings([])}
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [q,mine,token]);
  const visible=listings.filter(s=>!mine||filter==="all"||phase(s)===filter);

  return (
    <ServicesShell><div className="mx-auto max-w-5xl space-y-5 px-4 py-6" data-testid="digital-services-home">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-[hsl(220,45%,42%)]">
            {t("services.digitalServices", { defaultValue: "Digital Services" })}
          </p>
          <h1 className="mt-1 text-2xl font-black tracking-tight">
            {t("services.digitalMarketplace", { defaultValue: "Freelance marketplace" })}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("services.checkoutDisabledBanner", {
              defaultValue: "Browsing and listing are available. Paid checkout stays disabled until Apple App Store and Google Play payment requirements are verified.",
            })}
          </p>
        </div>
        {token && (
          <Link
            href="/services/digital/sell"
            className="shrink-0 rounded-full bg-[hsl(220,45%,42%)] px-3 py-2 text-xs font-bold text-white"
          >
            {t("services.createGig", { defaultValue: "Create gig" })}
          </Link>
        )}
      </div>

      {token&&<div className="flex flex-wrap gap-2">
      <button aria-pressed={mine} onClick={()=>setMine(!mine)} className="rounded-xl border bg-white p-3 font-bold text-green-800 aria-pressed:bg-green-700 aria-pressed:text-white">{copy.mine}</button>
      {mine&&phases.map(key=><button key={key} aria-pressed={filter===key} className="rounded-xl border p-3 text-sm font-bold aria-pressed:bg-green-700 aria-pressed:text-white" onClick={()=>setFilter(key)}>{copy[key]}</button>)}
      </div>}
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("services.searchDigital", { defaultValue: "Search digital services…" })}
        className="w-full rounded-xl border border-border bg-card px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[hsl(220,45%,70%)]"
      />

      <Link href="/services" className="text-xs font-semibold text-[hsl(152,45%,36%)]">
        ← {t("services.localServices", { defaultValue: "Local Services" })}
      </Link>

      {error?<p role="alert">{t("services.loadError")}</p>:loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : !visible.length ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center">
          <Sparkles className="mx-auto h-6 w-6 text-muted-foreground" />
          <p className="mt-2 text-sm text-muted-foreground">
            {t("services.noDigitalListings", { defaultValue: "No digital services published yet." })}
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((item) => (
            <li key={item.id} className="rounded-2xl border bg-white p-3 text-zinc-950">
             {mine?<ServiceGallery items={[item.coverImage,...item.gallery??[]]} title={item.title}/>:item.coverImage?<img src={item.coverImage} alt="" loading="lazy" className="aspect-video w-full rounded-xl object-cover"/>:null}
              <Link
                href={`/services/digital/${item.id}`}
                className="block py-3"
              >
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {item.category || t("services.digitalServices", { defaultValue: "Digital" })}
                </p>
                <h2 className="mt-1 text-base font-bold">{item.title}</h2>
                <div className="my-2 text-sm">{item.sellerName} {item.reviewCount?"★ "+item.avgRating+" ("+item.reviewCount+")":""}</div>
                {item.startingPriceCents!=null&&<strong className="text-green-800">{new Intl.NumberFormat(i18n.language,{style:"currency",currency:/^[a-z]{3}$/i.test(item.startingCurrency||"")?item.startingCurrency:"USD"}).format(item.startingPriceCents/100)}</strong>}
                {item.deliveryDays? " · "+item.deliveryDays+" "+t("services.days",{defaultValue:"days"}):null}
                {mine&&<p className="mt-2 font-bold text-green-800">{copy[phase(item)]} · {copy.preview} →</p>}
                {item.description && (
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div></ServicesShell>
  );
}
