import React, { useCallback, useReducer, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useLanguage } from "@/context/LanguageContext";
import { wholesaleTheme as T } from "@/lib/wholesaleTheme";

type PageRequest = { token: string; page: number; signal: AbortSignal };

export function useAdminPage<Row>(
  fetchPage: (opts: PageRequest) => Promise<{ rows: Row[]; hasMore: boolean }>,
  token?: string | null,
) {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [attempt, retry] = useReducer(n => n + 1, 0);
  const [result, setResult] = useState<{ rows: Row[]; hasMore: boolean } | null>(null);
  const [failed, setFailed] = useState(false);
  useFocusEffect(useCallback(() => {
    setResult(null);
    setFailed(false);
    if (!token) return;
    const controller = new AbortController();
    const { signal } = controller;
    void fetchPage({ token, page, signal }).then(data => {
      if (signal.aborted) return;
      if (!data.rows.length && page > 1) setPage(page - 1);
      else setResult(data);
    }).catch(() => {
      if (!signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [token, page, attempt, fetchPage]));

  return {
    rows: result?.rows ?? [],
    loading: !failed && !result,
    error: failed ? t("wholesale_adminLoadFailed") : null,
    retry,
    pager: { page, setPage, hasMore: !!result?.hasMore },
  };
}

export function AdminPager({ page, setPage, hasMore }: {
  page: number; setPage: (page: number) => void; hasMore: boolean;
}) {
  const { t } = useLanguage();
  if (page === 1 && !hasMore) return null;
  return (
    <View style={styles.bar}>
      <Pressable accessibilityRole="button" disabled={page <= 1} style={styles.button} onPress={() => setPage(page - 1)}>
        <Text style={[styles.label, page <= 1 && styles.disabled]}>{t("wholesale_prevPage")}</Text>
      </Pressable>
      <Text style={styles.label}>{page}</Text>
      <Pressable accessibilityRole="button" disabled={!hasMore} style={styles.button} onPress={() => setPage(page + 1)}>
        <Text style={[styles.label, !hasMore && styles.disabled]}>{t("wholesale_nextPage")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 },
  button: { minHeight: 44, justifyContent: "center", paddingHorizontal: 8 },
  label: { color: T.ink, fontWeight: "700" },
  disabled: { opacity: 0.4 },
});
