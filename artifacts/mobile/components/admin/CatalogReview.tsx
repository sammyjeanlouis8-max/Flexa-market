import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { apiRequest } from "@/lib/request";
import { Blank, ControlSheet, SearchField, TileIcon, useControlUI } from "./ControlUI";

export type CatalogModule = "wholesale" | "restaurant" | "beauty" | "services" | "autoparts";
type CatalogItem = {
  entityTable: string; entityId: number; title: string; country: string | null;
  status: string; rejectionReason?: string | null; coverImage?: string | null; description?: string | null;
};
type Action = "reject" | "delete" | "approve";
const strings = {
  en: { approve: "Approve", approvalHint: "Publish this reviewed digital service again?", local: "Local", digital: "Digital", title: "Catalog moderation", reject: "Reject", delete: "Delete", reason: "Reason (required)", confirm: "Confirm", cancel: "Cancel", all: "All", pending: "Under review", approved: "Approved", rejected: "Rejected", search: "Find an item", empty: "No items", retry: "Retry", limit: "Showing up to 200 items. Filter by status.", rejectionHint: "This item will no longer be visible to buyers.", deletionHint: "Remove this item from the catalog?", success: "Catalog updated" },
  fr: { approve: "Approuver", approvalHint: "Publier à nouveau ce service numérique vérifié ?", local: "Local", digital: "Numérique", title: "Modération du catalogue", reject: "Rejeter", delete: "Supprimer", reason: "Motif (obligatoire)", confirm: "Confirmer", cancel: "Annuler", all: "Tous", pending: "En examen", approved: "Approuvés", rejected: "Rejetés", search: "Rechercher un article", empty: "Aucun article", retry: "Réessayer", limit: "Jusqu’à 200 articles. Filtrez par statut.", rejectionHint: "Cet article ne sera plus visible aux acheteurs.", deletionHint: "Retirer cet article du catalogue ?", success: "Catalogue mis à jour" },
  ht: { approve: "Apwouve", approvalHint: "Repibliye sèvis dijital sa a apre revizyon?", local: "Lokal", digital: "Dijital", title: "Kontwòl katalòg", reject: "Rejte", delete: "Efase", reason: "Rezon (obligatwa)", confirm: "Konfime", cancel: "Anile", all: "Tout", pending: "An revizyon", approved: "Apwouve", rejected: "Rejte", search: "Chèche yon atik", empty: "Pa gen atik", retry: "Eseye ankò", limit: "Jiska 200 atik. Filtre selon estati.", rejectionHint: "Achtè yo p ap wè atik sa a ankò.", deletionHint: "Retire atik sa a nan katalòg la?", success: "Katalòg la ajou" },
  es: { approve: "Aprobar", approvalHint: "¿Volver a publicar este servicio digital revisado?", local: "Local", digital: "Digital", title: "Moderación del catálogo", reject: "Rechazar", delete: "Eliminar", reason: "Motivo (obligatorio)", confirm: "Confirmar", cancel: "Cancelar", all: "Todos", pending: "En revisión", approved: "Aprobados", rejected: "Rechazados", search: "Buscar un artículo", empty: "No hay artículos", retry: "Reintentar", limit: "Hasta 200 artículos. Filtra por estado.", rejectionHint: "Este artículo dejará de estar visible para los compradores.", deletionHint: "¿Retirar este artículo del catálogo?", success: "Catálogo actualizado" },
};
function useCopy() {
  const { lang } = useLanguage();
  return strings[lang as keyof typeof strings] || strings.en;
}

export function CatalogReviewActions({ module, entityTable, entityId, status, country, onChanged }: {
  module: CatalogModule; entityTable: string; entityId: number; status?: string | null;
  country?: string | null; onChanged: () => void;
}) {
  const { token } = useAuth();
  const ui = useControlUI();
  const copy = useCopy();
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const locked = useRef(false);
  function choose(next: Action) { setAction(next); setReason(""); setError(null); }
  async function confirm() {
    if (!token || !action || !reason.trim() || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError(null);
    try {
      await apiRequest(`/admin/module-reviews/${module}/${encodeURIComponent(entityTable)}/${entityId}/${action}`, {
        token, method: "POST", body: { reason: reason.trim(), country: country || undefined },
      });
      setAction(null);
      setReason("");
      onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally { locked.current = false; setBusy(false); }
  }
  if (!token) return null;
  return <View style={styles.actions}>
    <View style={styles.row}>
      {entityTable === "digital_service_listings" && status === "rejected" && <Pressable accessibilityRole="button" disabled={busy} onPress={() => choose("approve")} style={[styles.btn, {borderColor: ui.green}]} testID={`catalog-approve-${entityTable}-${entityId}`}>
        <Text style={{color: ui.green, fontWeight:"800"}}>{copy.approve}</Text>
      </Pressable>}
      <Pressable accessibilityRole="button" disabled={busy || status === "rejected"} onPress={() => choose("reject")}
        style={[styles.btn, { borderColor: ui.danger, opacity: busy || status === "rejected" ? 0.45 : 1 }]} testID={`catalog-reject-${entityTable}-${entityId}`}>
        <Text style={{ color: ui.danger, fontWeight: "800" }}>{copy.reject}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={() => choose("delete")}
        style={[styles.btn, { borderColor: ui.danger }]} testID={`catalog-delete-${entityTable}-${entityId}`}>
        <Feather name="trash-2" color={ui.danger} size={16} />
        <Text style={{ color: ui.danger, fontWeight: "800" }}>{copy.delete}</Text>
      </Pressable>
    </View>
    {action && <View style={[styles.editor, { borderColor: ui.border, backgroundColor: ui.chip }]}>
      <Text style={{ color: ui.text, fontWeight: "700" }}>{action === "approve" ? copy.approvalHint : action === "reject" ? copy.rejectionHint : copy.deletionHint}</Text>
      <TextInput value={reason} onChangeText={setReason} maxLength={2000} multiline editable={!busy} accessibilityLabel={copy.reason}
        placeholder={copy.reason} placeholderTextColor={ui.muted} style={[styles.input, { color: ui.text, borderColor: ui.border, backgroundColor: ui.card }]} />
      <View style={styles.row}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => { setAction(null); setError(null); }} style={[styles.btn, { borderColor: ui.border }]}>
          <Text style={{ color: ui.text, fontWeight: "700" }}>{copy.cancel}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={busy || !reason.trim()} onPress={() => void confirm()}
          style={[styles.btn, { borderColor: action === "approve" ? ui.green : ui.danger, backgroundColor: action === "approve" ? ui.green : ui.danger, opacity: busy || !reason.trim() ? 0.5 : 1 }]}>
          {busy ? <ActivityIndicator color={ui.card} /> : <Text style={{ color: ui.card, fontWeight: "800" }}>{copy.confirm} {copy[action]}</Text>}
        </Pressable>
      </View>
      {!!error && <Text accessibilityRole="alert" style={{ color: ui.danger }}>{error}</Text>}
    </View>}
  </View>;
}

export function CatalogReviewButton({ module, country }: { module: CatalogModule; country?: string | null }) {
  const ui = useControlUI();
  const copy = useCopy();
  const [open, setOpen] = useState(false);
  return <>
    <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={[styles.entry, { borderColor: ui.border, backgroundColor: ui.card }]}
      testID={`admin-catalog-review-${module}`}>
      <TileIcon name="shield" />
      <Text style={{ flex: 1, color: ui.text, fontSize: 16, fontWeight: "800" }}>{copy.title}</Text>
      <Feather name="chevron-right" color={ui.green} size={20} />
    </Pressable>
    {open && <ControlSheet title={copy.title} close={() => setOpen(false)}>
      <CatalogReviewList key={JSON.stringify([module, country])} module={module} country={country} />
    </ControlSheet>}
  </>;
}

function CatalogReviewList({ module, country }: { module: CatalogModule; country?: string | null }) {
  const { token } = useAuth();
  const ui = useControlUI();
  const copy = useCopy();
  const [rows, setRows] = useState<CatalogItem[]>([]);
  const [filter, setFilter] = useState("");
  const [catalog, setCatalog] = useState<"" | "local" | "digital">("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const revision = useRef(0);
  const key = JSON.stringify([module, country, filter, catalog, token]);
  const currentKey = useRef(key);
  currentKey.current = key;
  const load = useCallback(async () => {
    if (currentKey.current !== key) return;
    if (!token) { setRows([]); setLoading(false); return; }
    const version = ++revision.current;
    setRows([]); setLoading(true); setError(null);
    const qs = new URLSearchParams({ limit: "200" });
    if (country) qs.set("country", country);
    if (filter) qs.set("reviewStatus", filter);
    if (catalog) qs.set("catalog", catalog);
    try {
      const result = await apiRequest<{ items: CatalogItem[] }>(`/admin/module-reviews/${module}/items?${qs}`, { token });
      if (version === revision.current) setRows(result.items || []);
    } catch (e) {
      if (version === revision.current) setError(e instanceof Error ? e.message : String(e));
    } finally { if (version === revision.current) setLoading(false); }
  }, [module, country, filter, catalog, token, key]);
  useEffect(() => { void load(); return () => { revision.current += 1; }; }, [load]);
  const visible = rows.filter(row => `${row.title} ${row.entityId} ${row.country || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <View style={{ gap: 12 }}>
    {country && <Text style={{ color: ui.muted, fontWeight: "700" }}>{country}</Text>}
    {module === "services" && <View style={styles.row}>
      {([["",copy.all],["local",copy.local],["digital",copy.digital]] as const).map(([value,label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{selected: value===catalog}} onPress={() => {setCatalog(value);setFilter("");}} style={[styles.btn,{borderColor:ui.border,backgroundColor:value===catalog?ui.mint:ui.card}]}><Text style={{color:value===catalog?ui.green:ui.text,fontWeight:"700"}}>{label}</Text></Pressable>)}
    </View>}
    <View style={styles.row}>
      {([["", copy.all], ["under_review", copy.pending], ["approved", copy.approved], ["rejected", copy.rejected]] as const).map(([value, label]) =>
        <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: value === filter }}
          onPress={() => { if (value !== filter) { setRows([]); setLoading(true); setFilter(value); } }}
          style={[styles.btn, { borderColor: ui.border, backgroundColor: value === filter ? ui.mint : ui.card }]}>
          <Text style={{ color: value === filter ? ui.green : ui.text, fontWeight: "700" }}>{label}</Text>
        </Pressable>)}
    </View>
    <SearchField value={query} onChange={setQuery} placeholder={copy.search} />
    {loading ? <ActivityIndicator color={ui.green} /> : error ?
      <View><Text accessibilityRole="alert" style={{ color: ui.danger }}>{error}</Text><Pressable onPress={() => void load()} accessibilityRole="button"><Text style={{ color: ui.green, paddingVertical: 12 }}>{copy.retry}</Text></Pressable></View>
    : visible.length === 0 ? <Blank message={copy.empty} /> : visible.map(row =>
      <View key={`${row.entityTable}-${row.entityId}`} style={[styles.record, { borderColor: ui.border, backgroundColor: ui.card }]}>
        <Text style={{ color: ui.text, fontSize: 16, fontWeight: "800" }}>{row.title}</Text>
        <Text style={{ color: ui.muted }}>#{row.entityId} · {row.entityTable === "digital_service_listings" ? `${copy.digital} · ` : ""}{row.status}{row.country ? ` · ${row.country}` : ""}</Text>
        {row.entityTable === "digital_service_listings" && row.coverImage && <Image source={{uri:row.coverImage}} style={{width:"100%",height:160,borderRadius:12,backgroundColor:ui.chip}} resizeMode="cover"/>}
        {row.entityTable === "digital_service_listings" && row.description && <Text style={{color:ui.text}}>{row.description}</Text>}
        {row.rejectionReason && <Text style={{ color: ui.danger }}>{row.rejectionReason}</Text>}
        <CatalogReviewActions module={module} entityTable={row.entityTable} entityId={row.entityId} status={row.status} country={country} onChanged={() => void load()} />
      </View>)}
    {rows.length >= 200 && <Text style={{ color: ui.muted }}>{copy.limit}</Text>}
  </View>;
}
const styles = StyleSheet.create({
  entry: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1, borderRadius: 14, marginVertical: 8 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actions: { gap: 8, marginTop: 8 },
  btn: { flexDirection: "row", alignItems: "center", justifyContent: "center", minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, gap: 7 },
  editor: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 10 },
  input: { borderWidth: 1, borderRadius: 10, minHeight: 82, padding: 10, textAlignVertical: "top" },
  record: { borderWidth: 1, padding: 12, borderRadius: 14, gap: 6 },
});
