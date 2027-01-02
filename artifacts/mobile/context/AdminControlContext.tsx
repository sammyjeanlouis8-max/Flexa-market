/**
 * Flexa Control staff session — verifies GET /admin/me and holds country/period filters.
 * Privileged payload is cleared when the signed-in account or role/scope changes.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAuth, type User } from "@/context/AuthContext";
import {
  type AccessPhase,
  type AdminMe,
  getCanonicalRole,
  mayAccessFlexaControl,
  normalizeRole,
  roleDisplayLabel,
  type StaffRole,
} from "@/lib/adminAccess";
import {
  canAdminSelectAllCountries,
  getAdminSelectableCountries,
  isGlobalCountryAdmin,
  isSuperAdminUser,
  resolveEffectiveAdminCountry,
  type ScopeUser,
} from "@/lib/adminCountryAccess";
import { SUPPORTED_COUNTRIES } from "@/lib/countries";
import { ApiError, apiRequest } from "@/lib/request";

const ADMIN_COUNTRY_KEY = "flexamarket_admin_country";

export type PeriodKey = "today" | "7d" | "30d" | "year";

type AdminControlValue = {
  phase: AccessPhase;
  me: AdminMe | null;
  errorMessage: string | null;
  role: StaffRole;
  roleLabel: string;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  isSupport: boolean;
  can: (perm: string) => boolean;
  selectedCountry: string | null;
  setSelectedCountry: (country: string | null) => void;
  effectiveCountry: string | null;
  pickerCountries: string[];
  canSelectAll: boolean;
  period: PeriodKey;
  setPeriod: (p: PeriodKey) => void;
  scopeUser: ScopeUser;
  refreshAccess: () => Promise<void>;
  clearPrivileged: () => void;
};

const AdminControlContext = createContext<AdminControlValue | null>(null);

function toScopeUser(user: User | null, me: AdminMe | null): ScopeUser {
  if (!user) return null;
  return {
    isAdmin: me ? me.role === "admin" || me.role === "superadmin" : user.isAdmin,
    isSuperAdmin: me ? me.role === "superadmin" : user.isSuperAdmin,
    role: me?.role ?? user.role,
    adminScopeCountry: me ? me.scopeCountry : user.adminScopeCountry,
    adminScopeCountries: me?.scopeCountries
      ? JSON.stringify(me.scopeCountries)
      : me ? null : user.adminScopeCountries,
    adminScopeDepartment: me ? me.scopeDepartment : user.adminScopeDepartment,
    adminScopeCity: me ? me.scopeCity : user.adminScopeCity,
    country: user.country,
  };
}

function clampSelection(scope: ScopeUser, selected: string | null): string | null {
  if (!scope) return null;
  if (isSuperAdminUser(scope) || isGlobalCountryAdmin(scope)) {
    if (!selected) return null;
    const match = SUPPORTED_COUNTRIES.find((c) => c.toLowerCase() === selected.toLowerCase());
    return match ?? null;
  }
  const assigned = getAdminSelectableCountries(scope);
  if (assigned.length <= 1) return assigned[0] ?? null;
  if (!selected) return null;
  return assigned.find((c) => c.toLowerCase() === selected.toLowerCase()) ?? null;
}

export function AdminControlProvider({ children }: { children: ReactNode }) {
  const { token, user, isLoading: authLoading, logout } = useAuth();
  const [phase, setPhase] = useState<AccessPhase>("boot");
  const [me, setMe] = useState<AdminMe | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedCountry, setSelectedCountryState] = useState<string | null>(null);
  const [period, setPeriod] = useState<PeriodKey>("today");
  const accessRevision = useRef(0);

  const clearPrivileged = useCallback(() => {
    setMe(null);
    setErrorMessage(null);
    setSelectedCountryState(null);
    setPeriod("today");
  }, []);

  const refreshAccess = useCallback(async () => {
    const version = ++accessRevision.current;
    if (authLoading) {
      setPhase("boot");
      return;
    }
    if (!token) {
      clearPrivileged();
      setPhase("unauthenticated");
      return;
    }

    setPhase("checking");
    setErrorMessage(null);

    try {
      const profile = await apiRequest<AdminMe>("/admin/me", { token });
      if (version !== accessRevision.current) return;
      if (!user?.id || profile.id !== user.id || !mayAccessFlexaControl(profile)) {
        clearPrivileged();
        setPhase("denied");
        return;
      }
      setMe(profile);
      setPhase("allowed");
    } catch (e) {
      if (version !== accessRevision.current) return;
      if (e instanceof ApiError) {
        if (e.status === 401) {
          clearPrivileged();
          setPhase("session_expired");
          await logout();
          return;
        }
        if (e.status === 403 && e.body?.code === "admin_mfa_required") {
          clearPrivileged();
          setPhase("mfa_required");
          return;
        }
        if (e.status === 403) {
          setMe(null);
          setPhase("denied");
          setErrorMessage(
            typeof e.message === "string" && e.message
              ? e.message
              : "Admin or support role required.",
          );
          return;
        }
      }
      // Network / 5xx — keep any prior me only if same user; otherwise error state
      setPhase("network_error");
      setErrorMessage(e instanceof Error ? e.message : "Network error loading permissions");
    }
  }, [authLoading, token, user?.id, user?.role, user?.isAdmin, user?.isSuperAdmin, clearPrivileged, logout]);

  useEffect(() => {
    clearPrivileged();
    void refreshAccess();
    return () => { accessRevision.current++; };
  }, [clearPrivileged, refreshAccess]);

  // The authenticator check expires while the console is open; ask for it again.
  useEffect(() => {
    if (phase !== "allowed" || !token) return;
    const timer = setInterval(() => {
      void apiRequest<{ required: boolean; verified: boolean }>("/admin/mfa/status", { token })
        .then((status) => {
          if (status.required && !status.verified) {
            clearPrivileged();
            setPhase("mfa_required");
          }
        })
        .catch(() => {});
    }, 5 * 60_000);
    return () => clearInterval(timer);
  }, [phase, token, clearPrivileged]);

  // Also clear when role flags flip between staff ↔ non-staff
  useEffect(() => {
    if (!user) return;
    if (!mayAccessFlexaControl(user) && phase === "allowed") {
      clearPrivileged();
      setPhase("denied");
    }
  }, [user, phase, clearPrivileged]);

  // Restore country preference once allowed
  useEffect(() => {
    if (phase !== "allowed") return;
    let active=true;
    AsyncStorage.getItem(ADMIN_COUNTRY_KEY)
      .then((raw) => {
        if(!active)return;
        if (!raw || raw === "all" || raw === "null") setSelectedCountryState(null);
        else setSelectedCountryState(raw);
      })
      .catch(() => {});
    return ()=>{active=false;};
  }, [phase, user?.id]);

  const scopeUser = useMemo(() => toScopeUser(user, me), [user, me]);
  // /admin/me already resolves legacy flags. Do not re-elevate its role using stale device flags.
  const role = getCanonicalRole(me ?? user);
  const sessionPhase = phase === "allowed" && (!token || !me || me.id !== user?.id) ? "checking" : phase;
  const clampedCountry = useMemo(
    () => clampSelection(scopeUser, selectedCountry),
    [scopeUser, selectedCountry],
  );

  useEffect(() => {
    if (phase !== "allowed") return;
    if (clampedCountry !== selectedCountry) {
      setSelectedCountryState(clampedCountry);
    }
  }, [phase, clampedCountry, selectedCountry]);

  const setSelectedCountry = useCallback((country: string | null) => {
    const next = country && country !== "all" ? country : null;
    setSelectedCountryState(next);
    AsyncStorage.setItem(ADMIN_COUNTRY_KEY, next ?? "all").catch(() => {});
  }, []);

  const canSelectAll = canAdminSelectAllCountries(scopeUser);
  const selectable = getAdminSelectableCountries(scopeUser);
  const pickerCountries = useMemo(() => {
    if (phase !== "allowed") return [];
    if (isSuperAdminUser(scopeUser) || isGlobalCountryAdmin(scopeUser)) {
      return [...SUPPORTED_COUNTRIES];
    }
    return selectable;
  }, [phase, scopeUser, selectable]);

  const effectiveCountry = resolveEffectiveAdminCountry(scopeUser, clampedCountry);

  const value = useMemo<AdminControlValue>(
    () => ({
      phase:sessionPhase,
      me,
      errorMessage,
      role,
      roleLabel: roleDisplayLabel(role),
      isSuperAdmin: role === "superadmin",
      isAdmin: role === "admin" || role === "superadmin",
      isModerator: role === "moderator",
      isSupport: role === "support",
      can: (perm: string) => !!me?.permissions?.[perm],
      selectedCountry: clampedCountry,
      setSelectedCountry,
      effectiveCountry,
      pickerCountries,
      canSelectAll,
      period,
      setPeriod,
      scopeUser,
      refreshAccess,
      clearPrivileged,
    }),
    [
      sessionPhase,
      me,
      errorMessage,
      role,
      clampedCountry,
      setSelectedCountry,
      effectiveCountry,
      pickerCountries,
      canSelectAll,
      period,
      scopeUser,
      refreshAccess,
      clearPrivileged,
    ],
  );

  return (
    <AdminControlContext.Provider value={value}>{children}</AdminControlContext.Provider>
  );
}

export function useAdminControl() {
  const ctx = useContext(AdminControlContext);
  if (!ctx) {
    throw new Error("useAdminControl must be used within AdminControlProvider");
  }
  return ctx;
}

/** Safe optional hook for screens outside the provider. */
export function useAdminControlOptional() {
  return useContext(AdminControlContext);
}

export function adminCountryQuery(effectiveCountry: string | null): string {
  if (!effectiveCountry) return "";
  return `country=${encodeURIComponent(effectiveCountry)}`;
}

export function normalizeStaffRoleFromMe(me: AdminMe | null): string {
  return normalizeRole(me?.role);
}
