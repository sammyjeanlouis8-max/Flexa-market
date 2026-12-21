// Shared vocabulary and checkout data. Rendering and file selection stay native to each client.
const words: Record<string, string[]> = {
  commission: ["Commission", "Commission", "Komisyon", "Comisión"],
  sellerNet: [
    "Stripe net at charge",
    "Net Stripe au paiement",
    "Nèt Stripe nan peman",
    "Neto de Stripe al cobrar",
  ],
  pending_payment: [
    "Pending payment",
    "En attente de paiement",
    "Ap tann peman",
    "Pendiente de pago",
  ],
  pending: ["Pending", "En attente", "Annatant", "Pendiente"],
  open: ["Open", "Ouvert", "Ouvè", "Abierta"],
  reviewed: ["Reviewed", "Examiné", "Verifye", "Revisada"],
  none: ["None", "Aucun", "Okenn", "Ninguno"],
  cancelled: ["Cancelled", "Annulé", "Anile", "Cancelado"],
  unverified: ["Unverified", "Non vérifié", "Poko verifye", "Sin verificar"],
  unconfigured: [
    "Not configured",
    "Non configuré",
    "Poko konfigire",
    "Sin configurar",
  ],
  verified: ["Verified", "Vérifié", "Verifye", "Verificado"],
  direct: ["Direct charge", "Paiement direct", "Peman dirèk", "Cobro directo"],
  partial_review: [
    "Partial refund under review",
    "Remboursement partiel en examen",
    "Ranbousman pasyèl anba revizyon",
    "Reembolso parcial en revisión",
  ],
  terms: [
    "The seller arranges delivery and must follow local licensing, insurance and transport rules.",
    "Le vendeur organise la livraison et respecte les règles locales de permis, d’assurance et de transport.",
    "Vandè a òganize livrezon an epi li dwe respekte règ lokal sou lisans, asirans ak transpò.",
    "El vendedor organiza la entrega y debe cumplir las normas locales de licencias, seguros y transporte.",
  ],
  radiusNotice: [
    "Delivery is unavailable with a radius until distance verification is configured.",
    "Livraison indisponible avec un rayon sans vérification des distances.",
    "Livrezon ak reyon pa disponib san verifikasyon distans.",
    "La entrega con radio requiere verificación de distancia.",
  ],
  hold: [
    "Payment unavailable until tax, seller and delivery checks are complete.",
    "Paiement bloqué en attendant les contrôles fiscaux, du vendeur et de livraison.",
    "Peman bloke jiskaske verifikasyon taks, vandè ak livrezon fini.",
    "Pago bloqueado hasta verificar impuestos, vendedor y entrega.",
  ],
  orders: ["Orders", "Commandes", "Kòmand", "Pedidos"],
  settings: [
    "Seller fulfillment",
    "Expédition du vendeur",
    "Livrezon vandè",
    "Envíos del vendedor",
  ],
  admin: [
    "Tax configuration",
    "Configuration fiscale",
    "Konfigirasyon taks",
    "Configuración fiscal",
  ],
  checkout: [
    "Review & checkout",
    "Vérifier et payer",
    "Verifye epi peye",
    "Revisar y pagar",
  ],
  pickup: [
    "Local pickup",
    "Retrait sur place",
    "Vin pran sou plas",
    "Recogida local",
  ],
  identityRequired: [
    "Seller delivery requires approved identity verification. An existing Flexa approval works here.",
    "La livraison par le vendeur exige une identité vérifiée. Une approbation Flexa existante est acceptée.",
    "Pou w livre kòm vandè, Flexa dwe verifye idantite w. Si w deja jwenn apwobasyon, li valab isit la.",
    "La entrega del vendedor requiere identidad verificada. Se acepta una aprobación previa de Flexa.",
  ],
  personal: [
    "Seller delivery",
    "Livraison par le vendeur",
    "Vandè a livre",
    "Entrega del vendedor",
  ],
  carrier: [
    "Delivery company",
    "Transporteur",
    "Konpayi livrezon",
    "Transportista",
  ],
  instructions: [
    "Instructions",
    "Instructions",
    "Enstriksyon",
    "Instrucciones",
  ],
  unattended: [
    "Leave my order at a safe location if I am unavailable.",
    "En mon absence, laisser ma commande en lieu sûr.",
    "Si mwen pa la, kite kòmand mwen an yon kote ki an sekirite.",
    "Si no estoy, dejar mi pedido en un lugar seguro.",
  ],
  street: [
    "Street and number",
    "Numéro et rue",
    "Ri ak nimewo",
    "Calle y número",
  ],
  region: [
    "State or region code",
    "Code de région",
    "Kòd rejyon",
    "Código de región",
  ],
  country: ["Country", "Pays", "Peyi", "País"],
  city: ["City", "Ville", "Vil", "Ciudad"],
  postal: ["Postal code", "Code postal", "Kòd postal", "Código postal"],
  hours: ["Business hours", "Horaires", "Orè", "Horario"],
  areas: [
    "Areas (FL/Miami, FL/Tampa)",
    "Zones (FL/Miami, FL/Tampa)",
    "Zòn (FL/Miami, FL/Tampa)",
    "Zonas (FL/Miami, FL/Tampa)",
  ],
  radiusKm: [
    "Radius in km, optional",
    "Rayon en km, facultatif",
    "Reyon an km, opsyonèl",
    "Radio en km, opcional",
  ],
  delivery: ["Delivery", "Livraison", "Livrezon", "Entrega"],
  freeFrom: [
    "Free from (optional)",
    "Gratuit à partir de",
    "Gratis depi",
    "Gratis a partir de",
  ],
  preparation: [
    "Preparation time",
    "Préparation",
    "Tan preparasyon",
    "Preparación",
  ],
  estimate: [
    "Delivery time",
    "Délai de livraison",
    "Tan livrezon",
    "Plazo de entrega",
  ],
  restrictions: [
    "Restrictions",
    "Restrictions",
    "Restriksyon",
    "Restricciones",
  ],
  save: ["Save", "Enregistrer", "Sove", "Guardar"],
  saved: ["Saved", "Enregistré", "Anrejistre", "Guardado"],
  quote: [
    "Calculate total",
    "Calculer le total",
    "Kalkile total",
    "Calcular total",
  ],
  subtotal: ["Products", "Produits", "Pwodwi", "Productos"],
  buyerFee: [
    "Service fee",
    "Frais de service",
    "Frè sèvis",
    "Tarifa de servicio",
  ],
  tax: ["Tax", "Taxe", "Taks", "Impuesto"],
  total: ["Total", "Total", "Total", "Total"],
  pay: [
    "Pay with Stripe",
    "Payer avec Stripe",
    "Peye ak Stripe",
    "Pagar con Stripe",
  ],
  unavailable: [
    "Checkout unavailable for this location or seller.",
    "Paiement indisponible pour ce lieu ou vendeur.",
    "Peman pa disponib pou kote sa a oswa vandè sa a.",
    "Pago no disponible para esta ubicación o vendedor.",
  ],
  loading: ["Loading…", "Chargement…", "Ap chaje…", "Cargando…"],
  empty: ["No orders yet", "Aucune commande", "Pa gen kòmand", "Sin pedidos"],
  error: [
    "Could not complete this action. Check the details and try again.",
    "Échec. Vérifiez les informations et réessayez.",
    "Sa pa mache. Verifye enfòmasyon yo epi eseye ankò.",
    "No se pudo completar. Compruebe los datos e inténtelo de nuevo.",
  ],
  reload: ["Refresh", "Actualiser", "Rechaje", "Actualizar"],
  report: [
    "Report a problem",
    "Signaler un problème",
    "Rapòte yon pwoblèm",
    "Informar de un problema",
  ],
  note: ["Details", "Détails", "Detay", "Detalles"],
  pin: [
    "Show PIN after inspecting your order",
    "Afficher le code après inspection",
    "Montre PIN apre ou fin verifye kòmand lan",
    "Mostrar PIN tras revisar el pedido",
  ],
  handover: ["Verify PIN", "Vérifier le code", "Verifye PIN", "Verificar PIN"],
  photo: [
    "I confirm the location. Take a photo without faces, IDs or interiors.",
    "Je confirme le lieu. Photo sans visages, documents ni intérieur.",
    "Mwen konfime kote a. Foto san figi, pyès idantite ni anndan kay.",
    "Confirmo la ubicación. Foto sin caras, documentos ni interiores.",
  ],
  proof: [
    "View delivery photo",
    "Voir la photo",
    "Gade foto livrezon",
    "Ver foto de entrega",
  ],
  eta: [
    "Arrival (YYYY-MM-DD HH:mm UTC)",
    "Arrivée (AAAA-MM-JJ HH:mm UTC)",
    "Lè rive (AAAA-MM-JJ HH:mm UTC)",
    "Llegada (AAAA-MM-DD HH:mm UTC)",
  ],
  number: [
    "Tracking number",
    "N° de suivi",
    "Nimewo swivi",
    "Número de seguimiento",
  ],
  confirmed: ["Confirm", "Confirmer", "Konfime", "Confirmar"],
  preparing: ["Preparing", "Préparation", "Ap prepare", "En preparación"],
  ready: [
    "Ready for pickup",
    "Prêt à retirer",
    "Pare pou vin pran",
    "Listo para recoger",
  ],
  shipped: ["Shipped", "Expédié", "Ekspedye", "Enviado"],
  out: ["Out for delivery", "En livraison", "Sou wout", "En reparto"],
  failed: [
    "Attempt failed",
    "Échec de livraison",
    "Tantativ echwe",
    "Intento fallido",
  ],
  rescheduled: ["Reschedule", "Reprogrammer", "Repwograme", "Reprogramar"],
  delivered: ["Delivered", "Livré", "Livre", "Entregado"],
  received: [
    "I received my order",
    "Commande reçue",
    "Mwen resevwa kòmand lan",
    "Recibí mi pedido",
  ],
  picked_up: ["Picked up", "Retiré", "Vin pran", "Recogido"],
  completed: ["Complete", "Terminer", "Fini", "Completar"],
  paid: ["Paid", "Payé", "Peye", "Pagado"],
  lost: ["Lost", "Perdu", "Pèdi", "Perdido"],
  returned: ["Returned", "Retourné", "Retounen", "Devuelto"],
  cancel: ["Cancellation", "Annulation", "Anilasyon", "Cancelación"],
  return: ["Return", "Retour", "Retou", "Devolución"],
  refund: ["Refund", "Remboursement", "Ranbousman", "Reembolso"],
  dispute: ["Dispute", "Litige", "Kontestasyon", "Disputa"],
  resolve: ["Resolve", "Résoudre", "Rezoud", "Resolver"],
  refund_pending: [
    "Request refund",
    "Demander remboursement",
    "Mande ranbousman",
    "Solicitar reembolso",
  ],
  registration: ["Registration", "Inscription", "Enskripsyon", "Registro"],
  provider: ["Provider", "Prestataire", "Founisè", "Proveedor"],
  collected: ["Collected", "Perçu", "Kolekte", "Cobrado"],
  refunded: ["Refunded", "Remboursé", "Ranbouse", "Reembolsado"],
  net: [
    "Net tax before remittance",
    "Taxe nette avant versement",
    "Taks nèt anvan vèsman",
    "Impuesto neto antes de remitir",
  ],
  filing: ["Filing", "Déclaration", "Deklarasyon", "Declaración"],
  remittance: ["Remittance", "Versement", "Vèsman", "Remisión"],
  enabled: ["Enabled", "Activé", "Aktive", "Activo"],
  inclusive: [
    "Tax included",
    "Taxe comprise",
    "Taks ladan",
    "Impuesto incluido",
  ],
  exclusive: ["Tax added", "Taxe ajoutée", "Taks anplis", "Impuesto añadido"],
  seller: ["Seller", "Vendeur", "Vandè", "Vendedor"],
  platform: ["Platform", "Plateforme", "Platfòm", "Plataforma"],
  missing: ["Not received", "Non reçu", "Pa resevwa", "No recibido"],
  wrong: ["Wrong item", "Mauvais article", "Move atik", "Producto incorrecto"],
  damaged: ["Damaged", "Endommagé", "Domaje", "Dañado"],
  unauthorized: [
    "Unauthorized drop-off",
    "Dépôt non autorisé",
    "Depoze san pèmisyon",
    "Entrega no autorizada",
  ],
  fraud: ["False evidence", "Fausse preuve", "Fo prèv", "Prueba falsa"],
  inspect: [
    "Inspect before sharing the PIN. You can still report delivery problems.",
    "Vérifiez avant de donner le code. Vous pouvez toujours signaler un problème.",
    "Verifye anvan ou bay PIN nan. Ou ka toujou rapòte yon pwoblèm.",
    "Revise antes de dar el PIN. Puede informar de problemas después.",
  ],
  private: [
    "Pickup address shared after payment",
    "Adresse de retrait après paiement",
    "Adrès retrè apre peman",
    "Dirección de recogida después del pago",
  ],
};
export function label(lang: string, key: string) {
  return (
    words[key]?.[["en", "fr", "ht", "es"].indexOf(lang.slice(0, 2))] ??
    words[key]?.[0] ??
    key.replaceAll("_", " ")
  );
}
export type Line = { sellerId: number; listingId: number; quantity?: number };
export function groupCart(cart: Line[]) {
  const groups = new Map<number, { id: number; qty: number }[]>();
  for (const line of cart) {
    const items = groups.get(line.sellerId) ?? [];
    items.push({ id: line.listingId, qty: line.quantity ?? 1 });
    groups.set(line.sellerId, items);
  }
  return [...groups].map(([seller, items]) => ({ seller, items }));
}
export function cartParam(cart: Line[]) {
  return cart
    .map((l) => [l.sellerId, l.listingId, l.quantity ?? 1].join("."))
    .join(",");
}
export function parseCart(value: string) {
  return value
    .split(",")
    .filter(Boolean)
    .map((v) => {
      const [sellerId, listingId, quantity] = v.split(".").map(Number);
      return { sellerId: sellerId!, listingId: listingId!, quantity };
    });
}
export type Field = {
  kind: "text" | "input" | "switch" | "button" | "photo" | "choice";
  label: string;
  key?: string;
  name?: string;
  value?: string | boolean;
  press?: () => void;
  set?: (v: string | boolean) => void;
  upload?: { id: string; version: number };
};
export type Section = { key: string; title: string; fields: Field[] };
export type Transport = (
  path: string,
  method?: string,
  body?: unknown,
) => Promise<any>;
type Values = Record<string, string | boolean>;
const locations = ["street", "city", "region", "postal"];
function minor(v: string | boolean | undefined) {
  if (v === "") return null;
  if (!/^\d+([,.]\d{1,2})?$/.test(String(v))) throw Error("INVALID_INPUT");
  return Math.round(Number(String(v).replace(",", ".")) * 100);
}
export function controller(
  mode: string,
  cart: Line[],
  lang: string,
  call: Transport,
  open: (url: string) => void,
  update: () => void,
  superAdmin: boolean,
) {
  const t = (k: string) => label(lang, k),
    groups = groupCart(cart);
  let values: Record<string, Values> = {},
    data: any,
    quote: any,
    loading = false,
    error = "",
    notice = "";
  const money = (n: number) =>
    new Intl.NumberFormat(lang, { style: "currency", currency: "USD" }).format(
      n / 100,
    );
  async function load() {
    if (mode === "checkout")
      data = await Promise.all(
        groups.map(async (g) => {
          const path =
            "/options/" +
            g.seller +
            "?items=" +
            g.items.map((i) => i.id).join(",");
          try {
            return { ...g, path, ...(await call(path)) };
          } catch {
            return { ...g, methods: [] };
          }
        }),
      );
    else data = await call(mode === "admin" ? "/admin/monitor" : "/" + mode);
  }
  async function run(fn: () => Promise<void>) {
    if (loading) return;
    loading = true;
    error = notice = "";
    update();
    try {
      await fn();
    } catch (e) {
      error = t(mode === "checkout" ? "unavailable" : "error");
    } finally {
      loading = false;
      update();
    }
  }
  const refresh = () =>
    run(async () => {
      values = {};
      quote = null;
      await load();
    });
  function sections(): Section[] {
    const result: Section[] = [];
    function card(title: string, key: string, initial: Values = {}) {
      const fields: Field[] = [];
      result.push({ key, title, fields });
      values[key] ??= initial;
      const v = values[key];
      function set(name: string, value: string | boolean) {
        if (loading) return;
        if (name === "method" || locations.includes(name)) v.unattended = false;
        v[name] = value;
        quote = null;
        notice = "";
        update();
      }
      function show(s: string) {
        fields.push({ kind: "text", label: s });
      }
      function input(
        name: string,
        kind: "input" | "switch" = "input",
        caption = t(name),
      ) {
        fields.push({
          kind,
          name,
          label: caption,
          value: v[name] ?? (kind === "input" ? "" : false),
          set: (value) => set(name, value),
        });
      }
      function choice(name: string, value: string) {
        fields.push({
          kind: "choice",
          label: t(value),
          value: v[name] === value,
          press: () => set(name, value),
        });
      }
      function button(name: string, fn: () => Promise<void>) {
        fields.push({ kind: "button", label: t(name), press: () => run(fn) });
      }
      function address(country: string) {
        return {
          country,
          ...Object.fromEntries(
            locations.map((n) => [n, String(v[n] ?? "").trim()]),
          ),
        };
      }
      async function write(path: string, body: unknown, method = "POST") {
        const response = await call(path, method, body);
        if (response?.ok === false) throw Error("INVALID_PIN");
        values = {};
        await load();
        notice = t("saved");
      }
      return { fields, v, input, button, choice, address, write, show };
    }
    if (!data) return result;
    if (mode === "settings") {
      const s = data.terms;
      const { v, input, button, address, write, show } = card(
        t("settings"),
        "settings",
        {
          ...s,
          ...s?.location,
          areas: s?.areas.join(", ") ?? "",
          delivery: String((s?.delivery ?? 0) / 100),
          freeFrom: s?.freeFrom == null ? "" : String(s.freeFrom / 100),
          radiusKm: s?.radiusKm ?? "",
        },
      );
      show(data.country + " · USD");
      show(t("terms"));
      if (v.radiusKm) show(t("radiusNotice"));
      input("pickup", "switch");
      if (data.personalEligible) input("personal", "switch");
      else show(t("identityRequired"));
      input("carrier", "switch");
      for (const n of [
        ...locations,
        "hours",
        "instructions",
        "preparation",
        "estimate",
        "restrictions",
        "areas",
        "radiusKm",
        "delivery",
        "freeFrom",
      ])
        input(n);
      button("save", () =>
        write(
          "/settings",
          {
            revision: data.revision,
            terms: {
              location: address(data.country),
              pickup: !!v.pickup,
              personal: !!data.personalEligible && !!v.personal,
              carrier: !!v.carrier,
              ...Object.fromEntries(
                [
                  "hours",
                  "instructions",
                  "preparation",
                  "estimate",
                  "restrictions",
                ].map((k) => [k, v[k] ?? ""]),
              ),
              areas: String(v.areas)
                .split(",")
                .map((n) => n.trim())
                .filter(Boolean),
              radiusKm: v.radiusKm ? Number(v.radiusKm) : null,
              delivery: minor(v.delivery),
              freeFrom: minor(v.freeFrom),
              currency: "USD",
            },
          },
          "PUT",
        ),
      );
    } else if (mode === "checkout") {
      for (const group of data) {
        const { v, input, button, choice, address, show } = card(
          t("seller") + " #" + group.seller,
          String(group.seller),
        );
        for (const item of group.items)
          show((group.titles?.[item.id] ?? "#" + item.id) + " × " + item.qty);
        if (!group.methods.length) {
          show(t("unavailable"));
          continue;
        }
        show(
          [
            group.city,
            group.hours,
            group.preparation,
            group.estimate,
            group.restrictions,
          ]
            .filter(Boolean)
            .join(" · "),
        );
        for (const method of group.methods) choice("method", method);
        if (!v.method) continue;
        if (v.method === "pickup") show(t("private"));
        else {
          show(group.country + " · " + group.areas.join(", "));
          for (const n of locations) input(n);
          input("instructions");
          if (v.method === "personal" && group.proof)
            input("unattended", "switch");
        }
        if (quote?.seller === group.seller) {
          for (const key of [
            "subtotal",
            "delivery",
            "buyerFee",
            "tax",
            "total",
          ])
            show(t(key) + " · " + money(quote[key]));
          show(t(quote.pricing));
          button("pay", async () => {
            const r = await call("/" + quote.id + "/pay", "POST", {});
            if (!/^https:\/\/checkout\.stripe\.com\//.test(r.url))
              throw Error();
            open(r.url);
          });
        } else
          button("quote", async () => {
            const key = group.key;
            const selection = {
              seller: group.seller,
              items: group.items.map(
                ({ id, qty }: { id: number; qty: number }) => ({ id, qty }),
              ),
              method: v.method,
              ...(v.method === "pickup"
                ? {}
                : {
                    destination: address(group.country),
                    instructions: v.instructions ?? "",
                    unattended: v.method === "personal" && !!v.unattended,
                  }),
            };
            quote = {
              ...(await call("/quote", "POST", { key, selection })),
              seller: group.seller,
            };
            group.key = (await call(group.path)).key;
          });
      }
    } else {
      const admin = mode === "admin";
      if (admin)
        for (const j of data.tax) {
          const { show, v, choice, button, input, write } = card(
            j.country + " · " + j.region,
            j.country + j.region,
            { liability: j.liability, pricing: j.pricing, enabled: j.enabled },
          );
          for (const k of [
            "registration",
            "provider",
            "filing",
            "remittance",
            "collected",
            "refunded",
            "net",
          ])
            show(
              t(k) +
                " · " +
                (j[k] == null
                  ? "—"
                  : ["collected", "refunded", "net"].includes(k)
                    ? money(Number(j[k]))
                    : t(j[k])),
            );
          if (j.errors.length) {
            show(t("hold"));
            show(j.errors.join(" · "));
          }
          if (superAdmin) {
            for (const a of ["seller", "platform"]) choice("liability", a);
            for (const a of ["inclusive", "exclusive"]) choice("pricing", a);
            input("enabled", "switch");
            button("save", () =>
              write(
                "/admin/jurisdiction",
                {
                  country: j.country,
                  region: j.region,
                  revision: j.revision,
                  ...v,
                },
                "PUT",
              ),
            );
          }
        }
      if (admin && superAdmin) {
        const { v, input, button, write } = card(
          t("country") + " · " + t("region"),
          "new",
        );
        input("country");
        input("region");
        button("save", () =>
          write(
            "/admin/region",
            {
              country: String(v.country ?? "").toUpperCase(),
              region: v.region,
            },
            "POST",
          ),
        );
      }
      const orders = admin ? data.orders : data;
      if (!orders.length) card(t("empty"), "empty");
      for (const r of orders) {
        const { v, show, fields, input, button, choice, write } = card(
          "#" + r.id.slice(0, 8) + " · " + t(r.method),
          r.id,
        );
        show(
          t(r.status) +
            " · " +
            money(r.total) +
            " · " +
            t("tax") +
            " " +
            money(r.tax),
        );
        if (r.role !== "buyer") {
          show(t("commission") + " · " + money(r.commission));
          show(
            t("sellerNet") +
              " · " +
              (r.sellerNet != null && r.settlementCurrency === "USD"
                ? money(r.sellerNet)
                : "—"),
          );
        }
        for (const item of r.items) show(item.title + " × " + item.qty);
        if (r.location)
          show(
            [
              r.location.street,
              r.location.city,
              r.location.region,
              r.location.postal,
              r.hours,
              r.instructions,
            ]
              .filter(Boolean)
              .join(" · "),
          );
        if (r.eta) show(new Date(r.eta).toLocaleString(lang));
        if (r.tracking)
          show(
            [r.tracking.carrier, r.tracking.number, r.tracking.url]
              .filter(Boolean)
              .join(" · "),
          );
        if (r.dispute !== "none" || r.refund !== "none")
          show(
            t("dispute") +
              " · " +
              t(r.dispute) +
              " / " +
              t("refund") +
              " · " +
              t(r.refund),
          );
        if (r.proof)
          button("proof", async () =>
            open(
              (await call((admin ? "/admin/" : "/") + r.id + "/evidence")).url,
            ),
          );
        const action = (to: string, extra = {}) =>
          write("/" + r.id + "/action", { version: r.version, to, ...extra });
        if (admin) {
          show(t(r.accountStatus));
          if (r.settings)
            show(
              [
                r.settings.location.city,
                r.settings.hours,
                r.settings.estimate,
                r.settings.restrictions,
              ]
                .filter(Boolean)
                .join(" · "),
            );
          for (const h of r.history ?? [])
            show(
              [
                new Date(h.at).toLocaleString(lang),
                h.actor,
                t(h.action),
                h.detail.reason,
                h.detail.note,
              ]
                .filter(Boolean)
                .join(" · "),
            );
          if (r.dispute === "open") {
            input("note");
            for (const decision of [
              "resolve",
              "refund_pending",
              "return",
              "cancel",
            ])
              button(decision, () =>
                write("/admin/" + r.id + "/review", {
                  version: r.version,
                  note: v.note,
                  decision,
                }),
              );
          }
          continue;
        }
        if (r.dispute !== "open" && r.refund === "none") {
          if (r.role === "buyer") {
            if (["ready", "out"].includes(r.status)) {
              show(t("inspect"));
              button("pin", async () => {
                const p = await call("/" + r.id + "/pin", "POST", {});
                notice = "PIN · " + p.pin;
                setTimeout(() => {
                  notice = "";
                  update();
                }, 30000);
              });
            }
            if (r.status === "shipped")
              button("received", () => action("received"));
            if (["delivered", "picked_up"].includes(r.status))
              button("completed", () => action("completed"));
          } else {
            const next: Record<string, string[]> = {
              paid: ["confirmed"],
              confirmed: ["preparing"],
              preparing: [
                r.method === "pickup"
                  ? "ready"
                  : r.method === "personal"
                    ? "out"
                    : "shipped",
              ],
              ready: ["failed"],
              out: ["failed"],
              shipped: ["failed", "lost", "returned"],
              failed: ["rescheduled", "returned"],
              rescheduled: ["preparing"],
            };
            if (["ready", "out"].includes(r.status)) {
              input("code", "input", "PIN");
              button("handover", () => action("handover", { pin: v.code }));
              if (r.status === "out" && r.unattended)
                fields.push({
                  kind: "photo",
                  label: t("photo"),
                  upload: { id: r.id, version: r.version },
                });
            }
            for (const to of next[r.status] ?? []) {
              const eta = ["shipped", "out", "rescheduled"].includes(to);
              if (eta) input("eta");
              if (to === "shipped") {
                input("carrier");
                input("number");
              }
              button(to, () =>
                action(to, {
                  ...(eta
                    ? {
                        eta: new Date(
                          String(v.eta).replace(" ", "T") + "Z",
                        ).toISOString(),
                      }
                    : {}),
                  ...(to === "shipped"
                    ? { carrier: v.carrier, number: v.number }
                    : {}),
                }),
              );
            }
          }
        }
        fields.push({
          kind: "choice",
          label: t("report"),
          value: !!v.report,
          press: () => {
            v.report = !v.report;
            update();
          },
        });
        if (v.report) {
          for (const k of [
            "missing",
            "wrong",
            "damaged",
            "pickup",
            "failed",
            "unauthorized",
            "fraud",
            "cancel",
            "return",
            "refund",
            "dispute",
          ])
            choice("reason", k);
          input("note");
          button("report", () =>
            action("report", { reason: v.reason, note: v.note }),
          );
        }
      }
    }
    for (const section of result) {
      const counts = new Map<string, number>();
      for (const f of section.fields) {
        const key = f.kind + "-" + (f.name ?? f.label);
        const n = counts.get(key) ?? 0;
        counts.set(key, n + 1);
        f.key = key + "-" + n;
      }
    }
    return result;
  }
  return {
    refresh,
    sections,
    run,
    get loading() {
      return loading;
    },
    get error() {
      return error;
    },
    get notice() {
      return notice;
    },
  };
}
