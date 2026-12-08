import { getCalmSettings } from "../calmSettings";

let ctx: AudioContext | null = null;
let out: GainNode | null = null;

/**
 * The one audio output for game sounds. Connect sounds to `out` (not to
 * `ctx.destination`), so the volume in Calm settings applies to all of them.
 * Returns null when game sounds are off or audio is unavailable.
 */
export function getGameAudio(): { ctx: AudioContext; out: GainNode } | null {
  const { gameSounds, volume } = getCalmSettings();
  if (!gameSounds) return null;
  try {
    if (!ctx || !out || ctx.state === "closed") {
      const Ctx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new Ctx();
      out = ctx.createGain();
      out.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    out.gain.value = volume;
    return { ctx, out };
  } catch {
    return null;
  }
}
