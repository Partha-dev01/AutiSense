/**
 * Remembers who was last signed in on this device, so the kid pages keep working
 * without a connection. Only the id and the display name are kept.
 *
 * This is not a login: every API call is still checked against the server
 * session. It only decides whether the on-device pages open while offline.
 */
const USER_KEY = "autisense-last-user";
const LOGOUT_KEY = "autisense-logout-pending";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // same as the server session (AUTH_CONFIG.sessionMaxAge)

export interface RememberedUser {
  id: string;
  name: string;
}

export function rememberUser(user: RememberedUser): void {
  try {
    localStorage.setItem(USER_KEY, JSON.stringify({ id: user.id, name: user.name, at: Date.now() }));
  } catch {
    /* storage unavailable: offline use needs a sign-in next time */
  }
}

export function forgetUser(): void {
  try {
    localStorage.removeItem(USER_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function getRememberedUser(now = Date.now()): RememberedUser | null {
  try {
    const saved = JSON.parse(localStorage.getItem(USER_KEY) ?? "null");
    if (!saved || typeof saved.id !== "string" || typeof saved.at !== "number") return null;
    if (now - saved.at > MAX_AGE_MS) return null;
    return { id: saved.id, name: typeof saved.name === "string" ? saved.name : "" };
  } catch {
    return null;
  }
}

/** A sign-out done offline is finished on the server once there is a connection. */
export function setLogoutPending(pending: boolean): void {
  try {
    if (pending) localStorage.setItem(LOGOUT_KEY, "1");
    else localStorage.removeItem(LOGOUT_KEY);
  } catch {
    /* storage unavailable */
  }
}

export function isLogoutPending(): boolean {
  try {
    return localStorage.getItem(LOGOUT_KEY) === "1";
  } catch {
    return false;
  }
}
