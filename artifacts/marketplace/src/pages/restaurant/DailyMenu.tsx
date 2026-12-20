import { useAuth } from "@/contexts/auth";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { CheckCircle2, MoreVertical, Plus } from "lucide-react";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantEmpty, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
  deleteDishModel,
  fetchDailyMenu,
  fetchDishModels,
  formatMoney,
  patchDailyMenuItem,
  saveDailyMenuItem,
  type DailyMenuItem,
  type DishModel,
} from "@/lib/restaurantApi";

const WEEKDAY_OPTIONS = [
  { id: 1, key: "monday", fallback: "Mon" },
  { id: 2, key: "tuesday", fallback: "Tue" },
  { id: 3, key: "wednesday", fallback: "Wed" },
  { id: 4, key: "thursday", fallback: "Thu" },
  { id: 5, key: "friday", fallback: "Fri" },
  { id: 6, key: "saturday", fallback: "Sat" },
  { id: 0, key: "sunday", fallback: "Sun" },
] as const;

export default function DailyMenu() {
  const { user } = useAuth();
  return <AccountView key={[user?.id, useSearch()].join(":")} />;
}

function AccountView() {
  const { t } = useTranslation();
  const search = useSearch();
  const restaurantId = Number(new URLSearchParams(search).get("rid"));
  const [items, setItems] = useState<DailyMenuItem[]>([]);
  const [dishes, setDishes] = useState<DishModel[]>([]);
  const [menuDate, setMenuDate] = useState("");
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [dishModelId, setDishModelId] = useState("");
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [availableFrom, setAvailableFrom] = useState("12:00");
  const [availableUntil, setAvailableUntil] = useState("14:00");
  const [availablePortions, setAvailablePortions] = useState("");
  const [acceptsReservations, setAcceptsReservations] = useState(true);
  const [recurringWeekdays, setRecurringWeekdays] = useState<number[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [patchingId, setPatchingId] = useState<number | null>(null);
  const [confirmDishId, setConfirmDishId] = useState<number | null>(null);
  const [confirmPrice, setConfirmPrice] = useState("");
  const [confirmFrom, setConfirmFrom] = useState("08:00");
  const [confirmUntil, setConfirmUntil] = useState("20:00");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!restaurantId) return;
    const [m, d] = await Promise.all([
      fetchDailyMenu(restaurantId),
      fetchDishModels(restaurantId),
    ]);
    setItems(m.items);
    setMenuDate(m.menuDate);
    setDishes(d.filter(item => item.defaultAvailable !== false));
  }, [restaurantId]);

  useEffect(() => {
    if (!restaurantId) {
      setLoading(false);
      setError(t("restaurant.notFound"));
      return;
    }
    setLoading(true);
    void reload()
      .catch(() => setError(t("restaurant.dishRetry")))
      .finally(() => setLoading(false));
  }, [restaurantId, reload, t]);

  const onMenuIds = useMemo(() => {
    const ids = new Set<number>();
    for (const it of items) {
      const id = Number((it as { dishModelId?: number | null }).dishModelId || 0);
      if (id > 0) ids.add(id);
    }
    return ids;
  }, [items]);

  const availableDishes = useMemo(
    () => dishes.filter((d) => !onMenuIds.has(d.id)),
    [dishes, onMenuIds],
  );

  function onPickDish(id: string) {
    setDishModelId(id);
    const dish = dishes.find((d) => String(d.id) === id);
    if (dish) {
      setName(dish.name);
      setPrice(String(dish.price));
    }
  }

  function toggleWeekday(day: number) {
    setRecurringWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort((a, b) => a - b),
    );
  }

  async function onSave() {
    if (!restaurantId) return;
    setError(null);
    const model = dishes.find((d) => String(d.id) === dishModelId);
    if (!model || !(model.photos?.length)) {
      setError(
        t("restaurant.dailyNeedsDishPhoto", {
          defaultValue: "Add a dish from Dish models that already has a food photo.",
        }),
      );
      return;
    }
    if (onMenuIds.has(model.id)) {
      setError(
        t("restaurant.duplicateOnMenu", {
          defaultValue: "This dish is already on today's menu.",
        }),
      );
      return;
    }
    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError(t("restaurant.invalidPrice", { defaultValue: "Enter a valid non-negative price." }));
      return;
    }
    if (!availableFrom.trim() || !availableUntil.trim()) {
      setError(
        t("restaurant.availabilityRequired", {
          defaultValue: "Set available from and until times before saving.",
        }),
      );
      return;
    }
    const portionsRaw = availablePortions.trim();
    const portions =
      portionsRaw === ""
        ? null
        : Number.isFinite(Number(portionsRaw)) && Number(portionsRaw) >= 0
          ? Math.floor(Number(portionsRaw))
          : null;
    if (portionsRaw !== "" && portions == null) {
      setError(
        t("restaurant.availableQuantity", { defaultValue: "Available quantity" }) +
          ": " +
          t("restaurant.invalidPrice", { defaultValue: "Enter a valid non-negative number." }),
      );
      return;
    }
    setSaving(true);
    try {
      const item = await saveDailyMenuItem(restaurantId, {
        name: (name.trim() || model.name).trim(),
        price: parsedPrice,
        menuDate,
        dishModelId: model.id,
        photos: model.photos,
        availableFrom: availableFrom.trim(),
        availableUntil: availableUntil.trim(),
        availablePortions: portions,
        acceptsReservations,
        recurringWeekdays,
        paused: false,
        soldOut: false,
      });
      setItems((prev) => [...prev, item]);
      setName("");
      setPrice("");
      setDishModelId("");
      setAvailableFrom("12:00");
      setAvailableUntil("14:00");
      setAvailablePortions("");
      setAcceptsReservations(true);
      setRecurringWeekdays([]);
      setShowCreate(false);
    } catch (e) {
      const err = e as Error & { code?: string; status?: number };
      if (err.code === "DUPLICATE_DAILY_MENU_ITEM" || err.status === 409) {
        setError(
          t("restaurant.duplicateOnMenu", {
            defaultValue: "This dish is already on today's menu.",
          }),
        );
      } else {
        setError(err.message || "Could not save menu item");
      }
    } finally {
      setSaving(false);
    }
  }

  async function onPatch(item: DailyMenuItem, body: Record<string, unknown>) {
    if (!restaurantId) return;
    setPatchingId(item.id);
    setError(null);
    setOpenMenuId(null);
    try {
      if (body.delete === true) {
        await patchDailyMenuItem(restaurantId, item.id, body);
        setItems((prev) => prev.filter((i) => i.id !== item.id));
        return;
      }
      const updated = await patchDailyMenuItem(restaurantId, item.id, body);
      setItems((prev) => prev.map((i) => (i.id === item.id ? updated : i)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update menu item");
    } finally {
      setPatchingId(null);
    }
  }

  function openTemplateConfirm(dish: DishModel) {
    if (onMenuIds.has(dish.id)) return;
    setConfirmDishId(dish.id);
    setConfirmPrice(String(dish.price ?? ""));
    setConfirmFrom("08:00");
    setConfirmUntil("20:00");
    setError(null);
  }

  async function publishTemplate() {
    if (!restaurantId || confirmDishId == null) return;
    const model = dishes.find((d) => d.id === confirmDishId);
    if (!model || !(model.photos?.length)) {
      setError(
        t("restaurant.dailyNeedsDishPhoto", {
          defaultValue: "Add a dish from Dish models that already has a food photo.",
        }),
      );
      return;
    }
    const parsedPrice = Number(confirmPrice);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError(t("restaurant.invalidPrice", { defaultValue: "Enter a valid non-negative price." }));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const item = await saveDailyMenuItem(restaurantId, {
        name: model.name,
        price: parsedPrice,
        menuDate,
        dishModelId: model.id,
        photos: model.photos,
        availableFrom: confirmFrom.trim(),
        availableUntil: confirmUntil.trim(),
        paused: false,
        soldOut: false,
      });
      setItems((prev) => [...prev, item]);
      setConfirmDishId(null);
    } catch (e) {
      const err = e as Error & { code?: string; status?: number };
      if (err.code === "DUPLICATE_DAILY_MENU_ITEM" || err.status === 409) {
        setError(
          t("restaurant.duplicateOnMenu", {
            defaultValue: "This dish is already on today's menu.",
          }),
        );
      } else {
        setError(err.message || "Could not save menu item");
      }
    } finally {
      setSaving(false);
    }
  }

  async function removeTemplate(dish: DishModel) {
    if (!restaurantId) return;
    if (
      !window.confirm(
        t("restaurant.deleteTemplateConfirm", {
          defaultValue: "Soft-delete this dish template? Past orders are preserved.",
        }),
      )
    ) {
      return;
    }
    setOpenMenuId(null);
    setPatchingId(dish.id);
    try {
      await deleteDishModel(restaurantId, dish.id);
      setDishes((prev) => prev.filter((d) => d.id !== dish.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete template");
    } finally {
      setPatchingId(null);
    }
  }

  const confirmDish = dishes.find((d) => d.id === confirmDishId) || null;

  return (
    <RestaurantPageGate requireAuth>
      <RestaurantShell
        title={t("restaurant.dailyMenu")}
        subtitle={t("restaurant.dailyMenuSubtitle")}
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            {menuDate ? <p className="text-xs text-muted-foreground">{menuDate}</p> : null}
            <p className="text-xs text-muted-foreground">
              {t("restaurant.dailyMenuPhotoNote", {
                defaultValue: "Daily items must reuse a dish model with at least one food photo.",
              })}
            </p>
          </div>
          <button
            type="button"
            data-testid="daily-menu-create-cta"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex h-11 w-11 items-center justify-center rounded-full border bg-white text-[hsl(152,55%,28%)] shadow-sm"
            aria-label={t("restaurant.createMenuItem", { defaultValue: "Create menu item" })}
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>

        {showCreate ? (
          <div
            className="mb-4 space-y-3 rounded-2xl border bg-white p-3 dark:bg-[hsl(152,16%,12%)]"
            data-testid="daily-menu-create-panel"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
              <select
                value={dishModelId}
                onChange={(e) => onPickDish(e.target.value)}
                className="min-w-[12rem] flex-1 rounded-xl border px-3 py-2 text-sm"
                data-testid="daily-menu-dish-select"
              >
                <option value="">
                  {t("restaurant.pickDishModel", { defaultValue: "Pick dish model…" })}
                </option>
                {availableDishes.map((d) => (
                  <option key={d.id} value={d.id} disabled={!d.photos?.length}>
                    {d.name}
                    {!d.photos?.length
                      ? ` (${t("restaurant.noPhoto", { defaultValue: "no photo" })})`
                      : ""}
                  </option>
                ))}
              </select>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="flex-1 rounded-xl border px-3 py-2 text-sm"
                placeholder={t("restaurant.todayMenu")}
              />
              <input
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-28 rounded-xl border px-3 py-2 text-sm"
                placeholder="0.00"
                inputMode="decimal"
              />
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <label className="block text-xs font-semibold">
                {t("restaurant.availableFrom", { defaultValue: "Available from" })}
                <input
                  type="time"
                  value={availableFrom}
                  onChange={(e) => setAvailableFrom(e.target.value)}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                  data-testid="daily-menu-available-from"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("restaurant.availableUntil", { defaultValue: "Available until" })}
                <input
                  type="time"
                  value={availableUntil}
                  onChange={(e) => setAvailableUntil(e.target.value)}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                  data-testid="daily-menu-available-until"
                />
              </label>
              <label className="block text-xs font-semibold">
                {t("restaurant.availableQuantity", { defaultValue: "Available quantity" })}
                <input
                  value={availablePortions}
                  onChange={(e) => setAvailablePortions(e.target.value)}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                  placeholder={t("restaurant.unlimited", { defaultValue: "Unlimited" })}
                  inputMode="numeric"
                />
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={acceptsReservations}
                onChange={(e) => setAcceptsReservations(e.target.checked)}
              />
              <span>
                {t("restaurant.acceptsReservations", { defaultValue: "Accept reservations" })}
              </span>
            </label>
            <div>
              <p className="mb-2 text-xs font-semibold">
                {t("restaurant.recurringDays", { defaultValue: "Recurring weekdays" })}
              </p>
              <div className="flex flex-wrap gap-2">
                {WEEKDAY_OPTIONS.map((wd) => {
                  const active = recurringWeekdays.includes(wd.id);
                  return (
                    <button
                      key={wd.id}
                      type="button"
                      onClick={() => toggleWeekday(wd.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-bold ${
                        active
                          ? "border-[hsl(152,55%,28%)] bg-[hsl(152,45%,95%)] text-[hsl(152,55%,22%)]"
                          : "text-muted-foreground"
                      }`}
                    >
                      {t(`restaurant.${wd.key}`, { defaultValue: wd.fallback })}
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onSave()}
              disabled={saving}
              className="rounded-full bg-[hsl(152,55%,28%)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
            >
              {t("restaurant.saveMenu")}
            </button>
          </div>
        ) : null}

        {error ? <p className="mb-3 text-sm text-destructive">{error}</p> : null}

        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : !menuDate && error ? (
          <button className="min-h-11 rounded-xl border px-4" onClick={()=>void reload().then(()=>setError(null)).catch(()=>setError(t("restaurant.dishRetry")))}>{t("restaurant.dishRetry")}</button>
        ) : (
          <>
            <section className="mb-6" data-testid="daily-menu-today-section">
              <h2 className="mb-2 text-sm font-extrabold">
                {t("restaurant.todaysMenu", { defaultValue: "Today's menu" })} ({items.length})
              </h2>
              {items.length === 0 ? (
                <RestaurantEmpty title={t("restaurant.dailyMenu")} body={t("restaurant.emptyBody")} />
              ) : (
                <ul className="space-y-2">
                  {items.map((i) => (
                    <li
                      key={i.id}
                      className="rounded-xl border bg-white p-2.5 dark:bg-[hsl(152,16%,12%)]"
                      data-testid={`daily-menu-today-${i.id}`}
                    >
                      <div className="flex items-center gap-3">
                        {i.photos?.[0] ? (
                          <img
                            src={i.photos[0]}
                            alt=""
                            className="h-[72px] w-[72px] rounded-xl object-cover"
                          />
                        ) : (
                          <div className="h-[72px] w-[72px] rounded-xl bg-[hsl(152,40%,92%)]" />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-semibold">{i.name}</p>
                          <p className="text-sm text-muted-foreground">
                            {formatMoney(i.price, i.currency)} · {i.availableFrom}–{i.availableUntil}
                          </p>
                          <p className="text-xs font-bold text-[hsl(152,55%,28%)]">
                            {i.soldOut
                              ? t("restaurant.markUnavailable", { defaultValue: "Unavailable" })
                              : t("restaurant.markAvailable", { defaultValue: "Available" })}
                            {i.paused
                              ? ` · ${t("restaurant.paused", { defaultValue: "Paused" })}`
                              : ""}
                          </p>
                        </div>
                        <div className="relative">
                          <button
                            type="button"
                            className="inline-flex h-11 w-11 items-center justify-center rounded-full border"
                            data-testid={`daily-menu-more-${i.id}`}
                            onClick={() =>
                              setOpenMenuId((cur) => (cur === `item-${i.id}` ? null : `item-${i.id}`))
                            }
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>
                          {openMenuId === `item-${i.id}` ? (
                            <div className="absolute right-0 z-20 mt-1 w-52 rounded-xl border bg-white p-1 shadow-lg dark:bg-[hsl(152,16%,12%)]">
                              <button
                                type="button"
                                disabled={patchingId === i.id}
                                className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold disabled:opacity-60"
                                onClick={() => void onPatch(i, { soldOut: !i.soldOut })}
                              >
                                {i.soldOut
                                  ? t("restaurant.restoreAvailability", {
                                      defaultValue: "Restore availability",
                                    })
                                  : t("restaurant.markUnavailable", {
                                      defaultValue: "Mark unavailable",
                                    })}
                              </button>
                              <button
                                type="button"
                                disabled={patchingId === i.id}
                                className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold disabled:opacity-60"
                                onClick={() => void onPatch(i, { paused: !i.paused })}
                              >
                                {i.paused
                                  ? t("restaurant.resume", { defaultValue: "Resume" })
                                  : t("restaurant.pause", { defaultValue: "Pause" })}
                              </button>
                              <button
                                type="button"
                                disabled={patchingId === i.id}
                                className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-destructive disabled:opacity-60"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      t("restaurant.removeFromDailyMenuConfirm", {
                                        defaultValue:
                                          "This dish will no longer appear on today's menu. The template is kept.",
                                      }),
                                    )
                                  ) {
                                    void onPatch(i, { delete: true });
                                  }
                                }}
                              >
                                {t("restaurant.removeFromDailyMenu", {
                                  defaultValue: "Remove from today's menu",
                                })}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section data-testid="daily-menu-templates-section">
              <h2 className="mb-2 text-sm font-extrabold">
                {t("restaurant.myTemplates", { defaultValue: "My templates" })} ({dishes.length})
              </h2>
              {dishes.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {t("restaurant.emptyTemplates", {
                    defaultValue: "No dish templates yet. Tap + to add from models.",
                  })}
                </p>
              ) : (
                <ul className="space-y-2">
                  {dishes.map((d) => {
                    const onMenu = onMenuIds.has(d.id);
                    return (
                      <li
                        key={d.id}
                        className="rounded-xl border bg-white p-2.5 dark:bg-[hsl(152,16%,12%)]"
                        data-testid={`daily-menu-template-${d.id}`}
                      >
                        <div className="flex items-center gap-3">
                          {d.photos?.[0] ? (
                            <img
                              src={d.photos[0]}
                              alt=""
                              className="h-[72px] w-[72px] rounded-xl object-cover"
                            />
                          ) : (
                            <div className="h-[72px] w-[72px] rounded-xl bg-[hsl(152,40%,92%)]" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold">{d.name}</p>
                            <p className="text-sm text-muted-foreground">
                              {formatMoney(d.price, d.currency)}
                            </p>
                            {onMenu ? (
                              <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-emerald-600">
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                {t("restaurant.onMenuToday", { defaultValue: "On menu" })}
                              </p>
                            ) : null}
                          </div>
                          {onMenu ? (
                            <span
                              className="inline-flex h-11 w-11 items-center justify-center rounded-full text-emerald-600"
                              data-testid={`daily-menu-onmenu-${d.id}`}
                            >
                              <CheckCircle2 className="h-5 w-5" />
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!d.photos?.length || saving}
                              data-testid={`daily-menu-add-${d.id}`}
                              onClick={() => openTemplateConfirm(d)}
                              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-[hsl(152,55%,28%)] text-white disabled:opacity-50"
                              aria-label={t("restaurant.addToDailyMenu", {
                                defaultValue: "Add to today's menu",
                              })}
                            >
                              <Plus className="h-5 w-5" />
                            </button>
                          )}
                          <div className="relative">
                            <button
                              type="button"
                              className="inline-flex h-11 w-11 items-center justify-center rounded-full border"
                              onClick={() =>
                                setOpenMenuId((cur) =>
                                  cur === `tpl-${d.id}` ? null : `tpl-${d.id}`,
                                )
                              }
                            >
                              <MoreVertical className="h-4 w-4" />
                            </button>
                            {openMenuId === `tpl-${d.id}` ? (
                              <div className="absolute right-0 z-20 mt-1 w-48 rounded-xl border bg-white p-1 shadow-lg dark:bg-[hsl(152,16%,12%)]">
                                <a
                                  href={`/restaurant/owner/dishes?rid=${restaurantId}&edit=${d.id}`}
                                  className="block rounded-lg px-3 py-2 text-sm font-semibold"
                                >
                                  {t("restaurant.editTemplate", {
                                    defaultValue: "Edit template",
                                  })}
                                </a>
                                <button
                                  type="button"
                                  className="block w-full rounded-lg px-3 py-2 text-left text-sm font-semibold text-destructive"
                                  onClick={() => void removeTemplate(d)}
                                >
                                  {t("restaurant.deleteTemplate", {
                                    defaultValue: "Delete template",
                                  })}
                                </button>
                              </div>
                            ) : null}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}

        {confirmDish ? (
          <div
            className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 p-4 sm:items-center"
            data-testid="daily-menu-template-confirm"
          >
            <div className="w-full max-w-md rounded-2xl bg-white p-4 shadow-xl dark:bg-[hsl(152,16%,12%)]">
              <h3 className="mb-1 text-base font-extrabold">
                {t("restaurant.addTemplateConfirm", {
                  defaultValue: "Add to today's menu?",
                })}
              </h3>
              <p className="mb-3 text-sm text-muted-foreground">{confirmDish.name}</p>
              <label className="mb-2 block text-xs font-semibold">
                {t("restaurant.price", { defaultValue: "Price" })}
                <input
                  value={confirmPrice}
                  onChange={(e) => setConfirmPrice(e.target.value)}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                  inputMode="decimal"
                />
              </label>
              <div className="mb-3 grid grid-cols-2 gap-2">
                <label className="block text-xs font-semibold">
                  {t("restaurant.availableFrom", { defaultValue: "From" })}
                  <input
                    type="time"
                    value={confirmFrom}
                    onChange={(e) => setConfirmFrom(e.target.value)}
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold">
                  {t("restaurant.availableUntil", { defaultValue: "Until" })}
                  <input
                    type="time"
                    value={confirmUntil}
                    onChange={(e) => setConfirmUntil(e.target.value)}
                    className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </label>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="flex-1 rounded-full border px-4 py-2 text-sm font-bold"
                  onClick={() => setConfirmDishId(null)}
                >
                  {t("common.cancel", { defaultValue: "Cancel" })}
                </button>
                <button
                  type="button"
                  disabled={saving}
                  className="flex-1 rounded-full bg-[hsl(152,55%,28%)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
                  onClick={() => void publishTemplate()}
                >
                  {t("restaurant.publishMenuItem", {
                    defaultValue: "Publish to today's menu",
                  })}
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </RestaurantShell>
    </RestaurantPageGate>
  );
}
