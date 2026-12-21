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

// Existing clients render the instructions as plain text. Keep the complete
// merchant-facing snapshot on that row, even after an option is renamed.
export function reservationInstructions(
  address: string,
  options: readonly { optionId: number; groupName: string; name: string }[],
  notes: string,
  instructions: string,
) {
  const singleLine = (value: string) => value.replace(/[\r\n]+/g, " ").trim();
  const choices = options.slice().sort((a,b) => a.optionId - b.optionId)
    .map(o => `${singleLine(o.groupName)} • ${singleLine(o.name)} (#${o.optionId})`);
  return [
    address && "📍 " + singleLine(address),
    ...choices,
    notes && "🍽 " + singleLine(notes),
    instructions && (address || choices.length || notes ? "📝 " + singleLine(instructions) : instructions),
  ].filter(Boolean).join("\n");
}
