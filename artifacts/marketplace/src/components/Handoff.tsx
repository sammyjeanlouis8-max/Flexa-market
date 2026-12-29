import { handoffLocalTime } from "../../../../lib/marketplace-policy/handoff-window";
import { useAuth } from "@/contexts/auth";
function base() {
  return "/api";
}
function focusOn(f: () => void) {
  window.addEventListener("focus", f);
  return () => window.removeEventListener("focus", f);
}
function Popup({ children, close }: Props & { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label="Kòmann ou"
      className="m-auto w-full max-w-md rounded-3xl p-4 backdrop:bg-black/60 max-h-[90vh] overflow-auto"
    >
      {children}
    </dialog>
  );
}
function Panel({ children }: Props) {
  return (
    <section className="rounded-2xl border border-emerald-100 bg-white shadow-sm p-5 my-3 space-y-3">
      {children}
    </section>
  );
}
function Heading({ children }: Props) {
  return <h3 className="font-bold text-lg text-emerald-950">{children}</h3>;
}
function Line({ children }: Props) {
  return (
    <p className="text-sm leading-6 text-slate-700 break-words">{children}</p>
  );
}
function Photo({ uri }: { uri: string }) {
  return (
    <img
      src={uri}
      alt="Foto kòmann nan"
      className="w-full max-h-72 object-contain rounded-xl bg-slate-50"
    />
  );
}
function Field({ hint, value, change, limit }: Input) {
  return (
    <input
      aria-label={hint}
      value={value}
      onChange={(e) => change(e.target.value)}
      maxLength={limit}
      placeholder={hint}
      className="block w-full p-3 rounded-xl border bg-white text-slate-900"
    />
  );
}
function Button({ label, on, off, selected }: Choice) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={off}
      onClick={on}
      className={
        "block w-full rounded-xl p-3 font-semibold disabled:opacity-50 " +
        (selected
          ? "bg-emerald-800 text-white"
          : "bg-emerald-50 text-emerald-900 hover:bg-emerald-100")
      }
    >
      {selected ? "✓ " : ""}
      {label}
    </button>
  );
}
function locationAtDrop() {
  return new Promise((resolve) =>
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) =>
        resolve({ lat: c.latitude, lng: c.longitude, accuracy: c.accuracy }),
      () => resolve(null),
      { maximumAge: 0, timeout: 10000, enableHighAccuracy: true },
    ),
  );
}
async function capture() {
  const file = await new Promise<File | undefined>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.capture = "environment";
    input.onchange = () => resolve(input.files?.[0]);
    input.addEventListener("cancel", () => resolve(undefined));
    input.click();
  });
  if (!file) return;
  const img = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const ratio = Math.min(1, 1280 / Math.max(img.width, img.height));
  canvas.width = img.width * ratio;
  canvas.height = img.height * ratio;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("Kamera a pa disponib.");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return canvas.toDataURL("image/jpeg", 0.72).split(",")[1];
}
import React, { useState, useEffect, useRef, type ReactNode } from "react";
type Order = {
  id: number;
  stage: string;
  buyer: boolean;
  seller: boolean;
  active: boolean;
  title: string;
  image?: string;
  amount: number;
  currency: string;
  paid: boolean;
  address: string;
  photos: Record<string, string>;
  doorstep: boolean;
  unit?: string;
  instructions?: string;
  gateCode?: string;
  gateCodeEnabled?: boolean;
  deliveryWindowStart?: string;
  deliveryWindowEnd?: string;
  deliverySeller?: { name: string; avatar?: string | null };
  pin?: string;
  place?: string;
  note?: string;
  hidden?: boolean;
  delivered?: string;
  release?: string;
  rating?: number;
  decision?: string;
  claim?: string;
  complaint?: string;
  review?: string;
  shared?: boolean;
  follow?: boolean;
  gps?: { lat: number; lng: number; time: string; accuracy: number };
};
type Props = { children?: ReactNode };
type Choice = {
  label: string;
  on: () => void;
  off?: boolean;
  selected?: boolean;
};
type Input = {
  hint: string;
  value: string;
  change: (s: string) => void;
  limit?: number;
};
const labels: Record<string, string> = {
  ready: "Pou aksepte",
  accepted: "Aksepte",
  preparing: "An preparasyon",
  enroute: "Sou wout",
  arrived: "Rive",
  delivered: "Livre",
  front: "Devan pòt la",
  left: "Agoch pòt la",
  right: "Adwat pòt la",
  other: "Lòt kote",
  hand: "An men",
  building: "Nimewo bilding nan",
  door: "Pòt la ak pakè a",
  reference: "Foto referans achtè a pataje",
  claim: "Foto reklamasyon an",
  open: "Reklamasyon an ap tann verifikasyon",
  dismissed: "Reklamasyon an fèmen",
  refund_review: "Ranbousman an ap tann verifikasyon",
};
const when = (stamp: string) => new Date(stamp).toLocaleString();
async function call<T>(token: string, path: string, body?: object): Promise<T> {
  const r = await fetch(base() + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await r.json();
  if (!r.ok)
    throw Error(
      result.error === "VERIFY_IDENTITY"
        ? "Verifye idantite w anvan w fè livrezon."
        : result.error || "Eseye ankò.",
    );
  return result;
}
export function Handoff(props: {
  id: number;
  admin?: boolean;
  refresh?: () => void;
  close?: () => void;
}) {
  const { token, user } = useAuth();
  return token && user ? (
    <Detail key={user.id + "-" + props.id} {...props} token={token} />
  ) : null;
}
function Detail({
  id,
  admin,
  refresh,
  close,
  token,
}: {
  id: number;
  admin?: boolean;
  refresh?: () => void;
  close?: () => void;
  token: string;
}) {
  const path = (admin ? "/admin" : "") + "/handoffs/" + id;
  const [o, set] = useState<Order | null>(null),
    [busy, lock] = useState(false),
    [err, error] = useState("");
  const [unit, U] = useState(""),
    [instructions, I] = useState(""),
    [gateCode, G] = useState(""),
    [windowStart, WS] = useState(""),
    [windowEnd, WE] = useState(""),
    [door, D] = useState(false),
    [hidden, H] = useState(false),
    [checked, C] = useState(false),
    [place, P] = useState("front"),
    [note, N] = useState(""),
    [pin, K] = useState(""),
    [reason, R] = useState(""),
    [photo, F] = useState(""),
    [sure, S] = useState(false);
  const [retry, Q] = useState<{ kind: string; photo: string } | null>(null);
  const working = useRef(false);
  async function load(init = false) {
    const item = await call<Order>(token, path);
    set(item);
    if (init) {
      U(item.unit ?? "");
      I(item.instructions ?? "");
      G(item.gateCode ?? "");
      D(item.doorstep);
    }
  }
  useEffect(() => {
    void load(true).catch((e) => error(e.message));
  }, [token, path]);
  async function run(fn: () => Promise<void>) {
    if (working.current) return;
    working.current = true;
    lock(true);
    error("");
    try {
      await fn();
    } catch (e) {
      error(e instanceof Error ? e.message : "Eseye ankò.");
    } finally {
      lock(false);
      working.current = false;
    }
  }
  function save(action: string, data: Record<string, unknown> = {}) {
    void run(async () => {
      const gps =
        action === "finish" ? await locationAtDrop().catch(() => null) : null;
      await call(token, path + (admin ? "/review" : ""), {
        action,
        ...data,
        gps,
      });
      await load();
      refresh?.();
      if (["rate", "report", "decision"].includes(action)) close?.();
    });
  }
  async function sendPhoto(item: { kind: string; photo: string }) {
    Q(item);
    await call(token, path, { action: "photo", ...item });
    Q(null);
    await load();
  }
  function take(kind: string) {
    void run(async () => {
      const photo = await capture();
      if (!photo) return;
      if (kind === "claim") {
        F(photo);
        return;
      }
      if (kind === "door") C(false);
      if (kind === "building") H(false);
      await sendPhoto({ kind, photo });
    });
  }
  const button = (
    label: string,
    on: () => void,
    off = false,
    selected = false,
  ) => (
    <Button
      key={label}
      label={label}
      off={busy || off}
      selected={selected}
      on={on}
    />
  );
  const reload = () => void run(() => load(!o));
  if (!o)
    return (
      <Panel>
        <Line>{err || "N ap chaje kòmann nan…"}</Line>
        {err ? button("Eseye ankò", reload) : null}
      </Panel>
    );
  const live = o.active && !o.claim && o.decision !== "yes";
  const due =
    o.release &&
    !o.paid &&
    o.decision !== "yes" &&
    (!o.claim || o.claim === "dismissed");
  return (
    <Panel>
      <Heading>
        Livrezon #{id} · {labels[o.stage]}
      </Heading>
      {o.image ? <Photo uri={o.image} /> : null}
      <Line>{o.title}</Line>
      {o.buyer && o.deliverySeller ? <>
        <Heading>Vandè k ap livre: {o.deliverySeller.name}</Heading>
        {o.deliverySeller.avatar ? <Photo uri={o.deliverySeller.avatar} /> : null}
      </> : null}
      {o.deliveryWindowStart && o.deliveryWindowEnd ? <Line>Livrezon prevwa: {when(o.deliveryWindowStart)} – {when(o.deliveryWindowEnd)}</Line> : null}
      {o.seller && live && o.gateCode ? <Heading>Kòd baryè: {o.gateCode}</Heading> : null}
      <Heading>
        {o.address} {o.unit ? " · " + o.unit : ""}
      </Heading>
      <Line>
        {o.doorstep ? "Depo devan pòt la otorize" : "Remiz an men"}{" "}
        {o.instructions || ""}
      </Line>
      {o.pin ? (
        <Heading>Kòd ou se {o.pin}. Bay li lè w resevwa pakè a sèlman.</Heading>
      ) : null}
      {o.delivered ? (
        <Line>
          {when(o.delivered)} · {labels[o.place ?? ""]} {o.note}
        </Line>
      ) : null}
      {o.hidden ? <Line>Nimewo bilding nan pa t vizib.</Line> : null}
      {Object.entries(o.photos).map(([k, url]) => (
        <React.Fragment key={k}>
          <Line>{labels[k]}</Line>
          <Photo uri={url} />
        </React.Fragment>
      ))}
      {o.claim ? (
        <Line>
          {labels[o.claim]} · {o.complaint} {o.review}
        </Line>
      ) : null}
      {o.paid ? (
        <Line>Peman libere</Line>
      ) : o.decision === "yes" ? (
        <Line>Konfimasyon final anrejistre. Peman an ap trete.</Line>
      ) : due && o.release ? (
        <Line>Dat peman ki prevwa a se {when(o.release)}.</Line>
      ) : null}
      {live && o.buyer && ["ready", "accepted"].includes(o.stage) ? (
        <>
          {button("Resevwa an men", () => D(false), false, !door)}
          {button("Mwen otorize depo devan pòt la", () => D(true), false, door)}
          <Field
            hint="Nimewo pòt oswa apatman"
            change={U}
            value={unit}
            limit={40}
          />
          <Field
            hint="Enstriksyon (pa mete kòd baryè isit la)"
            change={I}
            value={instructions}
            limit={320}
          />
          {o.gateCodeEnabled ? <Field hint="Kòd baryè (opsyonèl, separe ak PIN)" value={gateCode} change={G} limit={64} /> : null}
          {button("Anrejistre chwa mwen", () =>
            save("preference", { doorstep: door, unit, instructions, ...(o.gateCodeEnabled ? { gateCode } : {}) }),
          )}
        </>
      ) : null}
      {o.seller && live ? (
        <>
          {["accepted", "preparing"].includes(o.stage) && !o.deliveryWindowStart ? <>
            <Line>Fikse fenèt livrezon an nan lè lokal ou.</Line>
            <Field hint="Kòmansman (YYYY-MM-DD HH:mm)" value={windowStart} change={WS} limit={16} />
            <Field hint="Fen (YYYY-MM-DD HH:mm)" value={windowEnd} change={WE} limit={16} />
            {button("Anrejistre lè livrezon", () => {
              const start = handoffLocalTime(windowStart), end = handoffLocalTime(windowEnd);
              if (!start || !end) { error("Antre dat ak lè valid: YYYY-MM-DD HH:mm."); return; }
              save("schedule", { start, end });
            })}
          </> : null}
          {o.stage === "ready"
            ? button("Aksepte kòmann nan", () => save("accept"))
            : null}
          {o.stage === "accepted"
            ? button("Kòmanse prepare", () => save("prepare"))
            : null}
          {o.stage === "preparing"
            ? button("Mwen sou wout", () => save("depart"))
            : null}
          {o.doorstep && ["enroute", "arrived"].includes(o.stage) && !retry
            ? button("Pran foto nimewo bilding nan", () => take("building"))
            : null}
          {o.stage === "enroute"
            ? button("Mwen rive", () => save("arrive"), !!retry)
            : null}
          {retry ? (
            <>
              <Line>Foto an atant. Kite ekran an ouvè.</Line>
              <Photo uri={"data:image/jpeg;base64," + retry.photo} />
              {button(
                "Voye foto a ankò",
                () => void run(() => sendPhoto(retry)),
              )}
              {button("Retire foto ki an atant lan", () => Q(null))}
            </>
          ) : null}
          {o.stage === "arrived" ? (
            <>
              {o.doorstep ? (
                <>
                  {!o.photos.building
                    ? button(
                        "Nimewo bilding nan pa vizib",
                        () => H(!hidden),
                        false,
                        hidden,
                      )
                    : null}
                  {button(
                    "Pran foto nimewo pòt la ak pakè a",
                    () => take("door"),
                    !!retry,
                  )}
                  <Heading>Kote mwen depoze pakè a</Heading>
                  {["front", "left", "right", "other"].map((k) =>
                    button(labels[k]!, () => P(k), false, place === k),
                  )}
                  <Field
                    hint="Presize kote a"
                    value={note}
                    change={N}
                    limit={200}
                  />
                  {button(
                    "Mwen verifye nimewo pòt la ak adrès la",
                    () => C(!checked),
                    !o.photos.door,
                    checked,
                  )}
                </>
              ) : (
                <Field
                  hint="Kòd 6 chif achtè a"
                  value={pin}
                  change={K}
                  limit={6}
                />
              )}
              <Line>
                Si w bay pèmisyon, Flexa ap anrejistre pozisyon GPS la lè w
                konfime livrezon an.
              </Line>
              {button(
                "Konfime livrezon an",
                () => save("finish", { hidden, checked, place, note, pin }),
                !!retry ||
                  (o.doorstep
                    ? !checked ||
                      !o.photos.door ||
                      (!hidden && !o.photos.building) ||
                      ((place === "other" || (hidden && !o.photos.building)) && !note.trim())
                    : pin.length !== 6),
              )}
            </>
          ) : null}
        </>
      ) : null}
      {o.buyer && live && o.stage === "delivered" ? (
        <>
          {!o.rating ? (
            <>
              <Heading>Èske w satisfè ak livrezon an?</Heading>
              {[
                "Pa satisfè ditou",
                "Pa satisfè",
                "Ant de",
                "Satisfè",
                "Trè satisfè",
              ].map((label, k) =>
                button(label, () => save("rate", { rating: k + 1 })),
              )}
            </>
          ) : null}
          {o.follow ? (
            <>
              <Heading>Èske w toujou satisfè ak kòmann sa a?</Heading>
              <Line>
                Si w konfime, Flexa ap otorize peman {o.amount} {o.currency} pou
                machann nan. Ou p ap ka mande retou nan app la apre sa.
              </Line>
              {button(
                sure ? "Konfime peman an epi fèmen retou" : "Wi, mwen satisfè",
                () =>
                  sure
                    ? save("decision", { choice: "yes", consent: true })
                    : S(true),
              )}
              {button("Non", () => save("decision", { choice: "no" }))}
              {button("Inyore", () => save("decision", { choice: "ignore" }))}
            </>
          ) : null}
          <Heading>Rapòte yon pwoblèm</Heading>
          {button("Mwen poko resevwa kòmann nan", () =>
            R("Mwen poko resevwa kòmann nan."),
          )}
          <Field
            hint="Eksplike pwoblèm nan"
            value={reason}
            change={R}
            limit={600}
          />
          {button("Ajoute foto si w vle", () => take("claim"))}
          {photo ? <Photo uri={"data:image/jpeg;base64," + photo} /> : null}
          {button(
            "Voye reklamasyon an",
            () => save("report", { reason, photo }),
            !reason.trim(),
          )}
        </>
      ) : null}
      {o.buyer && o.doorstep && o.unit && (o.rating ?? 0) >= 4 && !o.claim ? (
        <>
          <Line>
            Si w dakò, yon lòt machann k ap livre pou ou nan menm apatman an ka
            wè foto pòt sa a ak tout sa ki vizib ladan l. Ou ka retire pèmisyon
            an nenpòt lè.
          </Line>
          {button(
            o.shared ? "Sispann pataje foto a" : "Pataje foto pòt sa a",
            () => save("share", { enabled: !o.shared }),
          )}
        </>
      ) : null}
      {admin ? (
        <>
          <Line>
            {o.gps
              ? "GPS · " +
                o.gps.lat +
                ", " +
                o.gps.lng +
                " ± " +
                Math.round(o.gps.accuracy) +
                " m · " +
                when(o.gps.time)
              : "Pa gen pozisyon GPS pou depo sa a."}
          </Line>
          {o.claim === "open" ? (
            <>
              <Field
                hint="Rezon desizyon an"
                value={reason}
                change={R}
                limit={600}
              />
              {button(
                "Fèmen plent lan san ranbousman",
                () => save("review", { choice: "dismissed", reason }),
                reason.trim().length < 5,
              )}
              {button(
                "Kenbe peman pou egzamen ranbousman",
                () => save("review", { choice: "refund_review", reason }),
                reason.trim().length < 5,
              )}
            </>
          ) : null}
        </>
      ) : null}
      {err ? <Line>{err}</Line> : null}
      {button("Rafrechi", reload)}
    </Panel>
  );
}
export function AdminHandoffs() {
  const { token, user } = useAuth();
  const [items, set] = useState<
      { order_id: number; stage: string; claim?: string }[]
    >([]),
    [current, select] = useState(0),
    [msg, error] = useState("");
  useEffect(() => {
    set([]);
    select(0);
  }, [user?.id]);
  async function view(before = 0) {
    if (!token) return;
    try {
      error("");
      const rows = await call<typeof items>(
        token,
        "/admin/handoffs?before=" + before,
      );
      set(before ? [...items, ...rows] : rows);
      if (!rows.length) error("Pa gen lòt livrezon.");
    } catch (e) {
      error("Lis la pa disponib.");
    }
  }
  return (
    <Panel>
      <Heading>Prèv livrezon machann yo</Heading>
      <Button label="Chaje livrezon yo" on={() => void view()} />
      {msg ? <Line>{msg}</Line> : null}
      {current ? (
        <>
          <Button label="Fèmen detay yo" on={() => select(0)} />
          <Handoff admin id={current} refresh={() => void view()} />
        </>
      ) : (
        items.map((i) => (
          <Button
            key={i.order_id}
            label={"#" + i.order_id + " · " + labels[i.claim || i.stage]}
            on={() => select(i.order_id)}
          />
        ))
      )}
      {!current && items.length >= 50 ? (
        <Button
          label="Montre plis"
          on={() => void view(items[items.length - 1]!.order_id)}
        />
      ) : null}
    </Panel>
  );
}
export function HandoffInbox() {
  const { token, user } = useAuth();
  const [id, show] = useState(0);
  useEffect(() => {
    show(0);
    if (!token || !user) return;
    let active = true;
    const query = () =>
      void call<{ order_id: number } | null>(token, "/handoffs/pending")
        .then((p) => {
          if (active) show(p?.order_id ?? 0);
        })
        .catch(() => {});
    query();
    const off = focusOn(query);
    return () => {
      active = false;
      off();
    };
  }, [token, user?.id]);
  const close = () => show(0);
  if (!id || !token) return null;
  return (
    <Popup close={close}>
      <Button label="Fèmen" on={close} />
      <Handoff id={id} close={close} />
    </Popup>
  );
}
