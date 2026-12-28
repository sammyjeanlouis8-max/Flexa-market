import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import { useTranslation } from "react-i18next";
import { WholesalePageGate } from "@/components/wholesale/WholesalePageGate";
import {
  WholesaleEmpty,
  WholesaleListCard,
  WholesaleShell,
} from "@/components/wholesale/WholesaleShell";
import {
  acceptWholesaleTeamInvite,
  fetchWholesaleNotifications,
  markWholesaleNotificationsRead,
} from "@/lib/wholesaleApi";

type Row = Awaited<ReturnType<typeof fetchWholesaleNotifications>>["notifications"][number];

export default function WholesaleNotifications() {
  const { t } = useTranslation();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await fetchWholesaleNotifications({ limit: 50 });
      setRows(page.notifications);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Failed to load notifications");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markAll = async () => {
    try {
      await markWholesaleNotificationsRead();
      await load();
    } catch {
      /* keep list */
    }
  };

  return (
    <WholesalePageGate requireAuth>
      <WholesaleShell
        title={t("wholesale.notificationsTitle", { defaultValue: "Notifications" })}
        subtitle={t("wholesale.notificationsSubtitle", {
          defaultValue: "Wholesale quotes, deals, and depot updates",
        })}
        actions={
          rows.length > 0 ? (
            <button
              type="button"
              onClick={() => void markAll()}
              className="rounded-xl border border-border bg-white px-3 py-2 text-sm font-semibold"
            >
              {t("wholesale.markAllRead", { defaultValue: "Mark all read" })}
            </button>
          ) : null
        }
      >
        {error && (
          <p className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}
        {loading ? (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted/70" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <WholesaleEmpty
            title={t("wholesale.notificationsEmptyTitle", { defaultValue: "No wholesale alerts" })}
            body={t("wholesale.notificationsEmptyBody", {
              defaultValue: "Live notifications from chats and depot activity appear here.",
            })}
            action={
              <Link href="/wholesale" className="text-sm font-semibold underline">
                {t("wholesale.backCatalog", { defaultValue: "Back to catalog" })}
              </Link>
            }
          />
        ) : (
          <div className="space-y-2">
            {rows.map((n) => (
              <div key={n.id} className="space-y-2">
                <WholesaleListCard
                  href={n.href || "/wholesale/notifications"}
                  title={n.title}
                  meta={[n.body, n.readAt ? "Read" : "Unread"].filter(Boolean).join(" · ")}
                  badge={n.kind}
                />
                {n.kind === "wholesale_team_invite" && !n.readAt ? (
                  <button
                    type="button"
                    className="rounded-xl bg-[#005C40] px-3 py-2 text-sm font-semibold text-white"
                    onClick={() =>
                      void acceptWholesaleTeamInvite(n.id)
                        .then(load)
                        .catch((e: unknown) =>
                          setError(e instanceof Error ? e.message : "Could not accept invite"),
                        )
                    }
                  >
                    {t("wholesale.acceptTeamInvite", { defaultValue: "Accept team invite" })}
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </WholesaleShell>
    </WholesalePageGate>
  );
}
