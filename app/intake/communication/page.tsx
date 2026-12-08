"use client";
import Link from "next/link";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { addBiomarker } from "../../lib/db/biomarker.repository";
import { getCurrentSessionId } from "../../lib/session/currentSession";
import { getSession } from "../../lib/db/session.repository";
import SkipStageDialog from "../../components/SkipStageDialog";
import { useTheme } from "../../hooks/useTheme";
import { INTAKE_STEPS, STEP_INDEX } from "../../lib/constants/intake";
import ThemeToggle from "../../components/ThemeToggle";
import { IS_FOSS_BUILD } from "../../lib/foss";
import { pickFallback } from "../../lib/chat/guestWords";

/** Browser speechSynthesis playback (FOSS build + Polly fallback). */
function browserTts(text: string): Promise<void> {
  return new Promise<void>((resolve) => {
    if (!("speechSynthesis" in window)) { resolve(); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.8;
    utterance.pitch = 1.1;
    utterance.onend = () => resolve();
    utterance.onerror = () => resolve();
    window.speechSynthesis.speak(utterance);
  });
}

const STEPS = INTAKE_STEPS;
const STEP_IDX = STEP_INDEX["communication"];
const MIN_MATCHED = 2;

interface WordItem { text: string; emoji: string }

type WordState = "idle" | "playing" | "listening" | "matched" | "missed";

/* NOTE: a live getUserMedia + AnalyserNode "MicVisualizer" used to live here, but
   holding that mic stream starved SpeechRecognition (no transcript → no match).
   It was removed in favour of CSS-animated listening bars. See DOCS R57+R59 and the
   playAndListen comment before re-introducing any real-time mic visualizer here. */

export default function CommunicationPage() {
  const { theme, toggle: toggleTheme } = useTheme();
  const router = useRouter();

  const [words, setWords] = useState<WordItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const [started, setStarted] = useState(false);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [wordState, setWordState] = useState<WordState>("idle");
  const [transcript, setTranscript] = useState("");
  const [results, setResults] = useState<("matched" | "missed")[]>([]);
  const [taskComplete, setTaskComplete] = useState(false);
  const [forceComplete, setForceComplete] = useState(false);
  const [micAvailable, setMicAvailable] = useState(true);
  // How the current word was accepted: "word" = transcript matched, "speech" =
  // child clearly spoke but didn't match (hybrid accept). Drives the success copy.
  const [matchKind, setMatchKind] = useState<"word" | "speech" | null>(null);
  // True while the recognizer is actually hearing sound — drives the listening
  // bars so they only move on real audio (no live getUserMedia meter).
  const [soundActive, setSoundActive] = useState(false);

  // Shared mic stream — acquired once on start, used by visualizer + kept alive
  const [micStream, setMicStream] = useState<MediaStream | null>(null);

   
  const addDebug = useCallback((_msg: string) => { /* debug removed */ }, []);

  const recognitionRef = useRef<any>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Load dynamic words
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const sid = getCurrentSessionId();
        let ageMonths = 36;
        if (sid) {
          const session = await getSession(sid);
          if (session?.ageMonths) ageMonths = session.ageMonths;
        }
        // FOSS build: no Bedrock route — fill from the local curated pool.
        if (IS_FOSS_BUILD) {
          if (!cancelled) {
            setWords(pickFallback("words", ageMonths, 4));
            setIsLoading(false);
          }
          return;
        }
        const res = await fetch("/api/chat/generate-words", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ageMonths, count: 4, mode: "words" }),
        });
        if (!cancelled && res.ok) {
          const data = await res.json();
          setWords(data.items);
        } else if (!cancelled) {
          setLoadError(true);
        }
      } catch {
        if (!cancelled) setLoadError(true);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Check mic support on mount
  useEffect(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) setMicAvailable(false);
  }, []);

  // Cleanup mic stream on unmount
  useEffect(() => {
    return () => {
      if (micStream) micStream.getTracks().forEach((t) => t.stop());
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // acquireMic / getUserMedia removed deliberately — a held mic stream monopolizes
  // the hardware on Chrome and starves SpeechRecognition (no transcript). Recognition
  // manages its own mic access internally; mic-permission denial is surfaced via the
  // recognition "not-allowed" error path instead.

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
    }
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const advance = useCallback((result: "matched" | "missed") => {
    setResults((prev) => [...prev, result]);
    if (currentIdx >= words.length - 1) {
      setTaskComplete(true);
      // Release mic stream when test is done
      if (micStream) { micStream.getTracks().forEach((t) => t.stop()); setMicStream(null); }
    } else {
      setCurrentIdx((i) => i + 1);
      setWordState("idle");
      setTranscript("");
    }
  }, [currentIdx, words.length, micStream]);

  // TTS: Polly first, browser fallback
  const speakWord = useCallback(async (text: string): Promise<void> => {
    // FOSS build: no Polly route — use browser speechSynthesis directly.
    if (IS_FOSS_BUILD) return browserTts(text);
    try {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voiceId: "Joanna" }),
      });
      if (!res.ok) throw new Error("TTS failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      return new Promise<void>((resolve) => {
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onended = () => {
          URL.revokeObjectURL(url);
          audio.src = "";
          audioRef.current = null;
          resolve();
        };
        audio.onerror = () => {
          URL.revokeObjectURL(url);
          audio.src = "";
          audioRef.current = null;
          resolve();
        };
        audio.play().catch(() => {
          URL.revokeObjectURL(url);
          audio.src = "";
          audioRef.current = null;
          resolve();
        });
      });
    } catch {
      return new Promise<void>((resolve) => {
        if (!("speechSynthesis" in window)) { resolve(); return; }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.8;
        utterance.pitch = 1.1;
        utterance.onend = () => resolve();
        utterance.onerror = () => resolve();
        window.speechSynthesis.speak(utterance);
      });
    }
  }, []);

  const startListening = useCallback((expectedWord: string) => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      addDebug("SpeechRecognition API not available");
      setWordState("missed");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.maxAlternatives = 6;
    recognitionRef.current = recognition;

    let settled = false;
    let restartAttempts = 0;
    let heardSpeech = false; // child produced clear speech (even if it didn't match the word)
    let speechAcceptTimer: ReturnType<typeof setTimeout> | null = null;
    const expected = expectedWord.toLowerCase().trim();
    addDebug(`Recognition created — expecting "${expected}"`);

    // Fuzzy match: check if any word in transcript is close enough
    // Also handles multi-word expected like "dog dog" — matches if all parts found
    const isMatch = (text: string): boolean => {
      const t = text.toLowerCase().trim();
      if (!t) return false;

      // If expected has multiple words (e.g. "dog dog"), check each part
      const expectedParts = expected.split(/\s+/);
      if (expectedParts.length > 1) {
        const tWords = t.split(/\s+/);
        let ti = 0;
        for (const part of expectedParts) {
          let found = false;
          while (ti < tWords.length) {
            if (fuzzyWordMatch(tWords[ti], part)) { found = true; ti++; break; }
            ti++;
          }
          if (!found) return false;
        }
        return true;
      }

      // Single word matching
      if (t.includes(expected)) return true;
      const tWords = t.split(/\s+/);
      for (const w of tWords) {
        if (fuzzyWordMatch(w, expected)) return true;
      }
      return false;
    };

    // Full Levenshtein edit distance (handles insertions/deletions/substitutions).
    const editDistance = (a: string, b: string): number => {
      const m = a.length, n = b.length;
      if (m === 0) return n;
      if (n === 0) return m;
      let prev = Array.from({ length: n + 1 }, (_, i) => i);
      let curr = new Array<number>(n + 1).fill(0);
      for (let i = 1; i <= m; i++) {
        curr[0] = i;
        for (let j = 1; j <= n; j++) {
          const cost = a[i - 1] === b[j - 1] ? 0 : 1;
          curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
        }
        [prev, curr] = [curr, prev];
      }
      return prev[n];
    };

    // Relaxed matching: a young child's echo is rarely transcribed cleanly, so we
    // accept loose phonetic-ish matches rather than demanding an exact word.
    const fuzzyWordMatch = (word: string, target: string): boolean => {
      const w = word.replace(/[^a-z]/g, "");
      const t = target.replace(/[^a-z]/g, "");
      if (!w || !t) return false;
      if (w === t) return true;
      if (w.includes(t) || t.includes(w)) return true;
      // Looser: allow ~1 error per 2.5 characters (min 1) — scales with word length.
      const tol = Math.max(1, Math.round(t.length / 2.5));
      if (editDistance(w, t) <= tol) return true;
      // Shared prefix: first 3 chars (or the first half for short words).
      const pfx = Math.min(3, Math.ceil(t.length / 2));
      if (t.length >= 3 && w.length >= pfx && w.startsWith(t.substring(0, pfx))) return true;
      return false;
    };

    const clearSpeechTimer = () => {
      if (speechAcceptTimer) { clearTimeout(speechAcceptTimer); speechAcceptTimer = null; }
    };
    const settleMatched = (kind: "word" | "speech") => {
      if (settled) return;
      settled = true;
      clearSpeechTimer();
      stopRecognition();
      setSoundActive(false);
      setMatchKind(kind);
      setWordState("matched");
      setTimeout(() => advance("matched"), 1100);
    };
    const settleMissed = () => {
      if (settled) return;
      settled = true;
      clearSpeechTimer();
      stopRecognition();
      setSoundActive(false);
      setWordState("missed");
    };
    // Hybrid accept: once the child has clearly spoken, accept the echo shortly
    // after they pause — a real word-match still wins if it arrives first.
    const scheduleHeardAccept = () => {
      if (settled || !heardSpeech) return;
      clearSpeechTimer();
      speechAcceptTimer = setTimeout(() => settleMatched("speech"), 1400);
    };

    recognition.onresult = (event: any) => {
      let full = "";
      for (let i = 0; i < event.results.length; i++) {
        full += event.results[i][0].transcript;
      }
      setTranscript(full);
      if (full.trim()) { heardSpeech = true; setSoundActive(true); }

      const latest = event.results[event.results.length - 1];
      const isFinal = latest?.isFinal;
      addDebug(`onresult: "${full.trim()}" (final=${isFinal})`);

      if (settled) return;

      // Check ALL results, both interim and final, across all alternatives
      for (let i = 0; i < event.results.length; i++) {
        for (let j = 0; j < event.results[i].length; j++) {
          const alt = event.results[i][j].transcript;
          if (isMatch(alt)) {
            addDebug(`MATCH via alt[${i}][${j}]: "${alt}"`);
            settleMatched("word");
            return;
          }
        }
      }
      // Also check full accumulated transcript
      if (isMatch(full)) {
        addDebug(`MATCH via full transcript: "${full}"`);
        settleMatched("word");
        return;
      }
      // No exact match yet — but the child spoke, so accept shortly after they pause.
      scheduleHeardAccept();
    };

    recognition.onerror = (e: any) => {
      addDebug(`onerror: ${e.error} (settled=${settled})`);
      if (settled) return;
      if (e.error === "not-allowed") {
        settleMissed();
      }
    };

    recognition.onend = () => {
      addDebug(`onend fired (settled=${settled})`);
      if (settled) return;
      // Gentle backoff: a quick first restart minimises the dead window where the
      // child's echo would be missed, but if recognition keeps ending immediately
      // (e.g. mic contention) we ease off so the mic doesn't visibly thrash.
      restartAttempts++;
      const delay = Math.min(150 + restartAttempts * 75, 600);
      setTimeout(() => {
        if (settled) return;
        try {
          recognition.start();
          addDebug("restarted recognition (same instance)");
        } catch {
          try {
            const Fresh = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
            if (!Fresh) return;
            const fresh = new Fresh();
            fresh.continuous = true;
            fresh.interimResults = true;
            fresh.lang = "en-US";
            fresh.maxAlternatives = 6;
            fresh.onresult = recognition.onresult;
            fresh.onerror = recognition.onerror;
            fresh.onend = recognition.onend;
            fresh.onstart = recognition.onstart;
            fresh.onaudiostart = recognition.onaudiostart;
            fresh.onsoundstart = recognition.onsoundstart;
            fresh.onsoundend = recognition.onsoundend;
            fresh.onspeechstart = recognition.onspeechstart;
            fresh.onspeechend = recognition.onspeechend;
            recognitionRef.current = fresh;
            fresh.start();
            addDebug("restarted recognition (fresh instance)");
          } catch (err) {
            addDebug(`restart FAILED: ${err instanceof Error ? err.message : String(err)}`);
          }
        }
      }, delay);
    };

    recognition.onstart = () => {
      addDebug("onstart: recognition active");
    };

    recognition.onaudiostart = () => {
      addDebug("onaudiostart: mic audio flowing");
    };

    recognition.onsoundstart = () => {
      addDebug("onsoundstart: sound detected");
      // Mic is clearly live — drop the backoff so restarts stay snappy mid-attempt.
      restartAttempts = 0;
      setSoundActive(true);
    };
    recognition.onsoundend = () => { setSoundActive(false); };

    recognition.onspeechstart = () => {
      addDebug("onspeechstart: speech detected");
      heardSpeech = true;
      setSoundActive(true);
    };
    recognition.onspeechend = () => {
      addDebug("onspeechend: speech ended");
      setSoundActive(false);
      scheduleHeardAccept();
    };

    // Start recognition
    const tryStart = (delay: number, attempt: number) => {
      setTimeout(() => {
        if (settled) return;
        try {
          recognition.start();
          addDebug(`start() OK (attempt ${attempt}, delay ${delay}ms)`);
        } catch (err) {
          addDebug(`start() FAILED attempt ${attempt}: ${err instanceof Error ? err.message : String(err)}`);
          if (attempt < 3) tryStart(delay + 300, attempt + 1);
        }
      }, delay);
    };
    tryStart(300, 0);

    // Hard timeout (10s). If the child clearly spoke at any point, accept it
    // (hybrid); only mark missed when nothing was heard at all.
    timerRef.current = setTimeout(() => {
      if (settled) return;
      if (heardSpeech) {
        addDebug("HARD TIMEOUT (10s) — heard speech, accepting");
        settleMatched("speech");
      } else {
        addDebug("HARD TIMEOUT (10s) — nothing heard, marking missed");
        settleMissed();
      }
    }, 10000);
  }, [advance, stopRecognition, addDebug]);

  const playAndListen = useCallback(async () => {
    const word = words[currentIdx];
    if (!word) return;
    setWordState("playing");
    setTranscript("");
    setMatchKind(null);
    setSoundActive(false);
    await speakWord(word.text);
    // Release any mic stream BEFORE starting recognition. A held getUserMedia +
    // AudioContext monopolizes the mic on Chrome, so SpeechRecognition receives
    // zero audio (visualizer bars move but "Heard:" stays empty → no match).
    // Regression history: fixed in cacb1b2 (R57), re-broken by 8367dbe (R58
    // "restore mic visualizer"). DO NOT re-add a live getUserMedia visualizer here.
    if (micStream) {
      micStream.getTracks().forEach((t) => t.stop());
      setMicStream(null);
    }
    // Let the audio hardware fully release before recognition grabs the mic.
    await new Promise((r) => setTimeout(r, 500));
    setWordState("listening");
    startListening(word.text);
  }, [currentIdx, words, speakWord, startListening, micStream]);

  // Start the test
  const beginTest = useCallback(async () => {
    setStarted(true);
    playAndListen();
  }, [playAndListen]);

  useEffect(() => {
    return () => {
      stopRecognition();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.src = "";
        audioRef.current = null;
      }
    };
  }, [stopRecognition]);

  const resetStage = useCallback(() => {
    setCurrentIdx(0);
    setWordState("idle");
    setTranscript("");
    setResults([]);
    setTaskComplete(false);
    setForceComplete(false);
    setStarted(false);
    setMatchKind(null);
    setSoundActive(false);
  }, []);

  const handleSkipStage = useCallback(async () => {
    stopRecognition();
    if (micStream) { micStream.getTracks().forEach((t) => t.stop()); setMicStream(null); }
    const sid = getCurrentSessionId();
    if (sid) {
      await addBiomarker(sid, "communication_responsiveness", {
        gazeScore: 0.5,
        motorScore: 0.5,
        vocalizationScore: 0.5,
      }).catch(() => {});
    }
    router.push("/intake/behavioral-observation");
  }, [router, stopRecognition, micStream]);

  const word = words[currentIdx];
  const matchedCount = results.filter((r) => r === "matched").length;
  const meetsCriteria = matchedCount >= MIN_MATCHED;

  return (
    <div className="page">
      <nav className="nav">
        <Link href="/" className="logo"><img src="/logo.jpeg" alt="" className="logo-icon" /><span>Auti<em>Sense</em></span></Link>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
          <span style={{ fontSize: "0.88rem", color: "var(--text-muted)", fontWeight: 600 }}>
            Step {STEP_IDX + 1} of {STEPS.length}
          </span>
        </div>
      </nav>

      <div className="progress-wrap">
        <div className="progress-steps">
          {STEPS.map((s, i) => (
            <div key={s} style={{ display: "flex", alignItems: "center", flex: i < STEPS.length - 1 ? 1 : "none" }}>
              <div className={`step-dot ${i < STEP_IDX ? "done" : i === STEP_IDX ? "active" : "upcoming"}`} title={s}>
                {i < STEP_IDX ? "\u2713" : i + 1}
              </div>
              {i < STEPS.length - 1 && <div className={`step-line ${i < STEP_IDX ? "done" : ""}`} />}
            </div>
          ))}
        </div>
      </div>

      <main className="main" style={{ position: "relative" }}>
        <SkipStageDialog onConfirm={handleSkipStage} />
        <div className="fade fade-1" style={{ textAlign: "center", marginBottom: 28 }}>
          <div className="breathe-orb" style={{ margin: "0 auto" }}>
            <div className="breathe-inner">{"\u{1F50A}"}</div>
          </div>
        </div>

        <div className="chip fade fade-1">Step 4 &mdash; Word Echo</div>
        <h1 className="page-title fade fade-2">
          Word echo <em>challenge</em>
        </h1>
        <p className="subtitle fade fade-2">
          We&apos;ll say a word out loud. Encourage your child to say it back!
          This tests audio processing and speech production.
        </p>

        {/* Loading */}
        {isLoading && (
          <div className="card fade fade-3" style={{ padding: "32px 28px", textAlign: "center" }}>
            <div style={{
              width: 32, height: 32, border: "3px solid var(--sage-200)",
              borderTopColor: "var(--sage-500)", borderRadius: "50%",
              animation: "spin 0.8s linear infinite", margin: "0 auto 16px",
            }} />
            <p style={{ color: "var(--text-muted)", fontWeight: 600 }}>Generating words...</p>
          </div>
        )}

        {/* Load error */}
        {loadError && !isLoading && words.length === 0 && (
          <div className="card fade fade-3" style={{ padding: "32px 28px", textAlign: "center" }}>
            <p style={{ color: "var(--text-muted)", marginBottom: 16 }}>Failed to load words.</p>
            <button className="btn btn-primary" onClick={() => window.location.reload()}>
              Retry
            </button>
          </div>
        )}

        {/* Pre-start */}
        {!isLoading && words.length > 0 && !started && (
          <div className="fade fade-3" style={{ textAlign: "center" }}>
            <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)", marginBottom: 20 }}>
              Make sure your volume is up! We&apos;ll play {words.length} words and listen for echoes.
            </p>
            {!micAvailable && (
              <div style={{
                padding: "12px 20px", borderRadius: 12, background: "var(--peach-100)",
                border: "2px solid var(--peach-300)", marginBottom: 16,
                fontSize: "0.85rem", color: "var(--text-secondary)",
              }}>
                Speech recognition is not available in this browser. Try Chrome on desktop.
              </div>
            )}
            <button className="btn btn-primary" onClick={beginTest}
              style={{ minHeight: 52, padding: "12px 36px" }}>
              {"\u{1F50A}"} Start Word Echo
            </button>
          </div>
        )}

        {/* Active test */}
        {started && !taskComplete && word && (
          <div className="card fade fade-3" style={{ padding: "32px 28px", textAlign: "center" }}>
            <p style={{ fontSize: "0.85rem", color: "var(--text-muted)", marginBottom: 16, fontWeight: 600 }}>
              Word {currentIdx + 1} of {words.length}
            </p>

            {/* Always show the word prominently */}
            <div style={{ fontSize: "3.5rem", marginBottom: 8 }}>{word.emoji}</div>
            <h2 style={{
              fontFamily: "'Fredoka',sans-serif", fontWeight: 700,
              fontSize: "2.2rem", color: "var(--sage-600)", marginBottom: 16,
              letterSpacing: "0.5px",
            }}>
              {"\u201C"}{word.text}{"\u201D"}
            </h2>

            {wordState === "idle" && (
              <button className="btn btn-primary" onClick={playAndListen} style={{ minHeight: 48, padding: "10px 28px" }}>
                {"\u{1F50A}"} Play Word
              </button>
            )}

            {wordState === "playing" && (
              <div>
                {/* Speaker wave animation */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 5, height: 48, marginBottom: 12 }}>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      style={{
                        width: 8,
                        borderRadius: 4,
                        background: "var(--sage-400)",
                        animation: `vizBar 0.6s ease-in-out ${i * 0.1}s infinite alternate`,
                      }}
                    />
                  ))}
                </div>
                <p style={{ color: "var(--sage-500)", fontWeight: 700, fontSize: "0.95rem" }}>
                  {"\u{1F50A}"} Speaking...
                </p>
              </div>
            )}

            {wordState === "listening" && (
              <div>
                <p style={{
                  fontWeight: 600, fontSize: "1rem", color: "var(--text-secondary)", marginBottom: 12,
                }}>
                  Your turn! Say &ldquo;{word.text}&rdquo;
                </p>

                {/* Listening bars driven by the recognizer's own sound/speech events
                    (soundActive) — they only move when it actually hears the child.
                    Deliberately NOT a live getUserMedia meter: holding a mic stream
                    here starves SpeechRecognition (see playAndListen / DOCS R57+R59). */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 5, height: 48, marginBottom: 16 }}>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      style={{
                        width: 8,
                        height: soundActive ? undefined : 8,
                        borderRadius: 4,
                        background: soundActive ? "#e53e3e" : "var(--sage-200)",
                        transition: "background 150ms ease, height 150ms ease",
                        animation: soundActive ? `vizBar 0.5s ease-in-out ${i * 0.08}s infinite alternate` : "none",
                      }}
                    />
                  ))}
                </div>

                <div style={{
                  display: "inline-flex", alignItems: "center", gap: 8,
                  padding: "8px 20px", borderRadius: "var(--r-full)",
                  background: "var(--sage-50)", border: "2px solid var(--sage-300)",
                }}>
                  <div style={{
                    width: 10, height: 10, borderRadius: "50%", background: "#e53e3e",
                    animation: "pulse-dot 1s ease-in-out infinite",
                  }} />
                  <span style={{ fontWeight: 700, color: "var(--sage-600)", fontSize: "0.85rem" }}>
                    Listening...
                  </span>
                </div>
              </div>
            )}

            {wordState === "matched" && (
              <div>
                <div style={{
                  width: 48, height: 48, borderRadius: "50%", background: "var(--sage-500)",
                  color: "var(--on-primary)", display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "1.4rem", fontWeight: 700, margin: "0 auto 12px",
                }}>
                  {"\u2713"}
                </div>
                <p style={{ fontSize: "1.1rem", fontWeight: 700, color: "var(--sage-600)" }}>
                  {matchKind === "speech" ? "Nice try \u2014 heard you!" : "Great match!"}
                </p>
              </div>
            )}

            {wordState === "missed" && (
              <div>
                <p style={{ fontSize: "1rem", fontWeight: 600, color: "var(--text-muted)", marginBottom: 16 }}>
                  No match detected &mdash; that&apos;s okay!
                </p>
                <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
                  <button className="btn btn-primary"
                    style={{ minHeight: 44, padding: "8px 20px", fontSize: "0.9rem" }}
                    onClick={() => { setWordState("idle"); setTranscript(""); playAndListen(); }}>
                    Replay &amp; Retry
                  </button>
                  <button className="btn btn-secondary"
                    style={{ minHeight: 44, padding: "8px 20px", fontSize: "0.9rem" }}
                    onClick={() => advance("missed")}>
                    Next Word {"\u2192"}
                  </button>
                </div>
              </div>
            )}

            {/* Live transcript */}
            {(wordState === "listening" || wordState === "matched" || wordState === "missed") && transcript && (
              <div style={{
                marginTop: 16, padding: "12px 20px", borderRadius: 12,
                background: "var(--sage-50)", border: "2px solid var(--sage-300)",
              }}>
                <div style={{
                  fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 700,
                  marginBottom: 4, textTransform: "uppercase", letterSpacing: "0.05em",
                }}>
                  Heard:
                </div>
                <p style={{
                  fontSize: "1.4rem", fontWeight: 700,
                  color: wordState === "matched" ? "var(--sage-600)" : "var(--text-primary)",
                  fontFamily: "'Fredoka',sans-serif", margin: 0,
                }}>
                  {"\u201C"}{transcript}{"\u201D"}
                </p>
              </div>
            )}

            {/* Progress dots */}
            <div style={{ display: "flex", gap: 6, justifyContent: "center", marginTop: 20 }}>
              {words.map((_, i) => (
                <div key={i} style={{
                  width: 10, height: 10, borderRadius: "50%",
                  background: i < results.length
                    ? (results[i] === "matched" ? "var(--sage-500)" : "var(--peach-300)")
                    : i === currentIdx ? "var(--sky-300)" : "var(--sage-100)",
                  transition: "background 300ms ease",
                }} />
              ))}
            </div>

          </div>
        )}

        {/* Completion */}
        {taskComplete && (
          <>
            {meetsCriteria || forceComplete ? (
              <div className="card fade fade-3" style={{ padding: "32px 28px", textAlign: "center", background: "var(--sage-50)", borderColor: "var(--sage-300)" }}>
                <div style={{ fontSize: "2.5rem", marginBottom: 14 }}>{"\u{1F3B5}"}</div>
                <h2 style={{ fontFamily: "'Fredoka',sans-serif", fontWeight: 600, fontSize: "1.3rem", marginBottom: 14 }}>
                  Word echo complete!
                </h2>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem" }}>
                  {matchedCount} of {words.length} words echoed successfully.
                </p>
              </div>
            ) : (
              <div className="card fade fade-3" style={{ padding: "32px 28px", textAlign: "center" }}>
                <div style={{ fontSize: "2.5rem", marginBottom: 14 }}>{"\u{1F504}"}</div>
                <h2 style={{ fontFamily: "'Fredoka',sans-serif", fontWeight: 600, fontSize: "1.3rem", marginBottom: 10 }}>
                  Let&apos;s try again!
                </h2>
                <p style={{ color: "var(--text-secondary)", fontSize: "0.9rem", marginBottom: 20 }}>
                  Only {matchedCount} of {words.length} words echoed. We need at least {MIN_MATCHED} to continue.
                </p>
                <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
                  <button className="btn btn-primary" onClick={resetStage}
                    style={{ minHeight: 44, padding: "8px 24px" }}>
                    Try Again
                  </button>
                  <button className="btn btn-outline" onClick={() => setForceComplete(true)}
                    style={{ minHeight: 44, padding: "8px 24px" }}>
                    Skip This Step
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {/* Navigation */}
        <div className="fade fade-4" style={{ display: "flex", gap: 12, marginTop: 28 }}>
          <Link href="/intake/device-check" className="btn btn-outline" style={{ minWidth: 100 }}>
            {"\u2190"} Back
          </Link>
          <button className="btn btn-primary btn-full"
            disabled={!taskComplete || (!meetsCriteria && !forceComplete)}
            onClick={async () => {
              if (micStream) { micStream.getTracks().forEach((t) => t.stop()); setMicStream(null); }
              const sid = getCurrentSessionId();
              if (sid) {
                await addBiomarker(sid, "communication_responsiveness", {
                  gazeScore: 0.5,
                  motorScore: 0.5,
                  vocalizationScore: Math.min(1, matchedCount / words.length),
                }).catch(() => {});
              }
              router.push("/intake/behavioral-observation");
            }}>
            Continue {"\u2192"}
          </button>
        </div>
      </main>

      <style jsx>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        @keyframes vizBar {
          0% { height: 6px; }
          100% { height: 40px; }
        }
        @keyframes pulse-dot {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.4; transform: scale(0.8); }
        }
      `}</style>
    </div>
  );
}
