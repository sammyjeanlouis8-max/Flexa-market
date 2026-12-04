import { useEffect, useState } from "react";
import { useSearch } from "wouter";
import { useTranslation } from "react-i18next";
import { RestaurantPageGate } from "@/components/restaurant/RestaurantPageGate";
import { RestaurantEmpty, RestaurantShell } from "@/components/restaurant/RestaurantShell";
import {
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
  const { t } = useTranslation();
  const search = useSearch();
  const restaurantId = Number(new URLSearchParams(search).get("rid"));
  const [items, setItems] = useState<DailyMenuItem[]>([]);
  const [dishes, setDishes] = useState<DishModel[]>([]);
  const [menuDate, setMenuDate] = useState("");
  const [loading, setLoading] = useState(true);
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

  useEffect(() => {
    if (!restaurantId) return;
    Promise.all([fetchDailyMenu(restaurantId), fetchDishModels(restaurantId)])
      .then(([m, d]) => {
        setItems(m.items);
        setMenuDate(m.menuDate);
        setDishes(d);
      })
      .finally(() => setLoading(false));
  }, [restaurantId]);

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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save menu item");
    } finally {
      setSaving(false);
    }
  }

  async function onPatch(item: DailyMenuItem, body: Record<string, unknown>) {
    if (!restaurantId) return;
    setPatchingId(item.id);
    setError(null);
    try {
      const updated = await patchDailyMenuItem(restaurantId, item.id, body);
      setItems((prev) => prev.map((i) => (i.id === item.id ? updated : i)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update menu item");
    } finally {
      setPatchingId(null);
    }
  }

  return (
    <RestaurantPageGate requireAuth>
      <RestaurantShell title={t("restaurant.dailyMenu")} subtitle={t("restaurant.dailyMenuSubtitle")}>
        {menuDate && <p className="mb-2 text-xs text-muted-foreground">{menuDate}</p>}
        <p className="mb-2 text-xs text-muted-foreground">
          {t("restaurant.dailyMenuPhotoNote", {
            defaultValue: "Daily items must reuse a dish model with at least one food photo.",
          })}
        </p>
        <p className="mb-3 text-xs text-muted-foreground">
          {t("restaurant.availabilityWindowNote", {
            defaultValue: "Availability times use the restaurant timezone (HH:mm).",
          })}
        </p>
        <div className="mb-4 space-y-3 rounded-2xl border bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
            <select
              value={dishModelId}
              onChange={(e) => onPickDish(e.target.value)}
              className="min-w-[12rem] flex-1 rounded-xl border px-3 py-2 text-sm"
              data-testid="daily-menu-dish-select"
            >
              <option value="">{t("restaurant.pickDishModel", { defaultValue: "Pick dish model…" })}</option>
              {dishes.map((d) => (
                <option key={d.id} value={d.id} disabled={!d.photos?.length}>
                  {d.name}
                  {!d.photos?.length ? ` (${t("restaurant.noPhoto", { defaultValue: "no photo" })})` : ""}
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
            <span>{t("restaurant.acceptsReservations", { defaultValue: "Accept reservations" })}</span>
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
        {error && <p className="mb-3 text-sm text-destructive">{error}</p>}
        {loading ? (
          <p className="text-sm text-muted-foreground">{t("common.loading")}</p>
        ) : items.length === 0 ? (
          <RestaurantEmpty title={t("restaurant.dailyMenu")} body={t("restaurant.emptyBody")} />
        ) : (
          <ul className="space-y-2">
            {items.map((i) => (
              <li key={i.id} className="rounded-xl border bg-white p-3 dark:bg-[hsl(152,16%,12%)]">
                <div className="flex flex-wrap items-start gap-3">
                  {i.photos?.[0] ? (
                    <img src={i.photos[0]} alt="" className="h-14 w-14 rounded-xl object-cover" />
                  ) : (
                    <div className="h-14 w-14 rounded-xl bg-[hsl(152,40%,92%)]" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">
                      {i.name}
                      {i.paused ? (
                        <span className="ml-2 text-xs font-bold text-muted-foreground">
                          ({t("restaurant.paused", { defaultValue: "Paused" })})
                        </span>
                      ) : null}
                      {i.soldOut ? (
                        <span className="ml-2 text-xs font-bold text-destructive">
                          ({t("restaurant.soldOut", { defaultValue: "Sold out" })})
                        </span>
                      ) : null}
                    </p>
                    <p className="text-sm">
                      {formatMoney(i.price, i.currency)} · {i.availableFrom}–{i.availableUntil}
                    </p>
                    {i.availablePortions != null ? (
                      <p className="text-xs text-muted-foreground">
                        {t("restaurant.availableQuantity", { defaultValue: "Available quantity" })}:{" "}
                        {Math.max(0, i.availablePortions - (i.soldCount || 0))}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={patchingId === i.id}
                      onClick={() => void onPatch(i, { paused: !i.paused })}
                      className="rounded-full border px-3 py-1.5 text-xs font-bold disabled:opacity-60"
                    >
                      {i.paused
                        ? t("restaurant.resume", { defaultValue: "Resume" })
                        : t("restaurant.pause", { defaultValue: "Pause" })}
                    </button>
                    <button
                      type="button"
                      disabled={patchingId === i.id}
                      onClick={() => void onPatch(i, { soldOut: !i.soldOut })}
                      className="rounded-full border px-3 py-1.5 text-xs font-bold disabled:opacity-60"
                    >
                      {i.soldOut
                        ? t("restaurant.markAvailable", { defaultValue: "Mark available" })
                        : t("restaurant.markSoldOut", { defaultValue: "Mark sold out" })}
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </RestaurantShell>
    </RestaurantPageGate>
  );
}
