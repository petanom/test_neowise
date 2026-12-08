import { classify as defaultClassify } from "./mock-ai.mjs";

export const TOPICS = new Set(["delivery", "pricing", "other"]);
export const MODEL_TIMEOUT_MS = 300;
export const MANUAL = { status: "manual_review", topic: null, draft: null };

// Разбор тела запроса: null, если ввод некорректен.
export function parseInput(raw) {
  try {
    const body = JSON.parse(raw);
    const text = body?.text;
    return typeof text === "string" && text.trim() ? text : null;
  } catch {
    return null;
  }
}

// Проверка ответа модели: только допустимая тема и непустой черновик.
export function validateModelOutput(output) {
  try {
    const data = JSON.parse(output);
    if (!TOPICS.has(data?.topic)) return null;
    if (typeof data.draft !== "string" || !data.draft.trim()) return null;
    return { status: "ready", topic: data.topic, draft: data.draft };
  } catch {
    return null;
  }
}

// Вызов модели с жёстким лимитом; любой сбой -> ручной разбор.
export async function triage(text, { classify = defaultClassify, timeoutMs = MODEL_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error("timeout"));
    }, timeoutMs);
  });
  try {
    const output = await Promise.race([classify(text, { signal: controller.signal }), timeout]);
    return validateModelOutput(output) ?? MANUAL;
  } catch {
    return MANUAL;
  } finally {
    clearTimeout(timer);
  }
}
