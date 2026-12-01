export interface ContradictionPassage {
  title: string;
  file_name: string;
  page_number: number;
  content: string;
}

export interface ExtractiveContradiction {
  pointOfConflict: string;
  claimA: string;
  sourceA: string;
  claimB: string;
  sourceB: string;
  synthesis: string;
}

const opposingLanguage = [
  {
    label: "increase versus decrease",
    first: /\b(?:increase[sd]?|increasing|higher|greater|more)\b/i,
    second: /\b(?:decrease[sd]?|decreasing|lower|smaller|less)\b/i,
  },
  {
    label: "positive versus negative",
    first: /\b(?:positive|beneficial|effective|supports?|improves?)\b/i,
    second: /\b(?:negative|harmful|ineffective|opposes?|worsens?)\b/i,
  },
  {
    label: "required versus not required",
    first: /\b(?:necessary|mandatory|(?<!not )required)\b/i,
    second: /\b(?:not required|unnecessary|optional|not necessary)\b/i,
  },
  {
    label: "present versus absent",
    first: /\b(?:present|exists?|available)\b/i,
    second: /\b(?:absent|does not exist|unavailable|missing)\b/i,
  },
];

const stopWords = new Set([
  "about", "after", "also", "and", "are", "because", "before", "between", "both", "from",
  "have", "into", "more", "most", "only", "other", "same", "than", "that", "their",
  "there", "these", "they", "this", "those", "through", "under", "using", "with", "within",
]);

function sentenceTerms(sentence: string): Set<string> {
  return new Set(
    (sentence.toLowerCase().match(/[a-z0-9-]{3,}/g) || [])
      .filter(term => !stopWords.has(term))
  );
}

export function buildExtractiveContradictions(
  passages: ContradictionPassage[],
): ExtractiveContradiction[] {
  const sentences = passages.flatMap(passage =>
    passage.content
      .split(/(?<=[.!?])\s+|\n+/)
      .map(sentence => sentence.replace(/^[-*•\d.)\s]+/, "").trim())
      .filter(sentence => sentence.length >= 40 && sentence.length <= 320)
      .map(sentence => ({ passage, sentence, terms: sentenceTerms(sentence) }))
  ).slice(0, 240);

  const findings = new Map<string, ExtractiveContradiction>();
  for (let firstIndex = 0; firstIndex < sentences.length; firstIndex++) {
    const first = sentences[firstIndex];
    for (let secondIndex = firstIndex + 1; secondIndex < sentences.length; secondIndex++) {
      const second = sentences[secondIndex];
      if (first.passage.file_name.toLowerCase() === second.passage.file_name.toLowerCase()) continue;

      const sharedTerms = Array.from(first.terms).filter(term => second.terms.has(term));
      const overlap = sharedTerms.length / Math.max(1, Math.min(first.terms.size, second.terms.size));
      if (sharedTerms.length < 2 || overlap < 0.6) continue;

      const opposition = opposingLanguage.find(rule =>
        (rule.first.test(first.sentence) && rule.second.test(second.sentence))
        || (rule.second.test(first.sentence) && rule.first.test(second.sentence))
      );
      if (!opposition) continue;

      const sourceA = `${first.passage.file_name}, page ${first.passage.page_number}`;
      const sourceB = `${second.passage.file_name}, page ${second.passage.page_number}`;
      const topic = first.passage.title && first.passage.title === second.passage.title
        ? first.passage.title
        : opposition.label;
      const key = [topic, sourceA, sourceB].sort().join("\u0000");
      if (findings.has(key)) continue;

      findings.set(key, {
        pointOfConflict: `Potential ${opposition.label} claim${first.passage.title ? ` about ${first.passage.title}` : ""}`,
        claimA: first.sentence,
        sourceA,
        claimB: second.sentence,
        sourceB,
        synthesis: "These passages use explicitly opposing language. The extractive fallback cannot determine which claim applies; review the cited context.",
      });
      if (findings.size >= 5) return Array.from(findings.values());
    }
  }

  return Array.from(findings.values());
}
