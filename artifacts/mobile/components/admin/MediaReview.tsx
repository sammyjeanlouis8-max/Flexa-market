import { Person } from "./AdminPreview";
import { Feather } from "@expo/vector-icons";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "@/context/AuthContext";
import { adminPromoMediaSource } from "@/lib/mediaUrl";
import { apiRequest, formatWhen } from "@/lib/request";
import { AdminPromoVideoPlayer, AdminPromoVideoThumbRow } from "./AdminPromoVideoPlayer";
import { Blank, ControlSheet, Segments, TileIcon, useControlUI } from "./ControlUI";

type Queue = "needs_review" | "appeals" | "rejected";
type Review = {
  id: number;
  scope: string;
  mediaType: string;
  status: string;
  appealStatus: string;
  appealNote?: string | null;
  formalReason?: string | null;
  title?: string | null;
  ownerName?: string | null;
  ownerAvatar?: string | null;
  country?: string | null;
  previewUrl?: string | null;
  posterUrl?: string | null;
  updatedAt?: string;
};

export function MediaReviewButton({ scope }: { scope?: string }) {
  const ui = useControlUI();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        style={[styles.entry, { borderColor: ui.border, backgroundColor: ui.card }]}
        testID="admin-media-review"
      >
        <TileIcon name="film" />
        <Text style={{ flex: 1, color: ui.text, fontSize: 16, fontWeight: "800" }}>{ui.tr("mediaReviews")}</Text>
        <Feather name="chevron-right" color={ui.green} size={20} />
      </Pressable>
      {open && (
        <ControlSheet title={ui.tr("mediaReviews")} close={() => setOpen(false)}>
          <MediaReviewList scope={scope} />
        </ControlSheet>
      )}
    </>
  );
}

function MediaReviewList({ scope }: { scope?: string }) {
  const { token } = useAuth();
  const ui = useControlUI();
  const [queue, setQueue] = useState<Queue>("needs_review");
  const [rows, setRows] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [watching, setWatching] = useState<Review | null>(null);
  const revision = useRef(0);

  const load = useCallback(async () => {
    if (!token) return;
    const version = ++revision.current;
    setLoading(true);
    setError(null);
    try {
      const qs = `queue=${queue}${scope ? `&scope=${encodeURIComponent(scope)}` : ""}`;
      const result = await apiRequest<{ reviews: Review[] }>(`/admin/media-reviews?${qs}`, { token });
      if (version === revision.current) setRows(result.reviews || []);
    } catch (e) {
      if (version === revision.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (version === revision.current) setLoading(false);
    }
  }, [queue, scope, token]);

  useEffect(() => {
    void load();
    return () => {
      revision.current += 1;
    };
  }, [load]);

  async function decide(row: Review, approve: boolean) {
    if (!token || busy != null) return;
    setBusy(row.id);
    setError(null);
    const reason = notes[row.id]?.trim() || undefined;
    try {
      if (row.appealStatus === "open") {
        await apiRequest(`/admin/media-reviews/${row.id}/appeal-decision`, {
          token, method: "POST", body: { decision: approve ? "accepted" : "upheld", reason },
        });
      } else {
        await apiRequest(`/admin/media-reviews/${row.id}/decide`, {
          token, method: "POST", body: { decision: approve ? "approved" : "rejected", reason },
        });
      }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <Segments choices={["needs_review", "appeals", "rejected"] as const} value={queue} change={setQueue} />
      {!!error && (
        <Pressable accessibilityRole="button" onPress={() => void load()}>
          <Text accessibilityRole="alert" style={{ color: ui.danger }}>{error}</Text>
          <Text style={{ color: ui.green, paddingVertical: 8 }}>{ui.tr("retry")}</Text>
        </Pressable>
      )}
      {loading ? (
        <ActivityIndicator color={ui.green} />
      ) : rows.length === 0 ? (
        !error && <Blank message={ui.tr("noMediaReviews")} />
      ) : (
        rows.map((row) => {
          const appeal = row.appealStatus === "open";
          const video = row.mediaType === "video" && !!adminPromoMediaSource(row.previewUrl, token, "video");
          const image = !video ? adminPromoMediaSource(row.posterUrl, token) : undefined;
          const note = notes[row.id]?.trim() || "";
          return (
            <View key={row.id} style={[styles.record, { borderColor: ui.border, backgroundColor: ui.card }]} testID={`admin-media-review-${row.id}`}>
              <Text style={{ color: ui.text, fontSize: 16, fontWeight: "800" }}>{row.title || `#${row.id}`}</Text>
              <Text style={{ color: ui.muted }}>
                {[row.country, row.scope.replace(/_/g, " "), row.updatedAt ? formatWhen(row.updatedAt) : null].filter(Boolean).join(" · ")}
              </Text>
              <Person name={row.ownerName} avatar={row.ownerAvatar} />
              {video ? (
                <AdminPromoVideoThumbRow boostId={row.id} hasVideo videoUrl={row.previewUrl} posterUrl={row.posterUrl} onWatch={() => setWatching(row)} />
              ) : image ? (
                <Image source={image} style={styles.image} resizeMode="contain" />
              ) : null}
              {!!row.formalReason && <Text style={{ color: ui.text }}>{row.formalReason}</Text>}
              {appeal && !!row.appealNote && <Text style={{ color: ui.amber }}>{row.appealNote}</Text>}
              <TextInput
                value={notes[row.id] ?? ""}
                onChangeText={(value) => setNotes((prev) => ({ ...prev, [row.id]: value }))}
                maxLength={500}
                multiline
                accessibilityLabel={ui.tr("rejectReason")}
                placeholder={ui.tr("rejectReason")}
                placeholderTextColor={ui.muted}
                style={[styles.input, { color: ui.text, borderColor: ui.border }]}
              />
              <View style={styles.row}>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy != null}
                  onPress={() => void decide(row, true)}
                  style={[styles.btn, { borderColor: ui.green, opacity: busy != null ? 0.5 : 1 }]}
                  testID={`admin-media-approve-${row.id}`}
                >
                  <Text style={{ color: ui.green, fontWeight: "800" }}>{ui.tr(appeal ? "acceptAppeal" : "approve")}</Text>
                </Pressable>
                {(appeal || row.status !== "rejected") && (
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy != null || !note}
                    onPress={() => void decide(row, false)}
                    style={[styles.btn, { borderColor: ui.danger, opacity: busy != null || !note ? 0.5 : 1 }]}
                    testID={`admin-media-reject-${row.id}`}
                  >
                    <Text style={{ color: ui.danger, fontWeight: "800" }}>{ui.tr(appeal ? "upholdRejection" : "reject")}</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })
      )}
      {watching && (
        <AdminPromoVideoPlayer
          boostId={watching.id}
          direct
          visible
          title={watching.title}
          initialPlayUrl={watching.previewUrl}
          posterUrl={watching.posterUrl}
          onClose={() => setWatching(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  entry: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderWidth: 1, borderRadius: 14, marginVertical: 8 },
  record: { borderWidth: 1, padding: 12, borderRadius: 14, gap: 8 },
  image: { width: "100%", height: 200, borderRadius: 12, backgroundColor: "#0F172A" },
  input: { borderWidth: 1, borderRadius: 10, minHeight: 48, padding: 10, textAlignVertical: "top" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  btn: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12 },
});
