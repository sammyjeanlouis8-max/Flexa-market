import { RetryError } from "@/components/RetryError";
import { useAdminDialogs } from "@/components/admin/AdminDialogs";
import { useScreenText } from "@/hooks/useScreenText";
import { CatalogReviewButton } from "@/components/admin/CatalogReview";
import { ControlSheet, Heading, SearchField } from "@/components/admin/ControlUI";
import { ModuleMetric } from "@/components/admin/ModuleMetric";
import { AdminPager, useAdminPage } from "@/components/wholesale/AdminPager";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useControlUI } from "@/components/admin/ControlUI";
import { useAdminControl } from "@/context/AdminControlContext";
/**
 * Super Admin — Flexa Restaurant Management (native, no WebView).
 */
import { Image } from "expo-image";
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
  const tr = useScreenText();
  const styles=useStyles();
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
      setErr(e?.message || tr("Failed to load"));
    }
  }, [token, isStaff, q, filter, countryFilter, categoryFilter,counterFilter]);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      void load().finally(() => setLoading(false));
      return ()=>{revision.current++;};
    }, [load]),
  );

  const c = useControlUI();
  const { confirm, askReason, closeReason, reasonSheet } = useAdminDialogs(!!busy);
  async function run(id: string, fn: () => Promise<unknown>) {
    setBusy(id);
    try {
      await fn();
      closeReason();
      await load();
    } catch (e: any) {
      Alert.alert(tr("Error"), e?.message || tr("Action failed"));
    } finally {
      setBusy(null);
    }
  }

  if (!isStaff) {
    return (
      <FlexaControlShell activeTab="more">
        <View style={styles.pad}>
          <Text style={styles.title}>{tr("Super Admin only")}</Text>
        </View>
      </FlexaControlShell>
    );
  }

  // ModuleMetric translates the label. Keep the original here: the actions below compare it.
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
      {reasonSheet}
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
              {counters.map((item) => (
                <ModuleMetric key={item.label} label={item.label} value={item.value ?? "—"} pending={item.label==="ID pending"}
                  onPress={()=>{
                    if(item.label==="Menu items"||item.label==="Reports"||item.label==="Orders"){
                      setRecords(item.label==="Menu items"?"menu":item.label==="Orders"?"orders":"reports"); return;
                    }
                    setCategoryFilter("all");setQ("");
                    setCounterFilter(item.label==="New 7d"?"recent":item.label==="ID OK"?"identity":item.label==="Rejected"?"rejected":null);
                    setFilter(item.label==="Active"?"published":item.label==="ID pending"?"pending_identity":item.label==="Suspended"?"suspended":"all");
                  }}/>
              ))}
            </View>

            <SearchField value={q} onChange={setQ} submit={()=>void load()} placeholder={tr("Search name or city")}/>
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
                  <Text style={[styles.chipText, filter === k && styles.chipTextOn]}>{tr(label)}</Text>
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
                  <Text style={[styles.chipText, countryFilter === k && styles.chipTextOn]}>{tr(label)}</Text>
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
                  <Text style={[styles.chipText, categoryFilter === k && styles.chipTextOn]}>{tr(label)}</Text>
                </Pressable>
              ))}
              <Pressable style={styles.chip} onPress={() => void load()}>
                <Text style={styles.chipText}>{tr("Refresh")}</Text>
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
                      {p.restaurantName || tr("Restaurant #{0}", p.restaurantId)} · {p.legalName}
                    </Text>
                    <Text style={styles.meta}>
                      {String(p.documentType || "—").replace(/_/g, " ")} · {c.tr(String(p.status), String(p.status).replace(/_/g, " "))} · #{p.id}
                    </Text>
                    <View style={styles.actions}>
                      <Action
                        label={t("restaurant_adminApproveIdentity") || "Approve identity"}
                        disabled={busy === `idv-ok-${p.id}`}
                        onPress={() =>
                          confirm(tr("Approve the identity of {0}?", p.legalName || p.restaurantName), () => void run(`idv-ok-${p.id}`, () =>
                            decideRestaurantIdentity(p.id, { decision: "verified" }, { token: token! }),
                          ))
                        }
                      />
                      <Action
                        label={t("restaurant_adminRejectIdentity") || "Reject identity"}
                        danger
                        disabled={busy === `idv-no-${p.id}`}
                        onPress={() =>
                          askReason(tr("Reject the identity of {0}? The owner must send the documents again.", p.legalName || p.restaurantName), (rejectionReason) =>
                            void run(`idv-no-${p.id}`, () =>
                              decideRestaurantIdentity(p.id, { decision: "rejected", rejectionReason }, { token: token! }),
                            ),
                          )
                        }
                      />
                      <Action
                        label={tr("Open")}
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

            <Text style={[styles.sectionTitle, { marginTop: 12 }]}>{tr("Restaurants")}</Text>
            {loading ? <ActivityIndicator style={{ marginVertical: 16 }} /> : null}
            {err ? <RetryError message={err} onRetry={load} /> : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => router.push(`/admin/restaurant/${item.id}` as any)}
          >
            <View style={styles.row}>
              <Image
                source={{ uri: item.logoUrl || item.coverUrl || undefined }}
                style={styles.thumb}
                contentFit="cover"
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{item.name}</Text>
                <Text style={styles.meta}>
                  {item.ownerName || "—"} · {item.country} · {item.businessType || "—"}
                </Text>
                <Text style={styles.meta}>
                  {c.tr(String(item.status), String(item.status).replace(/_/g, " "))} · {tr("Identity")}: {c.tr(String(item.identityStatus), String(item.identityStatus || "—").replace(/_/g, " "))} · {tr("{0} menu items", item.menuItemCount ?? 0)}
                </Text>
                <Text style={styles.meta}>
                  {item.registrationDate
                    ? new Date(item.registrationDate).toLocaleDateString()
                    : "—"}
                </Text>
              </View>
            </View>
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
              {!["approved", "published", "suspended"].includes(String(item.status)) ? <Action
                label={tr("Approve application")}
                disabled={busy === `app-${item.id}`}
                onPress={() =>
                  confirm(tr("Approve the application of {0}?", item.name), () =>
                    void run(`app-${item.id}`, () =>
                      decideRestaurantApplication(item.id, { decision: "approved" }, { token: token! }),
                    ),
                  )
                }
              /> : null}
              {item.status !== "suspended" ? <Action
                label={t("restaurant_adminSuspend") || "Suspend"}
                danger
                disabled={busy === `sus-${item.id}`}
                onPress={() =>
                  askReason(tr("Suspend {0}?", item.name), (reason) =>
                    void run(`sus-${item.id}`, () =>
                      suspendRestaurantAdmin(item.id, { reason }, { token: token! }),
                    ),
                  )
                }
              /> : null}
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          !loading ? <Text style={styles.meta}>{tr("No restaurants match filters.")}</Text> : null
        }
      />
    </FlexaControlShell>
  );
}

function RestaurantRecords({kind,country,close}:{kind:"menu"|"orders"|"reports";country?:string;close:()=>void}) {
  const {token}=useAuth();const router=useRouter();const c=useControlUI();const {t}=useLanguage();
  const tr = useScreenText();
  const [query,setQuery]=useState("");const q=useDebouncedValue(query,300);
  const fetchPage=useCallback((opts:{token:string;page:number;signal:AbortSignal})=>fetchAdminRestaurantRecords(kind,{country,q,page:opts.page},opts),[kind,country,q]);
  const {rows,loading,error,retry,pager}=useAdminPage(fetchPage,token);
  return <ControlSheet title={kind==="menu"?tr("Menu items"):kind==="orders"?tr("Orders"):tr("Reports")} close={close}>
    <View style={{padding:12,gap:10,flex:1}}>
      <SearchField value={query} onChange={v=>{setQuery(v);pager.setPage(1);}} placeholder={c.tr("find")}/>
      {loading?<ActivityIndicator color={c.green}/>:error?<Pressable onPress={retry}><Text style={{color:c.danger}}>{error}</Text></Pressable>:
        <FlatList data={rows} keyExtractor={row=>String(row.id)} ListEmptyComponent={<Text style={{color:c.muted}}>{t("searchNoResults")}</Text>}
          renderItem={({item:row})=><Pressable disabled={!row.restaurantId} onPress={()=>{close();router.push(`/admin/restaurant/${row.restaurantId}` as any)}} style={{padding:12,borderRadius:12,borderWidth:1,borderColor:c.border,marginBottom:8,flexDirection:"row",gap:12,alignItems:"center"}}>
            {row.photos?.[0]&&<Image source={{uri:row.photos[0]}} style={{width:64,height:64,borderRadius:8}}/>}
            <View style={{flex:1}}><Text style={{color:c.text,fontWeight:"800"}}>{row.name||`#${row.id}`}</Text><Text style={{color:c.muted}}>{row.restaurant||"—"} · {row.country||"—"} · {c.tr(String(row.status||"—"), String(row.status||"—").replace(/_/g," "))}</Text>{row.price!=null&&<Text style={{color:c.green,fontWeight:"700"}}>{row.price} {row.currency}</Text>}</View>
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
  const tr=useScreenText();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[styles.actionBtn, danger && styles.actionDanger, disabled && { opacity: 0.5 }]}
    >
      <Text style={[styles.actionText, danger && { color: "#FEF2F2" }]}>{tr(label)}</Text>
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
