/**
 * Offline support shared by the app and public/sw.js.
 *
 * The service worker saves every page that loads. On top of that, signed-in
 * families get the pages below saved up front, so the games work on a trip or a
 * bad connection even if nobody opened them before.
 */

/** Must match PAGE_CACHE in public/sw.js. */
export const PAGE_CACHE = "autisense-pages-v2";

export const OFFLINE_PAGES: { path: string; label: string; emoji: string; kind: "home" | "game" }[] = [
  { path: "/kid-dashboard", label: "Home", emoji: "🏠", kind: "home" },
  { path: "/kid-dashboard/games", label: "All games", emoji: "🎮", kind: "home" },
  { path: "/kid-dashboard/progress", label: "My progress", emoji: "📊", kind: "home" },
  { path: "/kid-dashboard/speech", label: "Speech practice", emoji: "🎤", kind: "home" },
  { path: "/kid-dashboard/chat", label: "Chat buddy", emoji: "💬", kind: "home" },
  { path: "/kid-dashboard/games/bubble-pop", label: "Bubble Pop", emoji: "🫧", kind: "game" },
  { path: "/kid-dashboard/games/alphabet-pattern", label: "Alphabet", emoji: "🔤", kind: "game" },
  { path: "/kid-dashboard/games/tracing", label: "Tracing", emoji: "✏️", kind: "game" },
  { path: "/kid-dashboard/games/match-numbers", label: "Numbers", emoji: "🔢", kind: "game" },
  { path: "/kid-dashboard/games/memory", label: "Memory", emoji: "🃏", kind: "game" },
  { path: "/kid-dashboard/games/social-stories-v2", label: "Stories", emoji: "📖", kind: "game" },
  { path: "/games/emotion-match", label: "Emotions", emoji: "🧠", kind: "game" },
  { path: "/games/sorting", label: "Sorting", emoji: "🗂️", kind: "game" },
  { path: "/games/sequence", label: "Sequence", emoji: "🎵", kind: "game" },
  { path: "/games/breathing", label: "Breathing", emoji: "🌿", kind: "game" },
  { path: "/games/pattern-match", label: "Patterns", emoji: "🔲", kind: "game" },
  { path: "/games/color-sound", label: "Color", emoji: "🎨", kind: "game" },
];

const SAVED_KEY = "autisense-offline-saved";
const SAVE_EVERY_MS = 24 * 60 * 60 * 1000;

/** Sends a message to the active service worker and passes each reply to `onReply`. */
export async function askServiceWorker<T>(message: object, onReply: (reply: T) => void): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return false;
  const registration = await navigator.serviceWorker.getRegistration();
  const worker = (registration && (await navigator.serviceWorker.ready).active) || null;
  if (!worker) return false;
  const channel = new MessageChannel();
  channel.port1.onmessage = (e) => onReply(e.data as T);
  worker.postMessage(message, [channel.port2]);
  return true;
}

/** Saves the pages above for offline use, at most once a day and never on data saver. */
export async function savePagesForOffline(): Promise<void> {
  const signature = OFFLINE_PAGES.map((p) => p.path).join();
  try {
    const last = JSON.parse(localStorage.getItem(SAVED_KEY) ?? "null") as { at: number; signature: string } | null;
    if (last && last.signature === signature && Date.now() - last.at < SAVE_EVERY_MS) return;
  } catch {
    /* unreadable marker: save again */
  }
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (!navigator.onLine || connection?.saveData) return;

  await askServiceWorker<{ done: number; failed: number }>(
    { type: "SAVE_PAGES", paths: OFFLINE_PAGES.map((p) => p.path) },
    ({ failed }) => {
      if (failed) return; // try again on the next visit
      try {
        localStorage.setItem(SAVED_KEY, JSON.stringify({ at: Date.now(), signature }));
      } catch {
        /* storage unavailable */
      }
    },
  );
}
