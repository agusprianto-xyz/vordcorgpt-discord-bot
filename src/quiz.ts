export interface Quiz {
  question: string;
  options: string[];
  /** Indeks jawaban benar (0..3). */
  answer: number;
  explanation: string;
}

export const LETTERS = ["A", "B", "C", "D"] as const;

export function buildQuizPrompt(topic: string, difficulty: string): string {
  return (
    `Create one ${difficulty} multiple-choice quiz question in English about this topic: """${topic}""". ` +
    `It must have exactly 4 different options and exactly one correct answer that is factually certain. ` +
    `Reply with raw JSON only, no code fences and no other text, in this shape: ` +
    `{"question":"...","options":["...","...","...","..."],"answer":0,"explanation":"..."} ` +
    `where "answer" is the index (0 to 3) of the correct option. Keep the question under 300 characters, ` +
    `each option under 100 characters, and the explanation under 300 characters.`
  );
}

/** Membaca jawaban AI. Mengembalikan null kalau bentuknya tidak bisa dipercaya (jangan ditebak-tebak). */
export function parseQuiz(raw: string): Quiz | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;

  let data: unknown;
  try {
    data = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const q = data as Record<string, unknown>;

  const question = typeof q.question === "string" ? q.question.trim() : "";
  if (!question || question.length > 500) return null;

  if (!Array.isArray(q.options) || q.options.length !== 4) return null;
  const options = q.options.map((o) => (typeof o === "string" || typeof o === "number" ? String(o).trim() : ""));
  if (options.some((o) => !o || o.length > 200)) return null;
  if (new Set(options.map((o) => o.toLowerCase())).size !== 4) return null;

  let answer = -1;
  if (typeof q.answer === "number") answer = q.answer;
  else if (typeof q.answer === "string" && /^[A-Da-d]$/.test(q.answer.trim())) {
    answer = q.answer.trim().toUpperCase().charCodeAt(0) - 65;
  }
  if (!Number.isInteger(answer) || answer < 0 || answer > 3) return null;

  const explanation = typeof q.explanation === "string" ? q.explanation.trim().slice(0, 700) : "";
  return { question, options, answer, explanation };
}

/** Mengacak urutan pilihan (Fisher-Yates) supaya posisi jawaban benar tidak bisa ditebak dari kebiasaan AI. */
export function shuffleQuiz(quiz: Quiz, random: () => number = Math.random): Quiz {
  const order = [0, 1, 2, 3];
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j]!, order[i]!];
  }
  return {
    ...quiz,
    options: order.map((i) => quiz.options[i]!),
    answer: order.indexOf(quiz.answer),
  };
}
