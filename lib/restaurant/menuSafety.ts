// Only daily stock records can be purchased. A retained snapshot is for browsing
// while a failed refresh is awaiting a valid server response.
type Entry = {
  id: number;
  catalogOnly?: boolean;
  paused?: boolean;
  soldOut: boolean;
  orderableNow?: boolean;
  acceptsReservations?: boolean;
};

export function mayUseDish(
  dish: Entry,
  mode: "order" | "reserve",
  service: { fresh: boolean; open: boolean; reservations?: boolean },
) {
  if (
    !service.fresh ||
    !Number.isSafeInteger(dish.id) ||
    dish.id <= 0 ||
    dish.catalogOnly ||
    dish.soldOut ||
    dish.paused
  )
    return false;
  return mode === "order"
    ? service.open && dish.orderableNow === true
    : service.reservations === true && dish.acceptsReservations === true;
}

export function accessRevoked(error: unknown) {
  return [401, 403, 404].includes(
    (error as { status?: number } | null)?.status ?? 0,
  );
}

export function movePhoto(photos: string[], index: number, to: number) {
  if (to < 0 || index < 0 || to >= photos.length || index >= photos.length)
    return photos;
  const next = photos.slice();
  next.splice(to, 0, ...next.splice(index, 1));
  return next;
}
