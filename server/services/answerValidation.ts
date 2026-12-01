export interface AnswerFormat {
  requestedCount: number | null;
  format: "points" | "differences" | "steps" | "examples" | "mcq" | "table" | "general";
}

export function detectAnswerFormat(question: string): AnswerFormat {
  const normalized = question.toLowerCase();
  const countMatch = normalized.match(/\b(\d+)\s*(points?|differences?|steps?|examples?|mcqs?|items?|rows?|questions?)\b/)
    || normalized.match(/\b(five|six|seven|ten)\s*(points?|differences?|steps?|examples?|mcqs?|items?|rows?|questions?)\b/);
  const words: Record<string, number> = { five: 5, six: 6, seven: 7, ten: 10 };
  const requestedCount = countMatch
    ? (/^\d+$/.test(countMatch[1]) ? Number(countMatch[1]) : words[countMatch[1]])
    : null;

  let format: AnswerFormat["format"] = "general";
  if (/\b(mcq|mcqs|multiple[- ]choice)\b/.test(normalized)) format = "mcq";
  else if (/\bdifferences?\b/.test(normalized) || /\bcompare\b/.test(normalized)) format = "differences";
  else if (/\bsteps?|workflow|process\b/.test(normalized)) format = "steps";
  else if (/\bexamples?\b/.test(normalized)) format = "examples";
  else if (requestedCount) format = "points";
  else if (/table|parameter\s*\|/.test(normalized)) format = "table";
  return { requestedCount, format };
}

export function countNumberedItems(answer: string): number {
  const matches = answer.match(/(?:^|\n)\s*(?:\d+[.)]|[-*])\s+/gm) || [];
  return matches.length;
}

export function countMcqs(answer: string): number {
  const matches = answer.match(/(?:^|\n)\s*(?:Q|Question)\s*\d+|(?:^|\n)\s*\d+[.)]\s*[^\n]+\?/gim) || [];
  return matches.length;
}

export function countTableRows(answer: string): number {
  return answer
    .split(/\n/)
    .filter(line => /^\|/.test(line.trim()))
    .filter(line => !/\|\s*-{3}/.test(line))
    .filter(line => !/\|\s*(Parameter|Comparison|Difference|Item)\s*\|/i.test(line))
    .length;
}

export function validateAnswerFormat(answer: string, format: AnswerFormat): { valid: boolean; count: number } {
  if (!format.requestedCount) return { valid: answer.trim().length > 0, count: 0 };
  if (format.format === "mcq") {
    const count = countMcqs(answer);
    return { valid: count === format.requestedCount, count };
  }
  if (format.format === "differences" && answer.includes("|")) {
    const count = countTableRows(answer);
    return { valid: count === format.requestedCount, count };
  }
  const count = countNumberedItems(answer);
  return { valid: count === format.requestedCount, count };
}

export function answerContainsDuplicateItems(answer: string): boolean {
  const items = answer
    .split(/\n/)
    .map(line => line.replace(/^\s*(?:\d+[.)]|[-*])\s*/, "").replace(/\[[SF]\d+\]/gi, "").trim().toLowerCase())
    .filter(line => line.length >= 20);
  const unique = new Set(items);
  return unique.size !== items.length;
}
