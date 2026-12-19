import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { BeautyCategory } from "@/lib/beautyApi";

type Draft = Partial<BeautyCategory>;
type Props = {
  rows: BeautyCategory[];
  save: (values: Draft[]) => Promise<BeautyCategory[]>;
  reload: () => Promise<void>;
};

export default function CatalogCategories({rows, save, reload}: Props) {
  const { i18n } = useTranslation();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const lang = i18n.language?.slice(0,2);
  const title = (c: BeautyCategory) =>
    (lang === "ht" ? c.nameHt : lang === "es" ? c.nameEs : lang === "fr" ? c.nameFr : c.nameEn) || c.nameEn;
  const fields = [["nameEn","English"],["nameFr","Français"],["nameHt","Kreyòl"],["nameEs","Español"]] as const;
  function open(value: Draft) {
    setError("");
    setDraft(value);
  }
  async function submit() {
    if (!draft || busy) return;
    const slug = draft.slug?.trim();
    if (!slug || !draft.nameEn?.trim() || rows.some(c => c.id !== draft.id && c.slug === slug)) {
      setError("Vérifiez le nom et l’identifiant unique.");
      return;
    }
    if (draft.id && draft.isActive === false && rows.find(c=>c.id === draft.id)?.isActive &&
      !window.confirm("Masquer cette catégorie du catalogue ? Les articles existants seront conservés.")) return;
    setBusy(true);
    setError("");
    try {
      const result = await save([{...draft,slug,nameEn:draft.nameEn.trim()}]);
      if (!result.length) throw new Error("Aucune catégorie enregistrée.");
      setDraft(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible.");
    } finally { setBusy(false); }
  }
  return <section className="space-y-3">
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {draft ? <form className="rounded-xl border bg-card p-4" onSubmit={e=>{e.preventDefault();void submit();}}>
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
        {fields.map(([key,label])=><label key={key}>{label}
          <input className="block w-full rounded-lg border bg-background p-2" maxLength={120}
            required={key==="nameEn"} value={draft[key]??""} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>
        </label>)}
        <label>Identifiant
          <input className="block w-full rounded-lg border bg-background p-2" required readOnly={!!draft.id}
            pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={80} value={draft.slug??""} placeholder="ex. soin-visage"
            onChange={e=>setDraft({...draft,slug:e.target.value})}/>
        </label>
        <label>Ordre
          <input type="number" min={0} max={99999} className="block w-full rounded-lg border bg-background p-2"
            value={draft.sortOrder??0} onChange={e=>setDraft({...draft,sortOrder:Number(e.target.value)})}/>
        </label>
        <label><input type="checkbox" checked={draft.isActive!==false}
          onChange={e=>setDraft({...draft,isActive:e.target.checked})}/> Visible</label>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={()=>setDraft(null)}>Annuler</button>
          <button className="rounded-lg bg-emerald-800 p-3 text-white">{busy?"…":"Enregistrer"}</button>
        </div>
      </fieldset>
    </form> : <>
      <div className="flex flex-wrap gap-2">
        <input type="search" aria-label="Rechercher" placeholder="Rechercher" value={query} onChange={e=>setQuery(e.target.value)} className="min-w-0 flex-1 rounded-lg border bg-background px-3"/>
        <button type="button" className="rounded-lg bg-emerald-800 p-3 text-white" onClick={()=>open({kind:"service",isActive:true})}>+ Ajouter</button>
      </div>
      {rows.filter(c=>[c.slug,...fields.map(([k])=>c[k])].join(" ").toLowerCase().includes(query.trim().toLowerCase())).map(c=>
        <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-xl border p-3">
          <div className="min-w-0 flex-1 break-words"><b>{title(c)}</b><p className="text-xs">{c.slug} · {c.isActive===false?"Inactive":"Active"}</p></div>
          {!c.parentId && <button type="button" className="p-2" onClick={()=>open({parentId:c.id,kind:"service",isActive:true})}>+ Sous-catégorie</button>}
          <button type="button" className="rounded-lg border p-2" onClick={()=>open({...c})}>Modifier</button>
        </div>)}
      {!rows.length && <p>Aucune catégorie.</p>}
    </>}
  </section>;
}
