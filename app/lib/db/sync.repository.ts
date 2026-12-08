//Operations for the syncQueue table in IndexedDB.
//The syncQueue holds session IDs that may still be uploaded to DynamoDB.
import { db } from "./schema";
import { IS_FOSS_BUILD } from "../foss";

/** The parent's choice at the end of one screening: "no" takes it off the list for good. */
export async function setUploadConsent(sessionId: string, consent: boolean): Promise<void> {
  await db.transaction("rw", db.syncQueue, async () => {
    await removeFromSyncQueue(sessionId);
    if (consent) await db.syncQueue.add({ sessionId, queuedAt: Date.now(), retryCount: 0, consent });
  });
}

/** Whether the parent agreed to upload this screening and it has not been sent yet. */
export async function hasUploadConsent(sessionId: string): Promise<boolean> {
  const entry = await db.syncQueue.where("sessionId").equals(sessionId).first();
  return entry?.consent === true;
}

/** Finished screenings that were not uploaded. Unfinished ones are never offered. */
export async function getWaitingSessionIds(): Promise<string[]> {
  if (IS_FOSS_BUILD) return [];
  const queued = (await db.syncQueue.orderBy("queuedAt").toArray()).map((entry) => entry.sessionId);
  const sessions = await db.sessions.bulkGet(queued);
  return queued.filter((_, i) => sessions[i]?.status === "completed");
}

//Delete
export async function removeFromSyncQueue(sessionId: string): Promise<void> {
  await db.syncQueue.where("sessionId").equals(sessionId).delete();
}
