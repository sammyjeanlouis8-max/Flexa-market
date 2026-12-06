import { cn } from "@/lib/utils";

/** Shared Flexa Wholesale desktop button sizes — never stretch full-width for page CTAs. */
export const wholesaleBtnBase =
  "inline-flex h-11 w-fit max-w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold transition-colors disabled:opacity-60";

export const wholesaleBtnPrimary = cn(
  wholesaleBtnBase,
  "bg-[#105D33] text-white hover:bg-[#0d4c29]",
);

export const wholesaleBtnSecondary = cn(
  wholesaleBtnBase,
  "border border-[#105D33]/30 bg-white text-[#105D33] hover:bg-[#ECFDF5]",
);

export const wholesaleBtnAccent = cn(
  wholesaleBtnBase,
  "bg-[#FFCC00] text-[#111827] hover:bg-[#F5C400]",
);

export const wholesaleBtnGhost = cn(
  wholesaleBtnBase,
  "border border-border/80 bg-white text-foreground hover:bg-muted",
);

/** Form submit inside a card: compact on desktop, still comfortable on mobile. */
export const wholesaleBtnFormSubmit = cn(wholesaleBtnPrimary, "sm:min-w-[180px]");
