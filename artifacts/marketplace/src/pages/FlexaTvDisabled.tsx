/**
 * Shown when Flexa TV is intentionally excluded from the initial launch.
 */
import { Link } from "wouter";
import { Tv } from "lucide-react";

export default function FlexaTvDisabled() {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center px-6 text-center gap-4">
      <div className="w-16 h-16 rounded-2xl bg-muted flex items-center justify-center">
        <Tv className="w-8 h-8 text-muted-foreground" />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Flexa TV is coming later</h1>
      <p className="text-sm text-muted-foreground max-w-md">
        Flexa TV is temporarily unavailable for the initial Flexa Market launch while we secure
        authorized HD content and licensing. Music, Boost, and product videos continue to work.
      </p>
      <Link href="/" className="text-sm font-medium underline underline-offset-4">
        Back to home
      </Link>
    </div>
  );
}
