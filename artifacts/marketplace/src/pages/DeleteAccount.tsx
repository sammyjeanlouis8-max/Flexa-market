import { useState } from "react";
import { Link, useLocation } from "wouter";
import LegalLayout from "@/components/LegalLayout";
import { useAuth } from "@/contexts/auth";
import { getCurrentSessionToken } from "@/lib/sessionToken";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Trash2, AlertTriangle, ShieldCheck, Clock } from "lucide-react";

function WebDeleteAccountAction() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [password, setPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user) {
    return (
      <div className="not-prose rounded-xl border border-border bg-card p-4 space-y-3" data-testid="delete-account-signin-prompt">
        <p className="text-sm font-medium text-foreground">
          Sign in to permanently delete your Flexa Market account directly from this page.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link href="/auth/login?redirect=/delete-account">
            <Button size="sm" data-testid="button-delete-page-login">Sign in to delete account</Button>
          </Link>
          <Link href="/auth/forgot-password">
            <Button size="sm" variant="outline">Forgot password?</Button>
          </Link>
        </div>
      </div>
    );
  }

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (confirmText.trim().toUpperCase() !== "DELETE") {
      toast({ title: "Type DELETE to confirm", variant: "destructive" });
      return;
    }
    if (!password) {
      toast({ title: "Current password is required", variant: "destructive" });
      return;
    }
    setBusy(true);
    try {
      const tk = getCurrentSessionToken();
      const res = await fetch("/api/users/me", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${tk}` },
        body: JSON.stringify({ password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast({ title: data.error || "Could not delete account", variant: "destructive" });
        return;
      }
      toast({ title: "Your account has been permanently deleted." });
      logout();
      setLocation("/");
    } catch {
      toast({ title: "Network error — please try again", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleDelete} className="not-prose rounded-xl border border-red-200 dark:border-red-900 bg-red-50/40 dark:bg-red-950/20 p-4 space-y-3" data-testid="delete-account-web-form">
      <p className="text-sm font-semibold text-red-700 dark:text-red-400">
        Signed in as {user.email || user.phone}
      </p>
      <div className="space-y-1.5">
        <Label htmlFor="web-del-confirm">Type DELETE to confirm</Label>
        <Input
          id="web-del-confirm"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          placeholder="DELETE"
          data-testid="input-web-delete-confirm"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="web-del-password">Current password</Label>
        <PasswordInput
          id="web-del-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          data-testid="input-web-delete-password"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="submit"
          variant="destructive"
          disabled={busy || confirmText.trim().toUpperCase() !== "DELETE" || !password}
          data-testid="button-web-delete-submit"
        >
          {busy ? "Deleting..." : "Delete my account permanently"}
        </Button>
        <Link href="/auth/forgot-password" className="text-xs underline text-muted-foreground">
          Forgot password?
        </Link>
      </div>
    </form>
  );
}

const sections = [
  {
    id: "overview",
    title: "Overview",
    content: (
      <>
        <p>You have the right to delete your account at any time. This page explains what data is deleted, what is retained, and how to submit your request.</p>
        <div className="flex items-start gap-3 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 not-prose mt-3">
          <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-sm text-amber-700 dark:text-amber-400"><strong>Warning:</strong> Account deletion is permanent. Your profile is anonymized immediately and cannot be restored.</p>
        </div>
      </>
    ),
  },
  {
    id: "delete-now",
    title: "Delete your account online",
    content: <WebDeleteAccountAction />,
  },
  {
    id: "how-to-delete",
    title: "How to delete your account",
    content: (
      <ol className="list-decimal pl-4 space-y-2">
        <li>Log in to your FLEXA MARKET account</li>
        <li>Go to <strong>Settings → Security</strong> (or use the form above)</li>
        <li>Tap <strong>"Delete my account"</strong></li>
        <li>Enter your password to confirm</li>
        <li>Tap <strong>"Confirm deletion"</strong></li>
        <li>You will receive a confirmation email</li>
      </ol>
    ),
  },
  {
    id: "alternative",
    title: "Alternative: contact support",
    content: (
      <>
        <p>If you cannot log in to your account or are experiencing technical issues, contact us at:</p>
        <p><strong>Email:</strong> support@flexamarket.com</p>
        <p>Subject: <em>"Account deletion request"</em> — please include:</p>
        <ul className="list-disc pl-4 space-y-1">
          <li>Your full name</li>
          <li>The email address used to create your account</li>
          <li>The phone number associated with the account (if available)</li>
        </ul>
      </>
    ),
  },
  {
    id: "what-gets-deleted",
    title: "What gets deleted",
    content: (
      <ul className="list-disc pl-4 space-y-1.5">
        <li>Your profile (name, photo, bio)</li>
        <li>Identity and verification documents (ID, selfie, licenses)</li>
        <li>All listings you published</li>
        <li>Message history</li>
        <li>Preferences and settings</li>
        <li>Notifications</li>
        <li>Promotional balance (non-refundable)</li>
      </ul>
    ),
  },
  {
    id: "what-is-kept",
    title: "What is retained (for legal reasons)",
    content: (
      <>
        <ul className="list-disc pl-4 space-y-1.5">
          <li>Transaction history for 7 years (tax obligations)</li>
          <li>Anti-fraud reports and security activity</li>
          <li>Minimal data to prevent fraudulent re-registration</li>
          <li>Identity and business documents attached to an approved or active loan, until it is closed</li>
        </ul>
        <p className="mt-3">When you delete your account, personal profile fields are anonymized immediately and the account is deactivated so it is not visible to other users. Transaction and anti-fraud records may be retained for legal obligations.</p>
      </>
    ),
  },
  {
    id: "seller-considerations",
    title: "Considerations for sellers",
    content: (
      <>
        <p>If you are an active seller, <strong>before</strong> deleting your account:</p>
        <ul className="list-disc pl-4 space-y-1.5">
          <li>Ensure all orders are delivered or cancelled</li>
          <li>Withdraw your wallet balance</li>
          <li>Cancel your seller subscription (if applicable)</li>
          <li>Close all open disputes</li>
        </ul>
        <p className="mt-2">We cannot refund any remaining balance after account deletion.</p>
      </>
    ),
  },
  {
    id: "timeline",
    title: "Deletion timeline",
    content: (
      <div className="not-prose space-y-3">
        {[
          { icon: Clock, label: "Immediately", desc: "Profile anonymized and account deactivated" },
          { icon: Clock, label: "Listings & messages", desc: "Public presence removed; content unlinked from your identity" },
          { icon: ShieldCheck, label: "Up to 7 years", desc: "Transaction / anti-fraud records retained where legally required" },
        ].map(({ icon: Icon, label, desc }) => (
          <div key={label} className="flex items-center gap-3 p-3 rounded-xl bg-muted/50">
            <Icon className="h-4 w-4 text-primary shrink-0" />
            <div>
              <p className="font-semibold text-sm text-foreground">{label}</p>
              <p className="text-xs text-muted-foreground">{desc}</p>
            </div>
          </div>
        ))}
      </div>
    ),
  },
];

export default function DeleteAccount() {
  return (
    <LegalLayout
      icon={<Trash2 className="h-6 w-6" />}
      badge="Account Management"
      title="Delete Your Account"
      subtitle="We respect your right to control your personal data."
      lastUpdated="Last updated: December 19, 2026"
      sections={sections}
    />
  );
}
