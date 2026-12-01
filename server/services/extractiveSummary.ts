export interface SummaryPassage {
  title: string;
  file_name: string;
  page_number: number;
  content: string;
}

const STOP_WORDS = new Set([
  "about", "after", "also", "and", "are", "because", "been", "between", "from",
  "have", "into", "more", "most", "that", "the", "their", "there", "these",
  "they", "this", "through", "using", "were", "which", "with"
]);

function wordsIn(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) || [])
    .filter(word => !STOP_WORDS.has(word));
}

export function buildExtractiveChapterSummary(chapter: string, passages: SummaryPassage[]): string {
  const topicWords = new Set(wordsIn(chapter));
  const seen = new Set<string>();
  const candidates = passages.flatMap((passage, passageIndex) =>
    (passage.content.match(/[^.!?]+[.!?]?/g) || [])
      .map(sentence => sentence.trim())
      .filter(sentence => sentence.length >= 30)
      .map((text, sentenceIndex) => {
        const key = text.toLowerCase();
        if (seen.has(key)) return null;
        seen.add(key);
        const lower = text.toLowerCase();
        const score = [...topicWords].reduce((total, word) => total + (lower.includes(word) ? 1 : 0), 0);
        return { text, passage, score, order: passageIndex * 1000 + sentenceIndex };
      })
      .filter((candidate): candidate is NonNullable<typeof candidate> => candidate !== null)
  );
  const topicMatches = candidates.filter(candidate => candidate.score > 0);
  const selected = (topicMatches.length > 0 ? topicMatches : candidates)
    .sort((left, right) => right.score - left.score || left.order - right.order)
    .slice(0, 5);
  const terms = [...new Set(selected.flatMap(candidate => wordsIn(candidate.text)))].slice(0, 6);
  const title = chapter.trim() || passages[0]?.title || "Chapter Summary";

  return [
    "> Gemini generation is unavailable. This extractive summary uses only passages from your indexed documents.",
    `## ${title}`,
    "### Key concepts",
    ...selected.map(candidate =>
      `- **[${candidate.passage.file_name}, p. ${candidate.passage.page_number}]** ${candidate.text}`
    ),
    ...(terms.length ? ["### Terms found in the passages", `- ${terms.join(", ")}`] : []),
    ...(terms.length
      ? ["### Exam review prompts", ...terms.slice(0, 3).map(term => `- Define **${term}** using the cited passages above.`)]
      : [])
  ].join("\n\n");
}
