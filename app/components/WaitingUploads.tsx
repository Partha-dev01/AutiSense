"use client";

import { useEffect, useState } from "react";
import { CloudUpload } from "lucide-react";
import GrownUpCheck from "./GrownUpCheck";
import { useAuth } from "../hooks/useAuth";
import { useOnline } from "../hooks/useOnline";
import { getWaitingSessionIds, removeFromSyncQueue } from "../lib/db/sync.repository";
import { isGrownUpUnlocked } from "../lib/grownUp";
import { uploadSession } from "../lib/sync/sync";

type Choice = "upload" | "keep";

/** Asks a grown-up about screenings that were not uploaded, e.g. finished offline. */
export default function WaitingUploads() {
  const { isOffline } = useAuth();
  const online = useOnline();
  const [waiting, setWaiting] = useState<string[]>([]);
  const [checking, setChecking] = useState<Choice | null>(null);
  const [state, setState] = useState<"ask" | "sending" | "failed" | "done">("ask");

  useEffect(() => {
    let current = true;
    getWaitingSessionIds().then((ids) => { if (current) setWaiting(ids); }, () => {});
    return () => { current = false; };
  }, []);

  const run = async (choice: Choice) => {
    setChecking(null);
    if (choice === "keep") {
      for (const id of waiting) await removeFromSyncQueue(id);
      setWaiting([]);
      return;
    }
    setState("sending");
    const left: string[] = [];
    for (const id of waiting) if (!(await uploadSession(id))) left.push(id);
    setWaiting(left);
    setState(left.length > 0 ? "failed" : "done");
  };
  const choose = (choice: Choice) => (isGrownUpUnlocked() ? run(choice) : setChecking(choice));

  if (state !== "done" && (waiting.length === 0 || !online || isOffline)) return null;

  if (checking) {
    return (
      <div style={{ marginBottom: 24 }}>
        <GrownUpCheck
          action={checking === "upload" ? "upload the screening" : "keep the screening on this device"}
          onPass={() => run(checking)}
          onCancel={() => setChecking(null)}
        />
      </div>
    );
  }

  const button = { minHeight: 44, padding: "8px 20px", fontSize: "0.9rem" };
  return (
    <section className="card" aria-label="Screenings not uploaded" style={{ padding: "18px 22px", marginBottom: 24, display: "flex", gap: 18 }}>
      <span style={{ width: 56, display: "flex", justifyContent: "center", paddingTop: 2, color: "var(--sage-500)", flexShrink: 0 }}>
        <CloudUpload size={28} aria-hidden="true" />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <p role="status" style={{ fontFamily: "'Fredoka',sans-serif", fontWeight: 600, fontSize: "0.95rem", color: "var(--text-primary)" }}>
          {state === "done"
            ? "Uploaded. Thank you!"
            : state === "failed"
              ? "That didn't work. It's still saved on this device."
              : waiting.length === 1 ? "1 screening is waiting" : `${waiting.length} screenings are waiting`}
        </p>
        {state !== "done" && (
          <>
            <p style={{ fontSize: "0.82rem", color: "var(--text-secondary)", lineHeight: 1.6, margin: "4px 0 14px" }}>
              For grown-ups: upload the scores to help improve screening? Age, language and gender are sent
              with them, linked to your account. Never a name, photo or video.
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              <button className="btn btn-primary" style={button} disabled={state === "sending"} onClick={() => choose("upload")}>
                {state === "sending" ? "Uploading…" : "Upload"}
              </button>
              <button className="btn btn-outline" style={button} disabled={state === "sending"} onClick={() => choose("keep")}>
                Keep on this device
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
