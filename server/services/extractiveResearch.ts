export interface ResearchPassage {
  title: string;
  file_name: string;
  content: string;
  page_number: number;
}

export function buildExtractiveResearch(topic: string, passages: ResearchPassage[]) {
  const topicTerms = [...new Set(
    (topic.toLowerCase().match(/[a-z0-9][a-z0-9-]{2,}/g) || [])
      .filter(term => !["and", "are", "for", "from", "not", "the", "this", "with"].includes(term))
  )];
  const seen = new Set<string>();
  const evidence = passages.flatMap((passage, index) =>
    (passage.content.match(/[^.!?]+[.!?]?/g) || [])
      .map(sentence => sentence.trim())
      .filter(sentence => sentence.length >= 35 && sentence.length <= 500)
      .filter(sentence => {
        const key = sentence.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map(sentence => ({
        passage,
        sentence,
        index,
        score: topicTerms.reduce((score, term) =>
          score + (sentence.toLowerCase().includes(term) ? 1 : 0), 0)
      }))
  );
  const topicMatches = evidence.filter(item => item.score > 0);
  const selected = (topicMatches.length ? topicMatches : evidence)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, 8);

  return {
    executiveSummary: `AI synthesis is temporarily unavailable. This report lists source-grounded passages matching “${topic}”; it does not infer a consensus or contradictions.`,
    findings: selected.map((item, index) => ({
      id: `extractive-finding-${index + 1}`,
      claim: `Indexed evidence from ${item.passage.file_name} (page ${item.passage.page_number})`,
      evidenceSnippet: item.sentence,
      confidenceScore: 1,
      sourceDocument: item.passage.file_name
    })),
    contradictions: [],
    sourcesUsed: Array.from(new Set(selected.map(item => item.passage.file_name))),
    mode: "extractive"
  };
}
