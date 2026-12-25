// Shared UI contract for native iOS/Android and web seller settings.
export type DeliverySettingsPayload = {
  originAddressId: number;
  enabled: boolean;
  maxMiles: number;
  freeMiles: number | null;
  currency: string;
  tiers: { fromMiles: number; toMiles: number; feeMinor: number }[];
};
export type DeliverySettingsResponse = {
  country: string;
  currency: string;
  currencyDecimals: number;
  settings: DeliverySettingsPayload | null;
  origins: {
    id: number;
    label: string;
    street: string;
    city: string;
    country: string;
  }[];
  needsReview: boolean;
  previewOnly: true;
};
export type DeliverySettingsForm = {
  originAddressId: number | null;
  enabled: boolean;
  maxMiles: string;
  freeMiles: string;
  tiers: { from: string; to: string; fee: string }[];
};

function parseUnsigned(value: string, decimals: number): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(normalized)) return null;
  const [whole, fraction = ""] = normalized.split(".");
  if (fraction.length > decimals) return null;
  const minor =
    Number(whole) * 10 ** decimals +
    Number(fraction.padEnd(decimals, "0") || "0");
  return Number.isSafeInteger(minor) ? minor : null;
}

export function settingsForm(
  data: DeliverySettingsResponse,
): DeliverySettingsForm {
  const saved = data.settings;
  return saved
    ? {
        originAddressId: saved.originAddressId,
        enabled: saved.enabled,
        maxMiles: String(saved.maxMiles),
        freeMiles: saved.freeMiles === null ? "" : String(saved.freeMiles),
        tiers: saved.tiers.map((tier) => ({
          from: String(tier.fromMiles),
          to: String(tier.toMiles),
          fee: (tier.feeMinor / 10 ** data.currencyDecimals).toFixed(
            data.currencyDecimals,
          ),
        })),
      }
    : {
        originAddressId: null,
        enabled: false,
        maxMiles: "",
        freeMiles: "",
        tiers: [],
      };
}

export function settingsPayload(
  form: DeliverySettingsForm,
  data: DeliverySettingsResponse,
): DeliverySettingsPayload | null {
  if (!data.origins.some((origin) => origin.id === form.originAddressId))
    return null;
  const max = parseUnsigned(form.maxMiles, 3);
  const free =
    form.freeMiles.trim() === "" ? null : parseUnsigned(form.freeMiles, 3);
  if (
    max === null ||
    max <= 0 ||
    max > 1_000_000 ||
    (form.freeMiles.trim() !== "" && free === null) ||
    (free !== null && free > max) ||
    form.tiers.length > 50
  )
    return null;
  let expected = free ?? 0;
  const tiers: DeliverySettingsPayload["tiers"] = [];
  for (const tier of form.tiers) {
    const from = parseUnsigned(tier.from, 3),
      to = parseUnsigned(tier.to, 3);
    const feeMinor = parseUnsigned(tier.fee, data.currencyDecimals);
    if (
      from === null ||
      to === null ||
      feeMinor === null ||
      feeMinor > 1_000_000_000 ||
      from !== expected ||
      to <= from ||
      to > max
    )
      return null;
    tiers.push({ fromMiles: from / 1000, toMiles: to / 1000, feeMinor });
    expected = to;
  }
  if (expected !== max) return null;
  return {
    originAddressId: form.originAddressId!,
    enabled: form.enabled,
    maxMiles: max / 1000,
    freeMiles: free === null ? null : free / 1000,
    currency: data.currency,
    tiers,
  };
}

const EN = {
  title: "Seller delivery settings",
  subtitle: "Distance, origin and rates",
  preview:
    "Preview configuration only. Saving does not change live checkout or orders.",
  origin: "Dispatch address",
  manage: "Manage dispatch addresses",
  noOrigin: "Add a dispatch address in your marketplace first.",
  enabled: "Available for personal delivery",
  max: "Maximum distance (miles)",
  free: "Free distance (miles, optional)",
  rates: "Rates by distance",
  help: "Cover the entire paid distance with contiguous tiers. Each upper limit is included. Leave free distance blank if none.",
  from: "From (miles)",
  to: "Through (miles)",
  fee: "Fee",
  add: "Add distance tier",
  remove: "Remove tier",
  save: "Save settings",
  saved: "Settings saved for preview.",
  invalid:
    "Select an origin and enter valid contiguous distance tiers and nonnegative fees in local currency.",
  review:
    "Your previous settings no longer match your marketplace or origin. Review and save again.",
  loading: "Loading…",
  retry: "Try again",
  signIn: "Sign in",
  error: "Could not load or save delivery settings.",
};
type Copy = typeof EN;
const COPY: Record<string, Copy> = {
  en: EN,
  ht: {
    title: "Paramèt livrezon machann",
    subtitle: "Distans, adrès depa ak tarif",
    preview:
      "Sa se yon konfigirasyon tès sèlman. Anrejistreman an pa chanje checkout ni kòmann aktyèl yo.",
    origin: "Adrès depa",
    manage: "Jere adrès depa yo",
    noOrigin: "Ajoute yon adrès depa nan peyi mache w la anvan.",
    enabled: "Disponib pou livre pèsonèlman",
    max: "Distans maksimòm (miles)",
    free: "Distans gratis (miles, opsyonèl)",
    rates: "Tarif selon distans",
    help: "Entèval yo dwe kouvri tout distans ki peye a san twou. Limit anwo chak entèval ladan. Kite distans gratis vid si pa genyen.",
    from: "Soti (miles)",
    to: "Jiska (miles)",
    fee: "Frè",
    add: "Ajoute yon entèval",
    remove: "Retire entèval",
    save: "Anrejistre paramèt yo",
    saved: "Paramèt anrejistre pou tès.",
    invalid:
      "Chwazi yon adrès epi mete entèval valab san twou ak frè ki pa negatif nan lajan lokal.",
    review:
      "Ansyen paramèt yo pa koresponn ak peyi mache a oswa adrès depa a. Verifye epi anrejistre ankò.",
    loading: "Ap chaje…",
    retry: "Eseye ankò",
    signIn: "Konekte",
    error: "Pa t kapab chaje oswa anrejistre paramèt livrezon yo.",
  },
  fr: {
    title: "Paramètres de livraison vendeur",
    subtitle: "Distance, adresse de départ et tarifs",
    preview:
      "Configuration de test uniquement. L’enregistrement ne modifie pas les commandes ni le paiement actuel.",
    origin: "Adresse de départ",
    manage: "Gérer les adresses de départ",
    noOrigin: "Ajoutez d’abord une adresse de départ dans votre pays.",
    enabled: "Disponible pour la livraison personnelle",
    max: "Distance maximale (miles)",
    free: "Distance gratuite (miles, facultatif)",
    rates: "Tarifs par distance",
    help: "Couvrez toute la distance payante par des tranches contiguës. Chaque limite supérieure est incluse. Laissez la distance gratuite vide si aucune.",
    from: "De (miles)",
    to: "Jusqu’à (miles)",
    fee: "Tarif",
    add: "Ajouter une tranche",
    remove: "Retirer la tranche",
    save: "Enregistrer",
    saved: "Paramètres enregistrés pour le test.",
    invalid:
      "Sélectionnez une adresse et saisissez des tranches contiguës et des tarifs non négatifs en devise locale.",
    review:
      "Les paramètres précédents ne correspondent plus au pays ou à l’adresse de départ. Vérifiez et enregistrez de nouveau.",
    loading: "Chargement…",
    retry: "Réessayer",
    signIn: "Se connecter",
    error: "Impossible de charger ou d’enregistrer les paramètres.",
  },
  es: {
    title: "Configuración de entrega del vendedor",
    subtitle: "Distancia, origen y tarifas",
    preview:
      "Solo configuración de prueba. Guardar no modifica el pago ni los pedidos actuales.",
    origin: "Dirección de origen",
    manage: "Gestionar direcciones de origen",
    noOrigin: "Añade primero una dirección de origen en tu país.",
    enabled: "Disponible para entrega personal",
    max: "Distancia máxima (millas)",
    free: "Distancia gratis (millas, opcional)",
    rates: "Tarifas por distancia",
    help: "Cubre toda la distancia de pago con intervalos contiguos. Se incluye cada límite superior. Deja la distancia gratis vacía si no existe.",
    from: "Desde (millas)",
    to: "Hasta (millas)",
    fee: "Tarifa",
    add: "Añadir intervalo",
    remove: "Quitar intervalo",
    save: "Guardar configuración",
    saved: "Configuración guardada para pruebas.",
    invalid:
      "Elige un origen e introduce intervalos contiguos y tarifas no negativas en moneda local.",
    review:
      "La configuración anterior ya no coincide con el país o la dirección de origen. Revísala y vuelve a guardar.",
    loading: "Cargando…",
    retry: "Reintentar",
    signIn: "Iniciar sesión",
    error: "No se pudo cargar o guardar la configuración.",
  },
};

export function deliverySettingsCopy(lang: string | undefined): Copy {
  return COPY[(lang ?? "en").toLowerCase().split("-")[0]!] ?? EN;
}

export async function deliverySettingsRequest(
  base: string,
  token: string,
  payload?: DeliverySettingsPayload,
): Promise<
  | DeliverySettingsResponse
  | { settings: DeliverySettingsPayload; previewOnly: true }
> {
  const response = await fetch(`${base}/market/delivery/settings`, {
    method: payload ? "PUT" : "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(payload ? { "Content-Type": "application/json" } : {}),
    },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result || result.previewOnly !== true) {
    throw new Error(
      typeof result?.error === "string"
        ? result.error
        : "Delivery settings unavailable",
    );
  }
  return result;
}
