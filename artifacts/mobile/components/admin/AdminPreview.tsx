import React, { useEffect, useState, type ReactNode } from "react";
import { Image, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useLanguage } from "@/context/LanguageContext";
import { useAuth } from "@/context/AuthContext";
import { adminPhrase } from "@/lib/adminPhrases";
import { apiRequest } from "@/lib/request";
import { adminPromoMediaSource } from "@/lib/mediaUrl";
import { useControlUI } from "./ControlUI";
import { Avatar, Status } from "./ControlRecords";

type Icon = React.ComponentProps<typeof Feather>["name"];

export function usePhrase() {
  const { lang } = useLanguage();
  return (text: string) => adminPhrase(lang, text);
}

export function Thumb({ uri, size = 64, icon = "package", zoom = false }: { uri?: string | null; size?: number; icon?: Icon; zoom?: boolean }) {
  const c = useControlUI();
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const { token } = useAuth();
  const src = uri ? adminPromoMediaSource(uri, token) : undefined;
  useEffect(() => setFailed(false), [uri]);
  const box = { width: size, height: size, borderRadius: Math.min(14, size / 4) };
  if (!src || failed) {
    return (
      <View style={[s.thumb, box, { backgroundColor: c.mint }]}>
        <Feather name={icon} size={Math.round(size * 0.38)} color={c.green} />
      </View>
    );
  }
  const image = <Image source={src} onError={() => setFailed(true)} style={[box, { backgroundColor: c.chip }]} />;
  if (!zoom) return image;
  return (
    <>
      <Pressable accessibilityRole="imagebutton" onPress={() => setOpen(true)}>{image}</Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityRole="button" accessibilityLabel={c.tr("close")} style={s.viewer} onPress={() => setOpen(false)}>
          <Image source={src} resizeMode="contain" style={{ width: "100%", height: "80%" }} />
          <Feather name="x" size={28} color="#fff" />
        </Pressable>
      </Modal>
    </>
  );
}

/** Private driver documents need an authenticated, short-lived link. */
export function PrivateThumb({ uri, size = 72 }: { uri: string; size?: number }) {
  const { token } = useAuth();
  const isPrivate = uri.includes("/delivery/application/document?");
  const [link, setLink] = useState<string | null>(isPrivate ? null : uri);
  useEffect(() => {
    if (!isPrivate) { setLink(uri); return; }
    let alive = true;
    const path = uri.slice(uri.indexOf("/delivery/application/document?"));
    apiRequest<{ url?: string }>(`${path}&format=json`, { token })
      .then((r) => { if (alive) setLink(r?.url ?? null); })
      .catch(() => { if (alive) setLink(null); });
    return () => { alive = false; };
  }, [uri, isPrivate, token]);
  return <Thumb uri={link} size={size} icon="file-text" zoom />;
}

export function Person({ name, avatar, role, onPress }: { name?: string | null; avatar?: string | null; role?: string; onPress?: () => void }) {
  const c = useControlUI();
  if (!name) return null;
  const body = (
    <>
      <Avatar name={name} uri={avatar} size={26} />
      <Text numberOfLines={1} style={[s.personText, { color: c.text }]}>
        {role ? <Text style={{ color: c.muted, fontWeight: "500" }}>{role} · </Text> : null}
        {name}
      </Text>
    </>
  );
  return onPress
    ? <Pressable accessibilityRole="button" onPress={onPress} style={s.person}>{body}</Pressable>
    : <View style={s.person}>{body}</View>;
}

export function PreviewRow({ media, title, meta, status, children, onPress }: {
  media: ReactNode; title: string; meta?: string | null; status?: string | null; children?: ReactNode; onPress?: () => void;
}) {
  const c = useControlUI();
  const body = (
    <>
      {media}
      <View style={{ flex: 1, gap: 2 }}>
        <Text numberOfLines={2} style={[s.title, { color: c.text }]}>{title}</Text>
        {!!meta && <Text numberOfLines={2} style={[s.meta, { color: c.muted }]}>{meta}</Text>}
        {children}
      </View>
      {!!status && <Status value={status} />}
      {onPress && <Feather name="chevron-right" size={18} color={c.muted} />}
    </>
  );
  return onPress
    ? <Pressable accessibilityRole="button" onPress={onPress} style={s.row}>{body}</Pressable>
    : <View style={s.row}>{body}</View>;
}

export function BarList({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  const c = useControlUI();
  if (!rows.length) return null;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <Text style={[s.title, { color: c.text }]}>{title}</Text>
      {rows.slice(0, 8).map((r, i) => (
        <View key={`${r.label}-${i}`} style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
            <Text numberOfLines={1} style={[s.meta, { color: c.text, flex: 1 }]}>{r.label}</Text>
            <Text style={[s.meta, { color: c.muted, fontWeight: "700" }]}>{r.value.toLocaleString()}</Text>
          </View>
          <View style={[s.track, { backgroundColor: c.chip }]}>
            <View style={{ width: `${Math.max(3, (r.value / max) * 100)}%`, height: 6, borderRadius: 3, backgroundColor: c.green }} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function TrendChart({ title, points }: { title: string; points: { label: string; value: number }[] }) {
  const c = useControlUI();
  if (!points.length) return null;
  const shown = points.slice(-30);
  const max = Math.max(1, ...shown.map((p) => p.value));
  return (
    <View style={[s.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <Text style={[s.title, { color: c.text }]}>{title}</Text>
      <View style={s.chart}>
        {shown.map((p, i) => (
          <View key={`${p.label}-${i}`} accessibilityLabel={`${p.label}: ${p.value}`}
            style={{ flex: 1, height: `${Math.max(3, (p.value / max) * 100)}%`, borderRadius: 3, backgroundColor: c.green, opacity: i === shown.length - 1 ? 1 : 0.7 }} />
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={[s.meta, { color: c.muted }]}>{shown[0].label}</Text>
        <Text style={[s.meta, { color: c.muted }]}>{shown[shown.length - 1].label}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  thumb: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  viewer: { flex: 1, backgroundColor: "rgba(0,0,0,0.92)", alignItems: "center", justifyContent: "center", gap: 16, padding: 16 },
  person: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 30 },
  personText: { flexShrink: 1, fontSize: 13, fontWeight: "600" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { fontSize: 16, lineHeight: 21, fontWeight: "700" },
  meta: { fontSize: 13, lineHeight: 18 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 10, marginBottom: 12 },
  track: { height: 6, borderRadius: 3, overflow: "hidden" },
  chart: { height: 120, flexDirection: "row", alignItems: "flex-end", gap: 3 },
});
