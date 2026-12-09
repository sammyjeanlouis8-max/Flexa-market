import { cn } from "@/lib/utils";

/** Shared Flexa Wholesale buttons — Alibaba orange primary. */
export const wholesaleBtnBase =
  "inline-flex h-11 w-fit max-w-full items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold transition-colors disabled:opacity-60";

export const wholesaleBtnPrimary = cn(
  wholesaleBtnBase,
  "bg-[#FF6A00] text-white hover:bg-[#E85F00]",
);

export const wholesaleBtnSecondary = cn(
  wholesaleBtnBase,
  "border border-[#FF6A00]/35 bg-white text-[#E85F00] hover:bg-[#FFF4EC]",
);

export const wholesaleBtnAccent = cn(
  wholesaleBtnBase,
  "bg-[#222222] text-white hover:bg-[#111111]",
);

export const wholesaleBtnGhost = cn(
  wholesaleBtnBase,
  "border border-[#E5E5E5] bg-white text-[#222] hover:bg-[#F5F5F5]",
);

/** Form submit inside a card: compact on desktop, still comfortable on mobile. */
export const wholesaleBtnFormSubmit = cn(wholesaleBtnPrimary, "sm:min-w-[180px]");
