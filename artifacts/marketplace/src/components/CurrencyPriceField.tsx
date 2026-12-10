/**
 * Compact web currency selector for seller price fields.
 * Local publication currency first, then USD when distinct.
 * Switching currency never auto-converts the amount.
 */
import { cn } from "@/lib/utils";
import {
  defaultCurrencyForCountry,
  multiCurrencyOptionsForCountry,
} from "@/lib/currency";

type Props = {
  country: string | null | undefined;
  currency: string;
  onCurrencyChange: (code: string) => void;
  amount: string;
  onAmountChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  "data-testid"?: string;
};

export function CurrencyPriceField({
  country,
  currency,
  onCurrencyChange,
  amount,
  onAmountChange,
  placeholder = "0",
  className,
  inputClassName,
  "data-testid": testId = "currency-price-field",
}: Props) {
  const options = multiCurrencyOptionsForCountry(country);
  const active = currency || defaultCurrencyForCountry(country);

  return (
    <div
      className={cn(
        "flex items-stretch overflow-hidden rounded-xl border border-border bg-background",
        className,
      )}
      data-testid={testId}
    >
      <input
        type="text"
        inputMode="decimal"
        value={amount}
        onChange={(e) => onAmountChange(e.target.value.replace(/[^0-9.]/g, ""))}
        placeholder={placeholder}
        className={cn(
          "min-w-0 flex-1 bg-transparent px-3 py-2 text-sm font-semibold outline-none",
          inputClassName,
        )}
        data-testid={`${testId}-amount`}
      />
      <div
        className="flex items-center gap-0.5 border-l border-border px-1"
        data-testid={`${testId}-selector`}
      >
        {options.map((opt) => {
          const on = active === opt.code;
          return (
            <button
              key={opt.code}
              type="button"
              onClick={() => onCurrencyChange(opt.code)}
              className={cn(
                "rounded-md px-2 py-1 text-[11px] font-bold tracking-wide transition-colors",
                on
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted",
              )}
              data-testid={`currency-opt-${opt.code}`}
            >
              {opt.code}
            </button>
          );
        })}
      </div>
    </div>
  );
}
