/**
 * Uploads finished screenings to /api/sync (scores, age, language and gender;
 * never the child's name).
 *
 * Nothing is sent on its own. A screening goes out only when
 *   - the parent left "Save anonymised results to cloud" ticked: the summary
 *     page then uploads that one screening, or
 *   - a grown-up taps "Upload" in the note on the kid home page
 *     (components/WaitingUploads.tsx), which lists what is still waiting.
 */

import { removeFromSyncQueue } from "../db/sync.repository";
import { buildSyncPayload, markSessionSynced } from "../db/session.repository";
import { aggregateBiomarkers } from "../db/biomarker.repository";
import { IS_FOSS_BUILD } from "../foss";

/** Uploads one screening. Returns whether it arrived; if not, it stays queued. */
export async function uploadSession(sessionId: string): Promise<boolean> {
  // FOSS build: no cloud backend — sessions stay local in IndexedDB only.
  if (IS_FOSS_BUILD) return false;

  // Build the anonymised session payload (no childName)
  const session = await buildSyncPayload(sessionId);
  if (!session) {
    await removeFromSyncQueue(sessionId); // deleted on this device
    return false;
  }

  try {
    const response = await fetch("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session, biomarkers: await aggregateBiomarkers(sessionId) }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
  } catch (err) {
    console.warn(`[AutiSense Sync] Session ${sessionId} was not uploaded:`, err);
    return false;
  }

  await removeFromSyncQueue(sessionId);
  await markSessionSynced(sessionId);
  return true;
}
