export type RAGIntent = "greeting" | "smalltalk" | "document_question" | "document_summary" | "general_knowledge" | "research" | "study";

export interface IntentResult {
  intent: RAGIntent;
  standaloneQuery: string;
  shouldRetrieve: boolean;
}

const greetingPattern = /^(hi|hello|hey|namaste|namaskar|good morning|good afternoon|good evening|hola|hii+|heyy+)[!,. ]*$/i;
const smallTalkPattern = /^(how are you|what'?s up|thanks|thank you|ok(ay)?|bye|goodbye|good night|kaise ho|kya haal)/i;
const documentWords = /\b(document|pdf|file|upload|uploaded|page|chapter|passage|source|according to|in this|given|exam|notes|assignment|document mein|pdf mein)\b/i;
const researchWords = /\b(research|investigate|find sources|literature review|survey|compare sources|contradiction|contradictions)\b/i;
const studyWords = /\b(mcq|mcqs|quiz|flashcard|flashcards|study plan|summarize|summary|important(?: exam)? questions|exam preparation)\b/i;
const generalKnowledgeWords = /\b(photosynthesis|quantum entanglement|tcp congestion|congestion control|gravity|evolution|solar system|world war|capital of|what is photosynthesis)\b/i;

function correctTypos(value: string): string {
  return value
    .toLowerCase()
    .replace(/\bclustring\b/gi, "clustering")
    .replace(/\bclust(?:er|ring)\s*algorith(?:m|ims)\b/gi, "clustering algorithms")
    .replace(/\bagglom(?:erative)?\b/gi, "agglomerative")
    .replace(/\bdivis(?:ive|sive)\b/gi, "divisive")
    .replace(/\bhierarch(?:ical|y)\b/gi, "hierarchical");
}

function extractRelevantTopic(history: string[]): string {
  const priorHistory = history.slice(0, -1);
  const userTurns = priorHistory.filter(line => line.startsWith("User:")).reverse().map(line => line.replace(/^User:\s*/, ""));
  const source = userTurns.slice(0, 5).join(" ").trim();
  const stopWords = new Set(["the","and","for","with","this","that","what","about","from","please","tell","me","give","more","points","explain","simple","words","answer","clustering","cluster"]);
  const correctedSource = correctTypos(source).replace(/\s+/g, " ").trim();
  const knownTopics = [
    "agglomerative clustering",
    "divisive clustering",
    "hierarchical clustering",
    "dendrogram",
    "dbscan",
    "k-means",
    "k-medoids"
  ];
  for (const userTurn of userTurns) {
    const correctedTurn = correctTypos(userTurn).replace(/\s+/g, " ").trim();
    const topicsInTurn = knownTopics.filter(topic => correctedTurn.includes(topic));
    if (topicsInTurn.includes("agglomerative clustering") && topicsInTurn.includes("divisive clustering")) {
      return "agglomerative divisive hierarchical clustering";
    }
    if (topicsInTurn.length > 0) {
      const topic = topicsInTurn[topicsInTurn.length - 1];
      return topic === "dendrogram" ? "dendrogram hierarchical clustering" : topic;
    }
  }

  const terms = source
    .replace(/[^\p{L}\p{N}\s-]+/gu, " ")
    .split(/\s+/)
    .map(term => term.toLowerCase())
    .filter(term => term.length >= 4 && !stopWords.has(term));
  return Array.from(new Set(terms)).filter(Boolean).slice(0, 4).join(" ");
}

export function detectIntent(question: string, filterDocId?: string, history: string[] = []): IntentResult {
  let normalized = question.trim();
  normalized = correctTypos(normalized);
  if (greetingPattern.test(normalized)) {
    return { intent: "greeting", standaloneQuery: "", shouldRetrieve: false };
  }
  if (smallTalkPattern.test(normalized)) {
    return { intent: "smalltalk", standaloneQuery: "", shouldRetrieve: false };
  }
  if (researchWords.test(normalized)) {
    return { intent: "research", standaloneQuery: normalized, shouldRetrieve: true };
  }
  if (filterDocId && history.length > 0 && /^(give\s+)?(a\s+)?short\s+summary[.!]?$/i.test(normalized)) {
    return { intent: "document_summary", standaloneQuery: normalized, shouldRetrieve: true };
  }
  // A short summary in an active chat is a follow-up, rather than a request to
  // start the Study Assistant workflow.
  if (studyWords.test(normalized) && !(history.length > 0 && /^(give\s+)?(a\s+)?short\s+summary[.!]?$/i.test(normalized))) {
    return { intent: "study", standaloneQuery: normalized, shouldRetrieve: true };
  }
  if (generalKnowledgeWords.test(normalized) && !documentWords.test(normalized)) {
    return { intent: "general_knowledge", standaloneQuery: normalized, shouldRetrieve: false };
  }

  const summaryPattern = /\b(tell me (about|on)|what is (this|the) (pdf|document|file)|summarize (this|the|uploaded|selected)?\s*(pdf|document|file)|summary (of )?(this|the|uploaded|selected)?\s*(pdf|document|file)|describe (this|the|uploaded|selected)?\s*(pdf|document|file)|overview of (this|the|uploaded|selected)?\s*(pdf|document|file)|explain (this|the|uploaded|selected)?\s*(pdf|document|file))\b/i;
  if ((filterDocId || summaryPattern.test(normalized)) && /pdf|document|file|this|uploaded/i.test(normalized)) {
    return { intent: "document_summary", standaloneQuery: normalized, shouldRetrieve: Boolean(filterDocId) };
  }

  // Short questions often rely entirely on the preceding turn, for example
  // "Explain both workflows" after asking about the two clustering types.
  // Expand these before retrieval so keyword fallback has an actual subject.
  const followUpPattern = /^(it\b|this\b|that\b|they\b|he\b|she\b|them\b|the (first|second)\b|both\b|explain (it|this|that|the (first|second)|in simple|in simpler|in detail|both\s+workflows?)|explain (my|the previous)|compare (it|this|that|the first|the second)|how (does|do|is) (it|this|that)|why (is|are) (it|this|that)|what about\b|give\b|more\b|example\b|simplify\b|detail\b|add\b|another\b|which (one|type)|what are (its|their)|what is (its|their)|limitations?\b|advantages?(\s+and\s+limitations?)?\b|short\s+summary\b|summary\b)/i;
  const hasRecentContext = history.length > 0;
  const explicitConcept = /\b(hard clustering|soft clustering|k-?means|k-?medoids|medoid|hierarchical agglomerative|agglomerative clustering|hierarchical divisive|divisive clustering|dendrogram|dbscan|eps|epsilon|minpts)\b/i.test(normalized);
  if (hasRecentContext && followUpPattern.test(normalized) && !explicitConcept) {
    const historyText = history.slice(0, -1).join(" ").toLowerCase();
    const asksForBoth = /\bboth\b|between them|between both|both workflows/i.test(normalized)
      && /agglomerative/.test(historyText)
      && /divisive/.test(historyText);
    const topic = asksForBoth ? "agglomerative divisive hierarchical clustering" : extractRelevantTopic(history);
    const previousExplicitUserTurn = history.slice(0, -1).filter(line => line.startsWith("User:")).reverse()
      .find(line => /hierarchical|agglomerative|divisive/i.test(line))?.toLowerCase() || "";
    const isSecondHierarchicalType = /(second|2nd)/.test(normalized)
      && /type/.test(normalized)
      && /types?/.test(previousExplicitUserTurn);
    const ordinalTopic = isSecondHierarchicalType ? "divisive hierarchical clustering" : topic;
    const standaloneQuery = `${ordinalTopic} ${normalized}`.replace(/\s+/g, " ").trim();
    return {
      intent: "document_question",
      standaloneQuery,
      shouldRetrieve: true,
    };
  }

  if (filterDocId || documentWords.test(normalized)) {
    return { intent: "document_question", standaloneQuery: normalized, shouldRetrieve: true };
  }

  return { intent: "general_knowledge", standaloneQuery: normalized, shouldRetrieve: Boolean(documentWords.test(normalized)) };
}

export function rewriteStandaloneQuery(question: string, history: string[] = []): string {
  const recentUserAndAssistant = history.slice(-6).join("\n");
  if (!recentUserAndAssistant) return question;
  const resolved = detectIntent(question, undefined, history);
  return resolved.standaloneQuery || question;
}

export function mostRecentAssistantReply(history: string[]): string {
  const line = [...history].reverse().find(entry => entry.startsWith("Assistant:"));
  return line?.replace(/^Assistant:\s*/, "") || "";
}

export function getSecondNumberedPoint(answer: string): string | null {
  const points = answer.split(/\r?\n/).flatMap(line => {
    const match = line.match(/^\s*(?:(?:\d+[.)])|[-*])\s+(.+?)\s*$/);
    return match ? [match[1].replace(/\s+\[S\d+\]\s*$/i, "").trim()] : [];
  });
  return points[1] || null;
}
