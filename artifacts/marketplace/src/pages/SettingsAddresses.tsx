import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { useTranslation } from "react-i18next";
import { ChevronLeft, Loader2, MapPin, Plus, Shield, Star, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StreetAddressInput } from "@/components/StreetAddressInput";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  createUserAddress,
  deleteUserAddress,
  fetchUserAddresses,
  setDefaultUserAddress,
  updateUserAddress,
  type SavedUserAddress,
} from "@/lib/userAddressesApi";

const FOREST_GRADIENT = "linear-gradient(135deg, #146C43 0%, #0F5434 100%)";

export default function SettingsAddresses({ kind = "delivery" }: { kind?: "delivery" | "ship_from" } = {}) {
  const { user, token } = useAuth();
  const { t } = useTranslation();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [addresses, setAddresses] = useState<SavedUserAddress[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<SavedUserAddress | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    label: kind === "ship_from" ? "Warehouse / Depot" : "Home",
    fullName: "",
    phone: "",
    email: "",
    street: "",
    apartment: "",
    city: "",
    region: "",
    postalCode: "",
    country: "",
  });

  const load = async () => {
    if (!token) return;
    setLoading(true);
    try {
      const data = await fetchUserAddresses(token, kind);
      setAddresses(data.addresses);
    } catch (e: any) {
      toast({ title: e?.message || "Failed to load addresses", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [token, kind]);

  const savedCount = addresses.length;
  const defaultCount = useMemo(
    () => addresses.filter((a) => a.isDefault).length,
    [addresses],
  );

  if (!user || !token) {
    return (
      <div className="max-w-md mx-auto p-6 text-center">
        <p className="text-muted-foreground mb-4">{t("settings.loginRequired")}</p>
        <Link href="/auth/login"><Button>{t("auth.signIn")}</Button></Link>
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setCreating(true);
    setForm({
      label: kind === "ship_from" ? "Warehouse / Depot" : "Home",
      fullName: user.name || "",
      phone: user.phone || "",
      email: user.email || "",
      street: "",
      apartment: "",
      city: user.location || "",
      region: user.state || "",
      postalCode: "",
      country: user.country || "",
    });
  };

  const openEdit = (a: SavedUserAddress) => {
    setCreating(false);
    setEditing(a);
    setForm({
      label: a.label,
      fullName: a.fullName,
      phone: a.phone,
      email: a.email || "",
      street: a.street,
      apartment: a.apartment || "",
      city: a.city,
      region: a.region,
      postalCode: a.postalCode || "",
      country: a.country,
    });
  };

  const save = async () => {
    setBusy(true);
    try {
      const payload = {
        kind,
        label: form.label,
        fullName: form.fullName,
        phone: form.phone,
        email: form.email || undefined,
        street: form.street,
        apartment: form.apartment || undefined,
        city: form.city,
        region: form.region,
        postalCode: form.postalCode || undefined,
        country: form.country,
        isDefault: addresses.length === 0,
      };
      if (editing) {
        await updateUserAddress(token, editing.id, payload);
        toast({ title: t("checkout.addressUpdated", { defaultValue: "Address updated" }) });
      } else {
        await createUserAddress(token, payload);
        toast({ title: t("checkout.addressSaved", { defaultValue: "Address saved" }) });
      }
      setEditing(null);
      setCreating(false);
      await load();
    } catch (e: any) {
      toast({ title: e?.message || "Save failed", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 md:px-6 pb-24">
      <div
        className="rounded-2xl p-5 mb-5 text-white shadow-sm -mx-4 md:-mx-6 md:mx-0 mt-0 md:mt-4"
        style={{ background: FOREST_GRADIENT }}
      >
        <button
          type="button"
          onClick={() => setLocation(kind === "ship_from" ? "/settings/delivery" : "/settings")}
          className="flex items-center gap-1 text-sm text-white/85 hover:text-white mb-3"
        >
          <ChevronLeft className="h-4 w-4" /> {t("settings.backToSettings")}
        </button>
        <p className="text-[11px] font-extrabold uppercase tracking-wider text-white/75">
          {t("settings.title", { defaultValue: "Settings" })}
        </p>
        <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-1">
          {kind === "ship_from" ? t("checkout.shipFromAddresses", { defaultValue: "Dispatch addresses" }) : t("checkout.savedAddresses", { defaultValue: "Delivery addresses" })}
        </h1>
        <p className="text-sm text-white/85 mt-2 max-w-md leading-relaxed">
          {kind === "ship_from" ? t("checkout.shipFromHint", { defaultValue: "Private seller dispatch origins." }) : t("checkout.savedAddressesHint", {
            defaultValue: "Saved on your account — reused automatically at checkout on every device.",
          })}
        </p>
        {!loading && savedCount > 0 ? (
          <div className="grid grid-cols-2 gap-2 mt-4">
            <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5">
              <p className="text-lg font-black tabular-nums">{savedCount}</p>
              <p className="text-[11px] font-bold text-white/85">
                {t("checkout.savedCount", { defaultValue: "Saved" })}
              </p>
            </div>
            <div className="rounded-xl border border-white/20 bg-white/10 px-3 py-2.5">
              <p className="text-lg font-black tabular-nums">{defaultCount}</p>
              <p className="text-[11px] font-bold text-white/85">
                {t("checkout.default", { defaultValue: "Default" })}
              </p>
            </div>
          </div>
        ) : null}
        <div className="flex items-center gap-1.5 mt-4 text-[11px] font-semibold text-white/80">
          <Shield className="h-3.5 w-3.5 shrink-0" />
          {t("checkout.addressesTrust", {
            defaultValue: "Encrypted in transit — only used for delivery and checkout.",
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 mb-4">
        <p className="text-sm text-muted-foreground">
          {loading
            ? t("common.loading", { defaultValue: "Loading…" })
            : savedCount
              ? t("checkout.addressListCount", {
                  defaultValue: "{{count}} address(es) on file",
                  count: savedCount,
                })
              : null}
        </p>
        <Button onClick={openCreate} data-testid="button-add-address-settings" className="bg-[#146C43] hover:bg-[#0F5434]">
          <Plus className="h-4 w-4 mr-1" /> {t("listing.addNewAddress", { defaultValue: "Add" })}
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-muted-foreground py-8">
          <Loader2 className="h-4 w-4 animate-spin" /> {t("common.loading", { defaultValue: "Loading…" })}
        </div>
      ) : addresses.length === 0 && !creating ? (
        <Card className="p-8 text-center space-y-4 border-dashed border-emerald-200 bg-emerald-50/40">
          <div className="mx-auto h-14 w-14 rounded-2xl bg-[#ECFDF5] flex items-center justify-center">
            <MapPin className="h-7 w-7 text-[#146C43]" />
          </div>
          <div className="space-y-2">
            <p className="font-bold text-foreground">
              {kind === "ship_from" ? t("checkout.noShipFrom", { defaultValue: "No dispatch addresses yet." }) : t("checkout.noSavedAddresses", { defaultValue: "No saved delivery addresses yet." })}
            </p>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              {kind === "ship_from" ? t("checkout.addShipFrom", { defaultValue: "Add the address where your packages leave from." }) : t("checkout.noSavedAddressesHint", {
                defaultValue: "Add your home or office so checkout stays one tap away.",
              })}
            </p>
          </div>
          <Button onClick={openCreate} className="rounded-xl bg-[#146C43] hover:bg-[#0F5434]">
            {t("listing.addNewAddress", { defaultValue: "Add New Address" })}
          </Button>
        </Card>
      ) : (
        <div className="space-y-3">
          {addresses.map((a) => (
            <Card
              key={a.id}
              className={cn(
                "p-4 shadow-sm",
                a.isDefault && "border-[#A7F3D0] border-2 bg-[#ECFDF5]/60",
              )}
            >
              <div className="flex items-start gap-3">
                <div className="mt-1 h-9 w-9 rounded-xl bg-emerald-50 flex items-center justify-center shrink-0">
                  <MapPin className="h-4 w-4 text-[#146C43]" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold">{a.label}</p>
                    {a.isDefault && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full">
                        <Star className="h-3 w-3 fill-emerald-700 text-emerald-700" />
                        {t("checkout.default", { defaultValue: "Default" })}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-medium mt-0.5">{a.fullName}</p>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {a.street}{a.apartment ? `, ${a.apartment}` : ""}, {a.city}, {a.region}
                    {a.postalCode ? ` ${a.postalCode}` : ""} · {a.country}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">{a.phone}</p>
                </div>
                <div className="flex flex-col gap-1 shrink-0">
                  <Button size="sm" variant="outline" onClick={() => openEdit(a)}>
                    {t("buttons.edit", { defaultValue: "Edit" })}
                  </Button>
                  {!a.isDefault && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-emerald-800"
                      onClick={async () => {
                        await setDefaultUserAddress(token, a.id);
                        await load();
                      }}
                    >
                      <Star className="h-3.5 w-3.5 mr-1" />
                      {t("checkout.setDefault", { defaultValue: "Default" })}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-600"
                    onClick={async () => {
                      if (!confirm(t("checkout.confirmDeleteAddress", { defaultValue: "Delete this address?" }))) return;
                      await deleteUserAddress(token, a.id);
                      await load();
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {(creating || editing) && (
        <Card className="p-4 space-y-3 mt-4 border-emerald-100 shadow-sm" data-testid="settings-address-form">
          <h2 className="font-bold">
            {editing
              ? t("checkout.editAddress", { defaultValue: "Edit address" })
              : t("listing.addNewAddress", { defaultValue: "Add New Address" })}
          </h2>
          {([
            ["label", t("checkout.addressLabel", { defaultValue: "Label" })],
            ["fullName", t("listing.fullName")],
            ["phone", t("listing.phoneLabel")],
            ["email", t("listing.emailLabel")],
            ["country", t("auth.country", { defaultValue: "Country" })],
            ["street", t("listing.streetAddress")],
            ["apartment", t("checkout.apartment", { defaultValue: "Apartment" })],
            ["city", t("listing.cityLabel")],
            ["region", t("listing.regionLabel")],
            ["postalCode", t("listing.zipLabel")],
          ] as const).map(([key, label]) => (
            <div key={key} className="space-y-1">
              <Label>{label}</Label>
              {key === "street" ? <StreetAddressInput value={form.street} country={form.country} token={token}
                disabled={busy} onChange={value => setForm(f => ({...f, street: value}))}
                onSelect={a => setForm(f => ({...f, street: a.street, city: a.city, region: a.region, postalCode: a.postalCode}))} />
                : <Input value={form[key]} onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))} />}
            </div>
          ))}
          <div className="flex gap-2">
            <Button onClick={() => void save()} disabled={busy} data-testid="button-save-settings-address" className="bg-[#146C43] hover:bg-[#0F5434]">
              {busy ? t("buttons.saving", { defaultValue: "Saving…" }) : t("buttons.save", { defaultValue: "Save" })}
            </Button>
            <Button variant="outline" onClick={() => { setCreating(false); setEditing(null); }}>
              {t("buttons.cancel")}
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}