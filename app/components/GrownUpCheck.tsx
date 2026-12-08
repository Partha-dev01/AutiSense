"use client";

import { useId, useState, type FormEvent } from "react";
import { isGrownUpAnswer, makeGrownUpQuestion, unlockForGrownUp } from "../lib/grownUp";

interface Props {
  /** What opens after the check, e.g. "change the settings". */
  action: string;
  onPass: () => void;
  onCancel: () => void;
}

export default function GrownUpCheck({ action, onPass, onCancel }: Props) {
  const inputId = useId();
  const [question, setQuestion] = useState(makeGrownUpQuestion);
  const [answer, setAnswer] = useState("");
  const [wrong, setWrong] = useState(false);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (isGrownUpAnswer(question, answer)) {
      unlockForGrownUp();
      onPass();
      return;
    }
    setWrong(true);
    setAnswer("");
    setQuestion(makeGrownUpQuestion());
  };

  return (
    <form
      onSubmit={submit}
      className="card"
      aria-label="Grown-up check"
      style={{ maxWidth: 380, width: "100%", margin: "0 auto", padding: "28px 24px", textAlign: "center" }}
    >
      <div style={{ fontSize: "2rem", marginBottom: 8 }} aria-hidden="true">🔒</div>
      <h2 style={{ fontFamily: "'Fredoka',sans-serif", fontWeight: 600, fontSize: "1.2rem", color: "var(--text-primary)" }}>
        Ask a grown-up
      </h2>
      <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)", margin: "6px 0 16px" }}>
        A grown-up can {action}.
      </p>
      <label htmlFor={inputId} style={{ display: "block", fontWeight: 700, color: "var(--text-primary)", marginBottom: 10 }}>
        What is {question.a} × {question.b}?
      </label>
      <input
        id={inputId}
        className="input"
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        inputMode="numeric"
        autoComplete="off"
        autoFocus
        maxLength={4}
        style={{ textAlign: "center", maxWidth: 160, margin: "0 auto", display: "block", scrollMarginBottom: 220 /* clear of the bottom menu */ }}
      />
      <p role="alert" style={{ minHeight: 24, fontSize: "0.85rem", color: "var(--text-secondary)", margin: "8px 0" }}>
        {wrong ? "Not quite. Here is another one." : ""}
      </p>
      <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
        <button type="button" className="btn btn-outline" onClick={onCancel} style={{ minHeight: 48, padding: "10px 22px" }}>
          Back
        </button>
        <button type="submit" className="btn btn-primary" style={{ minHeight: 48, padding: "10px 26px" }}>
          Open
        </button>
      </div>
    </form>
  );
}
