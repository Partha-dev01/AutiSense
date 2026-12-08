/**
 * Offline support shared by the app and public/sw.js.
 *
 * The service worker saves every page that loads. On top of that, signed-in
 * families get the pages below saved up front, so the games work on a trip or a
 * bad connection even if nobody opened them before.
 */

/** Must match PAGE_CACHE in public/sw.js. */
export const PAGE_CACHE = "autisense-pages-v2";
const MODEL_CACHE = "autisense-models-v1";

export const OFFLINE_PAGES: { path: string; label: string; emoji: string; kind: "home" | "game" }[] = [
  { path: "/kid-dashboard", label: "Home", emoji: "🏠", kind: "home" },
  { path: "/kid-dashboard/my-day", label: "My Day", emoji: "🗓️", kind: "home" },
  { path: "/kid-dashboard/games", label: "All games", emoji: "🎮", kind: "home" },
  { path: "/kid-dashboard/progress", label: "My progress", emoji: "📊", kind: "home" },
  { path: "/kid-dashboard/speech", label: "Speech practice", emoji: "🎤", kind: "home" },
  { path: "/kid-dashboard/chat", label: "Chat buddy", emoji: "💬", kind: "home" },
  { path: "/kid-dashboard/settings", label: "Calm settings", emoji: "🎚️", kind: "home" },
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

/** Opt-in download (about 74 MB) that makes the camera screening work offline. */
const CAMERA_MODELS = [
  "/models/yolo26n-pose-int8.onnx",
  "/models/pose-tcn-v2-seed1.onnx",
  "/models/emotion-ferplus-8.onnx",
  "/models/face-tcn-int8.onnx",
];
const CAMERA_RUNTIME = "/ort-wasm/ort-wasm-simd-threaded.jsep.wasm";
const CAMERA_PAGES = [
  "/kid-dashboard/detection",
  ...["profile", "child-profile", "device-check", "communication", "visual-engagement", "behavioral-observation",
    "preparation", "audio", "motor", "video-capture", "summary", "report"].map((step) => `/intake/${step}`),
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

export async function isCameraSaved(): Promise<boolean> {
  try {
    const [models, pages] = await Promise.all([caches.open(MODEL_CACHE), caches.open(PAGE_CACHE)]);
    const found = await Promise.all([
      ...[...CAMERA_MODELS, CAMERA_RUNTIME].map((f) => models.match(f, { ignoreSearch: true, ignoreVary: true })),
      ...CAMERA_PAGES.map((p) => pages.match(p, { ignoreSearch: true, ignoreVary: true })),
    ]);
    return found.every(Boolean);
  } catch {
    return false;
  }
}

/** Downloads everything the camera screening needs. Resolves to whether it all arrived. */
export async function saveCameraForOffline(onProgress: (share: number) => void): Promise<boolean> {
  // Ask the browser not to clear this download when space runs low.
  await navigator.storage?.persist?.().catch(() => false);

  const pagesSaved = await new Promise<boolean>((resolve) => {
    askServiceWorker<{ failed: number }>({ type: "SAVE_PAGES", paths: CAMERA_PAGES }, ({ failed }) => resolve(failed === 0))
      .then((sent) => { if (!sent) resolve(false); }, () => resolve(false));
  });
  if (!pagesSaved) return false;

  return new Promise<boolean>((resolve) => {
    askServiceWorker<{ done: number; total: number; finished?: boolean; error?: boolean }>(
      { type: "SAVE_CAMERA", models: CAMERA_MODELS },
      ({ done, total, finished, error }) => {
        onProgress(done / total);
        if (finished || error) resolve(!!finished);
      },
    ).then((sent) => { if (!sent) resolve(false); }, () => resolve(false));
  });
}
