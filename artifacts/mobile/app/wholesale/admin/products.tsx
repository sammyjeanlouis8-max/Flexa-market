import { Feather } from "@expo/vector-icons";
import { Image } from "expo-image";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useControlUI } from "@/components/admin/ControlUI";
import { CatalogReviewActions } from "@/components/admin/CatalogReview";
import { AdminPager, useAdminPage } from "@/components/wholesale/AdminPager";
import { WholesaleGate } from "@/components/wholesale/WholesaleGate";
import { WholesaleShell } from "@/components/wholesale/WholesaleShell";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { canAccessWholesaleAdmin } from "@/lib/wholesaleAccess";
import { fetchAdminWholesaleProducts, formatMoney } from "@/lib/wholesaleApi";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";
import { catalogText } from "../../../../../lib/wholesale/catalog";
import { useScreenText } from "@/hooks/useScreenText";

export default function AdminProductsScreen() {
  const { country, status } = useLocalSearchParams<{ country?: string; status?: string }>();
  return <WholesaleGate requireAuth><Products key={JSON.stringify([country, status])} country={country} initialStatus={status}/></WholesaleGate>;
}

function Products({ country, initialStatus }: { country?: string; initialStatus?: string }) {
  const tr = useScreenText();
  const { token, user } = useAuth();
  const { t, lang } = useLanguage();
  const copy = catalogText(lang);
  const router = useRouter();
  const ui = useControlUI();
  const [query, setQuery] = useState("");
  const search = useDebouncedValue(query, 300);
  const [status, setStatus] = useState(initialStatus || "");
  const fetchPage = useCallback(({ token, page, signal }: { token: string; page: number; signal: AbortSignal }) =>
    fetchAdminWholesaleProducts({ country, status, q: search, page }, { token, signal }), [country, status, search]);
  const { rows, loading, error, retry, pager } = useAdminPage(fetchPage, canAccessWholesaleAdmin(user) ? token : null);

  return <WholesaleShell title={t("wholesale_titleAdminProducts")} subtitle={country || t("wholesale_titleAdmin")}>
    <View style={styles.search}><Feather name="search" color={T.muted} size={18}/>
      <TextInput style={styles.input} value={query} onChangeText={v => { setQuery(v); pager.setPage(1); }} placeholder={t("market_searchPlaceholder")} placeholderTextColor={T.muted}/>
    </View>
    <View style={styles.filters}>
      {["", "active", "draft", "hidden", "archived"].map(value => <Pressable key={value} accessibilityRole="button" accessibilityState={{selected: status===value}}
        style={[styles.filter, status===value && styles.selected]} onPress={() => { setStatus(value); pager.setPage(1); }}>
        <Text style={{ color: status===value ? T.white : T.ink, fontWeight:"700" }}>{ui.tr(value || "all")}</Text>
      </Pressable>)}
    </View>
    {loading ? <ActivityIndicator color={T.accent}/> : error ? <Pressable onPress={retry}><Text style={{color:T.danger}}>{error} · {t("wholesale_retry")}</Text></Pressable> : rows.length===0 ? <Text style={styles.meta}>{t("searchNoResults")}</Text> : rows.map(p =>
      <View key={p.id} style={styles.row}>
        <View style={styles.record}>
          {p.images?.[0] ? <Image source={{uri:p.images[0]}} style={styles.photo} contentFit="cover"/> : <View style={styles.photo}><Feather name="package" size={22} color={T.muted}/></View>}
          <View style={{flex:1, minWidth:0}}><Text style={styles.title}>{p.title}</Text><Text style={styles.meta}>{p.sellerName || `#${p.sellerId}`} · {p.country || "—"}</Text>
          <Text style={styles.price}>{formatMoney(p.unitPrice,p.currency)}</Text><Text style={styles.meta}>{tr("Stock")}: {p.stockQuantity ?? "—"} · {ui.tr(String(p.status), String(p.status))} · {ui.tr(String(p.reviewStatus || "—"), String(p.reviewStatus || "—").replace(/_/g, " "))}</Text></View>
        </View>
        <View style={styles.actions}>
          {p.status==="active" && p.reviewStatus==="approved" && <Pressable accessibilityRole="button" accessibilityLabel={tr("Show or hide")} testID="auto-products-c28959d0" onPress={()=>router.push(`/wholesale/products/${p.id}`)} style={styles.action}><Feather name="eye" size={18} color={T.forest}/></Pressable>}
          <Pressable accessibilityRole="button" onPress={()=>router.push(`/wholesale/seller/products/${p.id}/edit`)} style={styles.action}><Text style={styles.price}>{copy("edit")}</Text><Feather name="chevron-right" color={T.forest} size={16}/></Pressable>
        </View>
        {canAccessWholesaleAdmin(user) && p.status !== "archived" && <CatalogReviewActions module="wholesale" entityTable="wholesale_products" entityId={p.id} status={p.reviewStatus} country={country} onChanged={retry} />}
      </View>
    )}
    {!loading && !error && <AdminPager {...pager}/>}
  </WholesaleShell>;
}

const styles=StyleSheet.create({
  search:{flexDirection:"row",alignItems:"center",gap:8,borderRadius:12,borderWidth:1,borderColor:T.line,backgroundColor:T.white,paddingHorizontal:12},
  input:{flex:1,minHeight:44,color:T.ink},filters:{flexDirection:"row",flexWrap:"wrap",gap:6,marginVertical:12},
  filter:{paddingHorizontal:10,minHeight:38,justifyContent:"center",borderRadius:10,borderColor:T.line,borderWidth:1,backgroundColor:T.white},
  selected:{backgroundColor:T.forest,borderColor:T.forest},row:{borderWidth:1,borderColor:T.line,backgroundColor:T.white,borderRadius:14,padding:12,marginBottom:9},
  record:{flexDirection:"row",gap:12,alignItems:"center"},photo:{width:72,height:72,borderRadius:10,backgroundColor:T.mintSoft,alignItems:"center",justifyContent:"center"},
  title:{color:T.ink,fontWeight:"800",fontSize:15},price:{color:T.forest,fontWeight:"800",fontSize:14,marginTop:2},meta:{color:T.muted,fontSize:12,marginTop:3},actions:{flexDirection:"row",justifyContent:"flex-end",gap:12,marginTop:8},action:{flexDirection:"row",alignItems:"center",minHeight:40,paddingHorizontal:8,gap:6},
});
