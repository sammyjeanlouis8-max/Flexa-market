const ownerTransitions: Readonly<Record<string, readonly string[]>> = {
  pending: ["confirmed", "rejected", "cancelled"],
  confirmed: ["preparing", "completed", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed", "cancelled"],
};

export function canMoveReservation(from: string, to: string, manager: boolean): boolean {
  if (!manager) return from === "pending" && to === "cancelled";
  return Object.hasOwn(ownerTransitions, from) && ownerTransitions[from].includes(to);
}
