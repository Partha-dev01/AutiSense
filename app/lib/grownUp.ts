/**
 * Grown-up check: a multiplication question in front of things a child should
 * not change by accident. It keeps small children out; it is not a password and
 * protects nothing on the server. There is no PIN to set up or forget, and it
 * works offline.
 */
const UNLOCKED_KEY = "autisense-grownup-until";
const UNLOCKED_FOR_MS = 10 * 60 * 1000;

export interface GrownUpQuestion {
  a: number;
  b: number;
}

/** 12–19 times 3–9: quick for an adult, out of reach for most young children. */
export function makeGrownUpQuestion(random: () => number = Math.random): GrownUpQuestion {
  return { a: 12 + Math.floor(random() * 8), b: 3 + Math.floor(random() * 7) };
}

export function isGrownUpAnswer(question: GrownUpQuestion, answer: string): boolean {
  const text = answer.trim();
  return text !== "" && Number(text) === question.a * question.b;
}

export function isGrownUpUnlocked(now = Date.now()): boolean {
  try {
    return Number(sessionStorage.getItem(UNLOCKED_KEY)) > now;
  } catch {
    return false;
  }
}

/** Stays open for 10 minutes in this tab, so grown-ups are not asked twice. */
export function unlockForGrownUp(now = Date.now()): void {
  try {
    sessionStorage.setItem(UNLOCKED_KEY, String(now + UNLOCKED_FOR_MS));
  } catch {
    /* storage unavailable: the question is asked again next time */
  }
}
