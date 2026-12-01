export interface StudyPassage {
  title: string;
  file_name: string;
  page_number: number;
  content: string;
}

const STOP_WORDS = new Set([
  "about", "after", "also", "and", "are", "because", "been", "between", "from",
  "have", "into", "more", "most", "that", "the", "their", "there", "these",
  "they", "this", "through", "using", "were", "which", "with", "what", "when",
  "where", "while", "will", "would", "should", "could", "from", "your"
]);

function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9][a-z0-9+#.-]{2,}/g) || [])
    .filter(token => !STOP_WORDS.has(token));
}

export function selectStudyPassages(topic: string, passages: StudyPassage[], limit = 30): StudyPassage[] {
  const topicTerms = [...new Set(tokens(topic))];
  return passages
    .map((passage, index) => {
      const searchable = `${passage.title} ${passage.file_name} ${passage.content}`.toLowerCase();
      const score = topicTerms.reduce((total, term) => total + (searchable.includes(term) ? 1 : 0), 0);
      return { passage, score, index };
    })
    .filter(item => topicTerms.length === 0 || item.score > 0)
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .slice(0, limit)
    .map(item => item.passage);
}

function sentencesFrom(passages: StudyPassage[]): Array<{ text: string; source: string }> {
  const seen = new Set<string>();
  return passages.flatMap(passage =>
    (passage.content.match(/[^.!?]+[.!?]?/g) || [])
      .map(sentence => sentence.replace(/^\s*[-*•]\s*/, "").trim())
      .filter(sentence => sentence.length >= 35 && sentence.length <= 420)
      .filter(sentence => {
        const key = sentence.toLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map(text => ({ text, source: `${passage.file_name}, p. ${passage.page_number}` }))
  );
}

function extractDefinitions(passages: StudyPassage[]): Array<{ term: string; definition: string; source: string }> {
  const definitions = sentencesFrom(passages).flatMap(({ text, source }) => {
    const match = text.match(/^(.{2,70}?)\s+(?:is|are|means|refers to|is defined as)\s+(.{20,})$/i);
    if (!match) return [];
    const term = match[1].replace(/^(?:the|a|an)\s+/i, "").trim();
    if (term.split(/\s+/).length > 8) return [];
    return [{ term, definition: match[2].replace(/[.!?]+$/, ""), source }];
  });
  return Array.from(new Map(definitions.map(item => [item.term.toLowerCase(), item])).values());
}

export function buildExtractiveMCQs(topic: string, passages: StudyPassage[], count: number) {
  const definitions = extractDefinitions(passages);
  const distractors = definitions.map(item => item.term);
  return definitions.slice(0, count).map((definition, index) => {
    const options = [definition.term];
    for (const candidate of distractors) {
      if (options.length === 4) break;
      if (!options.some(option => option.toLowerCase() === candidate.toLowerCase())) options.push(candidate);
    }
    while (options.length < 4) options.push(`Not stated in ${definition.source}`);
    return {
      id: `extractive-mcq-${index + 1}`,
      question: `Which concept is described as: "${definition.definition}"?`,
      options,
      correctIndex: 0,
      explanation: `${definition.term} ${definition.definition}. Source: ${definition.source}.`,
      sourceDocument: definition.source
    };
  });
}

export function buildExtractiveFlashcards(topic: string, passages: StudyPassage[]) {
  return extractDefinitions(passages).slice(0, 12).map((item, index) => ({
    id: `extractive-flashcard-${index + 1}`,
    front: `What is ${item.term}?`,
    back: `${item.term} ${item.definition}. Source: ${item.source}.`,
    topic: topic.trim() || item.term
  }));
}

export function buildExtractiveStudyPlan(topic: string, days: number, passages: StudyPassage[]) {
  const selected = sentencesFrom(passages).slice(0, 21);
  const definitions = extractDefinitions(passages);
  const concepts = definitions.length > 0
    ? definitions.map(item => `${item.term} (${item.source})`)
    : selected.map(item => `${item.text.slice(0, 110)} (${item.source})`);
  const subjects = concepts.length > 0 ? concepts : [topic.trim() || "Review your syllabus"];

  return Array.from({ length: days }, (_, index) => {
    const focus = subjects.filter((_subject, subjectIndex) => subjectIndex % days === index);
    return {
      day: index + 1,
      title: `${topic.trim() || "Study"}: ${focus[0] || "Review and recall"}`,
      topics: focus.length > 0 ? focus : [topic.trim() || "Review your syllabus"],
      estimatedHours: 2,
      activities: [
        "Review the cited indexed passages.",
        "Practise active recall, then check answers against the cited source."
      ],
      sourceGrounded: passages.length > 0
    };
  });
}
