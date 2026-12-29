import { CatalogReviewButton } from "@/components/admin/CatalogReview";
import { Blank, ControlSheet, Heading, SearchField } from "@/components/admin/ControlUI";
import { ModuleMetric } from "@/components/admin/ModuleMetric";
import { AdminPager, useAdminPage } from "@/components/wholesale/AdminPager";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useControlUI } from "@/components/admin/ControlUI";
import { useAdminControl } from "@/context/AdminControlContext";
/**
 * Super Admin — Flexa Restaurant Management (native, no WebView).
 */
import { Person, PreviewRow, Thumb, usePhrase } from "@/components/admin/AdminPreview";
import { Status } from "@/components/admin/ControlRecords";
import { humanize } from "@/lib/adminPhrases";
import { useFocusEffect, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  ScrollView,
  View,
} from "react-native";
import { FlexaControlShell } from "@/components/admin/FlexaControlShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import {
  decideRestaurantApplication,
  decideRestaurantIdentity,
  fetchAdminRestaurantDashboard,
  fetchAdminRestaurantRecords,
  fetchAdminRestaurantsFiltered,
  fetchRestaurantIdentityPending,
  suspendRestaurantAdmin,
} from "@/lib/restaurantApi";

type Dash = Record<string, number>;

export default function AdminRestaurantsScreen() {
  const styles=useStyles();
  const ph=usePhrase();
  const { t } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [dash, setDash] = useState<Dash>({});
  const [rows, setRows] = useState<any[]>([]);
  const [pending, setPending] = useState<any[]>([]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<
    "all" | "pending_identity" | "suspended" | "published" | "under_review" | "rejected" | "draft"
  >("all");
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [counterFilter,setCounterFilter]=useState<"recent"|"identity"|"rejected"|null>(null);
  const [records,setRecords]=useState<"menu"|"orders"|"reports"|null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const {isSuperAdmin,phase,effectiveCountry}=useAdminControl();
  const isStaff=phase==="allowed" && isSuperAdmin;
  const revision=React.useRef(0);
  React.useEffect(()=>{setCountryFilter(effectiveCountry??"all");},[effectiveCountry]);

  const load = useCallback(async () => {
    if (!token || !isStaff) return;
    const version=++revision.current;
    setErr(null);
    try {
      const identityFilter = filter === "pending_identity" ? "pending_review" : counterFilter==="identity"?"verified":undefined;
      const statusFilter =
        filter === "all" || filter === "pending_identity"
          ? undefined
          : filter;
      const [d, list, idv] = await Promise.all([
        fetchAdminRestaurantDashboard({ token, country: countryFilter==="all"?undefined:countryFilter }),
        fetchAdminRestaurantsFiltered(
          {
            q: q.trim() || undefined,
            recent: counterFilter==="recent", rejected:counterFilter==="rejected",
            status: statusFilter,
            identityStatus: identityFilter,
            country: countryFilter !== "all" ? countryFilter : undefined,
            businessType: categoryFilter !== "all" ? categoryFilter : undefined,
          },
          { token },
        ),
        fetchRestaurantIdentityPending({ token, country:countryFilter==="all"?undefined:countryFilter }),
      ]);
      if(version!==revision.current)return;
      setDash(d);
      setRows(list);
      setPending(idv);
    } catch (e: any) {
      if(version!==revision.current)return;
      setErr(e?.message || "Failed to load");
    }
  }, [token, isStaff, q, filter, countryFilter, categoryFilter,counterFilter]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
      return ()=>{revision.current++;};
    }, [load]),
  );

  async function run(id: string, fn: () => Promise<unknown>) {
    setBusy(id);
    try {
      await fn();
      await load();
    } catch (e: any) {
      Alert.alert(ph("Action failed"), e?.message || ph("Try again"));
    } finally {
      setBusy(null);
    }
  }

  if (!isStaff) {
    return (
      <FlexaControlShell activeTab="more">
        <View style={styles.pad}>
          <Text style={styles.title}>{ph("Super Admin only.")}</Text>
        </View>
      </FlexaControlShell>
    );
  }

  const counters = [
    { label: "Total", value: dash.totalRestaurants },
    { label: "Active", value: dash.active },
    { label: "New 7d", value: dash.newRegistrations },
    { label: "ID OK", value: dash.identityApproved },
    { label: "ID pending", value: dash.pendingVerification },
    { label: "Rejected", value: dash.rejected },
    { label: "Suspended", value: dash.suspended },
    { label: "Menu items", value: dash.totalMenuItems },
    { label: "Orders", value: dash.totalOrders },
    { label: "Reports", value: dash.totalRestaurantReports },
  ];

  return (
    <FlexaControlShell activeTab="more">
      {records && <RestaurantRecords key={JSON.stringify([records,countryFilter])} kind={records} country={countryFilter==="all"?undefined:countryFilter} close={()=>setRecords(null)}/>}
      <FlatList
        data={rows}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={styles.pad}
        ListHeaderComponent={
          <View>
            <Heading title={t("restaurant_adminManagement") || "Restaurant Management"}/>
            <CatalogReviewButton module="restaurant" country={countryFilter === "all" ? null : countryFilter} />
            <View style={styles.counterGrid}>
              {counters.map((c) => (
                <ModuleMetric key={c.label} label={ph(c.label)} value={c.value ?? "—"} pending={c.label==="ID pending" && Number(c.value)>0}
                  icon={({Total:"coffee",Active:"check-circle","New 7d":"plus-circle","ID OK":"shield","ID pending":"clock",Rejected:"x-circle",Suspended:"pause-circle","Menu items":"book-open",Orders:"shopping-bag",Reports:"flag"} as Record<string,any>)[c.label]}
                  onPress={()=>{
                    if(c.label==="Menu items"||c.label==="Reports"||c.label==="Orders"){
                      setRecords(c.label==="Menu items"?"menu":c.label==="Orders"?"orders":"reports"); return;
                    }
                    setCategoryFilter("all");setQ("");
                    setCounterFilter(c.label==="New 7d"?"recent":c.label==="ID OK"?"identity":c.label==="Rejected"?"rejected":null);
                    setFilter(c.label==="Active"?"published":c.label==="ID pending"?"pending_identity":c.label==="Suspended"?"suspended":"all");
                  }}/>
              ))}
            </View>

            <SearchField value={q} onChange={setQ} submit={()=>void load()} placeholder={ph("Search name or city")}/>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              {(
                [
                  ["all", "All statuses"],
                  ["pending_identity", "ID pending"],
                  ["published", "Published"],
                  ["under_review", "In review"],
                  ["draft", "Unpublished"],
                  ["rejected", "Rejected"],
                  ["suspended", "Suspended"],
                ] as const
              ).map(([k, label]) => (
                <Pressable
                  key={k}
                  style={[styles.chip, filter === k && styles.chipOn]}
                  onPress={() => {setCounterFilter(null);setFilter(k);}}
                >
                  <Text style={[styles.chipText, filter === k && styles.chipTextOn]}>{ph(label)}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              {(
                [
                  ["all", "All countries"],
                  ["Haiti", "Haiti"],
                  ["Dominican Republic", "DR"],
                  ["USA", "USA"],
                  ["Canada", "Canada"],
                  ["France", "France"],
                  ...(effectiveCountry && !["Haiti","Dominican Republic","USA","Canada","France"].includes(effectiveCountry)?[[effectiveCountry,effectiveCountry] as const]:[]),
                ] as const
              ).map(([k, label]) => (
                <Pressable
                  key={k}
                  style={[styles.chip, countryFilter === k && styles.chipOn]}
                  onPress={() => setCountryFilter(k)}
                >
                  <Text style={[styles.chipText, countryFilter === k && styles.chipTextOn]}>{ph(label)}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
              {(
                [
                  ["all", "All categories"],
                  ["traditional", "Restaurant"],
                  ["home_kitchen", "Home kitchen"],
                  ["food_truck", "Food truck"],
                  ["bakery", "Bakery"],
                  ["catering", "Catering"],
                ] as const
              ).map(([k, label]) => (
                <Pressable
                  key={k}
                  style={[styles.chip, categoryFilter === k && styles.chipOn]}
                  onPress={() => setCategoryFilter(k)}
                >
                  <Text style={[styles.chipText, categoryFilter === k && styles.chipTextOn]}>{ph(label)}</Text>
                </Pressable>
              ))}
              <Pressable style={styles.chip} onPress={() => void load()}>
                <Text style={styles.chipText}>{ph("Refresh")}</Text>
              </Pressable>
            </ScrollView>

            {pending.length ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  {t("restaurant_adminPendingIdentity") || "Pending identity"} ({pending.length})
                </Text>
                {pending.slice(0, 8).map((p) => (
                  <View key={p.id} style={styles.card}>
                    <Text style={styles.rowTitle}>
                      {p.restaurantName || `Restaurant #${p.restaurantId}`} · {p.legalName}
                    </Text>
                    <Text style={styles.meta}>
                      {humanize(p.documentType)} · #{p.id}
                    </Text>
                    <View style={styles.actions}>
                      <Action
                        label={t("restaurant_adminApproveIdentity") || "Approve identity"}
                        disabled={busy === `idv-ok-${p.id}`}
                        onPress={() =>
                          void run(`idv-ok-${p.id}`, () =>
                            decideRestaurantIdentity(p.id, { decision: "verified" }, { token: token! }),
                          )
                        }
                      />
                      <Action
                        label={t("restaurant_adminRejectIdentity") || "Reject identity"}
                        danger
                        disabled={busy === `idv-no-${p.id}`}
                        onPress={() =>
                          Alert.alert(t("restaurant_adminRejectIdentity") || ph("Reject"), p.restaurantName || p.legalName, [
                            { text: ph("Cancel"), style: "cancel" },
                            {
                              text: ph("Reject"),
                              style: "destructive",
                              onPress: () =>
                                void run(`idv-no-${p.id}`, () =>
                                  decideRestaurantIdentity(
                                    p.id,
                                    { decision: "rejected", rejectionReason: "Documents unclear" },
                                    { token: token! },
                                  ),
                                ),
                            },
                          ])
                        }
                      />
                      <Action
                        label={ph("Open")}
                        disabled={false}
                        onPress={() =>
                          router.push(`/admin/restaurant/${p.restaurantId}` as any)
                        }
                      />
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            <Text style={[styles.sectionTitle, { marginTop: 12 }]}>{ph("Restaurants")}</Text>
            {loading ? <ActivityIndicator style={{ marginVertical: 16 }} /> : null}
            {err ? <Text style={styles.err}>{err}</Text> : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => router.push(`/admin/restaurant/${item.id}` as any)}
          >
            <View style={styles.row}>
              <Thumb uri={item.logoUrl || item.coverUrl} size={70} icon="coffee" />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.rowTitle}>{item.name}</Text>
                <Text style={styles.meta}>{[item.city, item.country, humanize(item.businessType)].filter(Boolean).join(" · ")}</Text>
                {!!item.status && <Status value={item.status} />}
                <Text style={styles.meta}>ID · {humanize(item.identityStatus) || "—"} · {ph("Menu items")} {item.menuItemCount ?? 0}</Text>
                {!!item.registrationDate && <Text style={styles.meta}>{new Date(item.registrationDate).toLocaleDateString()}</Text>}
              </View>
            </View>
            {!!item.ownerName && <View style={{ marginTop: 8 }}><Person name={item.ownerName} avatar={item.ownerAvatar} role={ph("Owner")} /></View>}
            <View style={styles.actions}>
              <Action
                label={t("restaurant_previewAsCustomer") || "Preview"}
                disabled={false}
                onPress={() =>
                  router.push({
                    pathname: "/restaurant/[id]",
                    params: { id: String(item.id), previewAsCustomer: "1" },
                  } as any)
                }
              />
              {!["approved", "published"].includes(item.status) && <Action
                label={ph("Approve application")}
                disabled={busy === `app-${item.id}`}
                onPress={() =>
                  Alert.alert(ph("Approve application"), item.name, [
                    { text: ph("Cancel"), style: "cancel" },
                    {
                      text: ph("Approve"),
                      onPress: () =>
                        void run(`app-${item.id}`, () =>
                          decideRestaurantApplication(
                            item.id,
                            { decision: "approved" },
                            { token: token! },
                          ),
                        ),
                    },
                  ])
                }
              />}
              {item.status !== "suspended" && <Action
                label={t("restaurant_adminSuspend") || ph("Suspend")}
                danger
                disabled={busy === `sus-${item.id}`}
                onPress={() =>
                  Alert.alert(ph("Suspend"), item.name, [
                    { text: ph("Cancel"), style: "cancel" },
                    {
                      text: ph("Suspend"),
                      style: "destructive",
                      onPress: () =>
                        void run(`sus-${item.id}`, () =>
                          suspendRestaurantAdmin(
                            item.id,
                            { reason: "Suspended from Flexa Control" },
                            { token: token! },
                          ),
                        ),
                    },
                  ])
                }
              />}
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          !loading ? <Blank icon="coffee" message={ph("No restaurants match filters.")} /> : null
        }
      />
    </FlexaControlShell>
  );
}

function RestaurantRecords({kind,country,close}:{kind:"menu"|"orders"|"reports";country?:string;close:()=>void}) {
  const {token}=useAuth();const router=useRouter();const c=useControlUI();const {t}=useLanguage();const ph=usePhrase();
  const [query,setQuery]=useState("");const q=useDebouncedValue(query,300);
  const fetchPage=useCallback((opts:{token:string;page:number;signal:AbortSignal})=>fetchAdminRestaurantRecords(kind,{country,q,page:opts.page},opts),[kind,country,q]);
  const {rows,loading,error,retry,pager}=useAdminPage(fetchPage,token);
  return <ControlSheet title={ph(kind==="menu"?"Menu items":kind==="orders"?"Orders":"Reports")} close={close}>
    <View style={{padding:12,gap:10,flex:1}}>
      <SearchField value={query} onChange={v=>{setQuery(v);pager.setPage(1);}} placeholder={c.tr("find")}/>
      {loading?<ActivityIndicator color={c.green}/>:error?<Pressable onPress={retry}><Text style={{color:c.danger}}>{error}</Text></Pressable>:
        <FlatList data={rows} keyExtractor={row=>String(row.id)} ListEmptyComponent={<Text style={{color:c.muted}}>{t("searchNoResults")}</Text>}
          renderItem={({item:row})=><Pressable disabled={!row.restaurantId} onPress={()=>{close();router.push(`/admin/restaurant/${row.restaurantId}` as any)}} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:c.border,marginBottom:8,flexDirection:"row",gap:12,alignItems:"center"}}>
            <View style={{flex:1}}><PreviewRow media={<Thumb uri={row.photos?.[0]||row.logo} size={56} icon={kind==="reports"?"flag":kind==="orders"?"shopping-bag":"coffee"}/>}
              title={kind==="reports"?humanize(row.name)||`#${row.id}`:row.name||`#${row.id}`} meta={[row.restaurant,row.country].filter(Boolean).join(" · ")} status={row.status}>
              {row.price!=null&&<Text style={{color:c.green,fontWeight:"700"}}>{row.price} {row.currency}</Text>}
              <Person name={row.personName} avatar={row.personAvatar}/>
            </PreviewRow></View>
          </Pressable>} ListFooterComponent={<AdminPager {...pager}/>}/>}
    </View>
  </ControlSheet>;
}

function Action({
  label,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  const styles=useStyles();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.actionBtn, danger && styles.actionDanger, disabled && { opacity: 0.5 }]}
    >
      <Text style={[styles.actionText, danger && { color: "#FEF2F2" }]}>{label}</Text>
    </Pressable>
  );
}

function useStyles(){
  const ui=useControlUI();
  return React.useMemo(()=>StyleSheet.create({
  pad: { width:"100%",maxWidth:820,alignSelf:"center",padding:16, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: "800", color: ui.text, marginBottom: 12 },
  counterGrid: { marginTop:12, flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 },
  counter: {
    width:"31%",flexGrow:1,
    backgroundColor: ui.mint,
    borderRadius: 12,
    padding: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
  },
  counterVal: { fontSize: 20, fontWeight: "800", color: ui.green },
  counterLabel: { fontSize: 12, color: ui.muted, fontWeight: "600", marginTop: 2 },
  search: {
    backgroundColor: ui.card,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    minHeight: 44,
    color: ui.text,
  },
  filters: { gap: 7, paddingVertical: 5 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: ui.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
    minHeight: 44, justifyContent:"center",
  },
  chipOn: { backgroundColor: "#096841", borderColor: "#096841" },
  chipText: { fontSize: 12, fontWeight: "700", color: ui.text },
  chipTextOn: { color: "#fff" },
  section: { marginBottom: 8 },
  sectionTitle: { fontSize: 15, fontWeight: "800", color: ui.text, marginBottom: 8 },
  card: {
    backgroundColor: ui.card,
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
  },
  row: { flexDirection: "row", gap: 10 },
  thumb: { width: 70, height: 70, borderRadius: 10, backgroundColor: ui.border },
  rowTitle: { fontSize: 15, fontWeight: "800", color: ui.text },
  meta: { fontSize: 12, color: ui.muted, marginTop: 2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  actionBtn: {
    backgroundColor: "#096841",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 44,
    justifyContent: "center",
  },
  actionDanger: { backgroundColor: "#B91C1C" },
  actionText: { color: "#fff", fontWeight: "800", fontSize: 12 },
  err: { color: "#B91C1C", fontWeight: "700", marginBottom: 8 },
}),[ui.isDark]);
}
