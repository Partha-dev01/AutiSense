"use client";

import { createContext, useState, useEffect, useCallback, type ReactNode } from "react";
import { IS_FOSS_BUILD } from "../lib/foss";
import { makeGuestUser, clearGuestId } from "../lib/auth/guestSession";
import { forgetUser, getRememberedUser, isLogoutPending, rememberUser, setLogoutPending } from "../lib/auth/rememberedUser";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  picture: string;
}

export interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  isAuthenticated: boolean;
  /** The session could not be checked because there is no connection. */
  isOffline: boolean;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  isAuthenticated: false,
  isOffline: false,
  refresh: async () => {},
  logout: async () => {},
});

async function postLogout() {
  const res = await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
    redirect: "manual",
  });
  if (res.status >= 500) throw new Error("logout failed");
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [isOffline, setIsOffline] = useState(false);

  const fetchSession = useCallback(async () => {
    // FOSS build: no server session — synthesize a local guest user from a
    // persisted localStorage id and skip the /api/auth/session fetch (that
    // route does not exist in the static-export build).
    if (IS_FOSS_BUILD) {
      setUser(makeGuestUser());
      setLoading(false);
      return;
    }
    try {
      if (isLogoutPending()) {
        await postLogout();
        setLogoutPending(false);
      }
      const res = await fetch("/api/auth/session", {
        credentials: "include",
      });
      if (res.status >= 500) throw new Error("session check unavailable");
      const sessionUser: AuthUser | null = res.ok ? ((await res.json()).user ?? null) : null;
      if (sessionUser) rememberUser(sessionUser);
      else forgetUser();
      setUser(sessionUser);
      setIsOffline(false);
    } catch {
      // No answer is not the same as "signed out": keep the on-device pages open
      // for whoever was last signed in here.
      const remembered = getRememberedUser();
      setUser(remembered ? { ...remembered, email: "", picture: "" } : null);
      setIsOffline(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSession();
  }, [fetchSession]);

  // Check the real session again as soon as there is a connection.
  useEffect(() => {
    if (!isOffline) return;
    window.addEventListener("online", fetchSession);
    return () => window.removeEventListener("online", fetchSession);
  }, [isOffline, fetchSession]);

  const logout = useCallback(async () => {
    // FOSS build: no server session to clear — drop the local guest id and
    // return home (a fresh guest is created on next load).
    if (IS_FOSS_BUILD) {
      clearGuestId();
      setUser(null);
      window.location.href = "/";
      return;
    }
    forgetUser();
    try {
      await postLogout();
    } catch {
      // No connection: sign out here now, and on the server when it is back
      setLogoutPending(true);
    }
    setUser(null);
    window.location.href = "/";
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: !!user,
        isOffline,
        refresh: fetchSession,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
