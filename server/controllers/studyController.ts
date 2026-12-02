import { Request, Response } from "express";
import { GeminiServiceError, generateText, resolveTextModel } from "../services/geminiService.ts";
import { dbQuery, dbQueryOne, dbExecute } from "../config/db.ts";
import { makeId } from "../utils/id.ts";
import { buildExtractiveChapterSummary } from "../services/extractiveSummary.ts";
import { publicErrorMessage } from "../utils/errors.ts";
import {
  buildExtractiveFlashcards,
  buildExtractiveMCQs,
  buildExtractiveStudyPlan,
  selectStudyPassages,
  type StudyPassage
} from "../services/studyFallback.ts";

function stripTopic(topic: string): string {
  return topic.trim() || "the selected topic";
}

function fallbackMcqs(topic: string, count: number, sourceDocument = "your indexed study material") {
  const subject = stripTopic(topic);
  const templates = [
    {
      question: `What is the best first step when revising ${subject}?`,
      options: ["Identify the core concepts and their definitions", "Memorize only headings", "Skip the source material", "Study unrelated topics first"],
      correctIndex: 0,
      explanation: `Start by identifying the key concepts in ${subject}; this creates a base for examples, applications, and exam answers.`
    },
    {
      question: `Which study method gives the strongest understanding of ${subject}?`,
      options: ["Connecting concepts with examples from the notes", "Reading a single line repeatedly", "Ignoring definitions", "Learning without checking the material"],
      correctIndex: 0,
      explanation: `Linking concepts to examples from ${sourceDocument} helps you explain them accurately in exams.`
    },
    {
      question: `When preparing an answer about ${subject}, what should you include?`,
      options: ["Definition, working, and a relevant example", "Only a title", "Only an unrelated diagram", "No supporting details"],
      correctIndex: 0,
      explanation: "A complete academic answer explains the idea, how it works, and where it is applied."
    },
    {
      question: `What is a useful final check after studying ${subject}?`,
      options: ["Test yourself with short questions and recall key terms", "Close the notes without review", "Remove all examples", "Start a different subject immediately"],
      correctIndex: 0,
      explanation: "Active recall shows which concepts need another revision."
    }
  ];
  return Array.from({ length: count }, (_, index) => ({ id: `fallback-mcq-${index + 1}`, ...templates[index % templates.length], sourceDocument }));
}

function fallbackFlashcards(topic: string) {
  const subject = stripTopic(topic);
  return [
    { id: "fallback-fc-1", front: `What is the central idea of ${subject}?`, back: `State the main definition first, then explain its role and one example from your notes.`, topic: subject },
    { id: "fallback-fc-2", front: `How should you revise ${subject} for an exam?`, back: "Review key terms, explain each concept in your own words, and practise a short answer.", topic: subject },
    { id: "fallback-fc-3", front: `What makes a strong answer for ${subject}?`, back: "A clear definition, the working or steps, and a relevant example or application.", topic: subject },
    { id: "fallback-fc-4", front: `How can you find weak areas in ${subject}?`, back: "Use active recall: hide the notes, answer a question, then compare your answer with the source material.", topic: subject }
  ];
}

function fallbackStudyPlan(topic: string, days: number) {
  const subject = stripTopic(topic);
  const focus = ["Core definitions and overview", "Key concepts and terminology", "Working, process, or architecture", "Examples and applications", "Important comparisons", "Practice questions and weak areas", "Final revision and mock test"];
  return Array.from({ length: days }, (_, index) => ({
    day: index + 1,
    title: `${subject}: ${focus[index % focus.length]}`,
    topics: ["Read and highlight the relevant notes", "Write a concise explanation in your own words", "Practise two recall questions"],
    estimatedHours: 2
  }));
}

export async function generateMCQs(req: Request, res: Response) {
  try {
    const { topic = "Database Management Systems", count = 3, documentId, difficulty = "medium" } = req.body;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const safeCount = Math.min(20, Math.max(1, Number(count) || 3));

    let studyPassages: StudyPassage[] = [];
    if (documentId) {
      studyPassages = await dbQuery<StudyPassage>(
        `SELECT d.title, d.file_name, c.content, c.page_number
         FROM document_chunks c JOIN documents d ON d.id = c.document_id
         WHERE d.id = ? AND d.user_id = ? AND d.status = 'Ready' ORDER BY c.chunk_index ASC LIMIT 30`,
        [documentId, userId]
      );
      if (studyPassages.length === 0) {
        const document = await dbQueryOne<{ id: string }>(
          "SELECT id FROM documents WHERE id = ? AND user_id = ? AND status = 'Ready'",
          [documentId, userId]
        );
        if (!document) return res.status(404).json({ error: "Document not found or not ready for study." });
        return res.status(422).json({ error: "No indexed passages are available for this document." });
      }
    } else {
      const rows = await dbQuery<StudyPassage>(
        `SELECT d.title, d.file_name, c.content, c.page_number
         FROM document_chunks c JOIN documents d ON d.id = c.document_id
         WHERE d.user_id = ? AND d.status = 'Ready'
         ORDER BY d.created_at DESC, c.chunk_index ASC LIMIT 300`,
        [userId]
      );
      studyPassages = selectStudyPassages(topic, rows, 30);
    }
    let contextSample = studyPassages.map(row =>
      `[${row.file_name}, page ${row.page_number}] ${row.content}`
    ).join("\n\n");
    if (!contextSample.trim()) {
      contextSample = "No indexed document summaries are available. Use standard academic knowledge for the requested topic.";
    }

    const prompt = `You are an expert university professor.
Based on the following selected-document passages, create ${safeCount} ${difficulty} multiple-choice exam questions (MCQs) for the topic: "${topic}".

Curriculum Context:
${contextSample || "Standard Computer Science & Engineering syllabus"}

Respond ONLY with a JSON array in the following format:
[
  {
    "id": "mcq-1",
    "question": "Question text here?",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctIndex": 0,
    "explanation": "Why this option is correct based on concepts.",
    "sourceDocument": "DBMS_Notes.pdf"
  }
]`;

    let mcqs: any[];
    try {
      const raw = await generateText(prompt, "You output pure valid JSON only.", resolveTextModel());
      const cleaned = raw.replace(/```json/g, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleaned);
      mcqs = Array.isArray(parsed) && parsed.length > 0
        ? parsed
        : buildExtractiveMCQs(topic, studyPassages, safeCount);
      if (mcqs.length === 0) {
        mcqs = fallbackMcqs(topic, safeCount, "General topic (no matching indexed passage)");
      }
    } catch {
      const extractive = buildExtractiveMCQs(topic, studyPassages, safeCount);
      mcqs = extractive.length > 0
        ? extractive
        : fallbackMcqs(topic, safeCount, "General topic (no matching indexed passage)");
    }

    // Save the generated study module in Supabase Postgres.
    const moduleId = makeId("mod");
    await dbExecute(
      `INSERT INTO study_modules (id, user_id, title, topic, module_type, content_json)
       VALUES (?, ?, ?, ?, 'mcq', ?)`,
      [moduleId, userId, `${topic} MCQs`, topic, JSON.stringify(mcqs)]
    );

    res.json(mcqs);
  } catch (err: any) {
    console.error("[Study] MCQ generation error:", err);
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, "Failed to generate MCQs.") });
  }
}

export async function generateFlashcards(req: Request, res: Response) {
  try {
    const { topic = "Computer Science Core" } = req.body;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });

    const rows = await dbQuery<StudyPassage>(
      `SELECT d.title, d.file_name, c.content, c.page_number
       FROM document_chunks c JOIN documents d ON d.id = c.document_id
       WHERE d.user_id = ? AND d.status = 'Ready'
       ORDER BY d.created_at DESC, c.chunk_index ASC LIMIT 300`,
      [userId]
    );
    const studyPassages = selectStudyPassages(topic, rows, 30);
    const contextSample = studyPassages.map(row =>
      `[${row.file_name}, page ${row.page_number}] ${row.content}`
    ).join("\n\n");
    const prompt = `Generate 4 high-yield study flashcards for exam review on topic: "${topic}".
Use only the indexed passages below when available; do not invent facts about source documents.

Indexed passages:
${contextSample || "No matching indexed passages; use standard academic knowledge."}

Output ONLY a JSON array in this format:
[
  {
    "id": "fc-1",
    "front": "Concept / Question",
    "back": "Detailed concise explanation / formula",
    "tag": "Subject tag"
  }
]`;
    let flashcards: any[];
    try {
      const raw = await generateText(prompt, "You output pure valid JSON only.", resolveTextModel());
      const cleaned = raw.replace(/```json/g, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleaned);
      flashcards = Array.isArray(parsed) && parsed.length > 0
        ? parsed
        : buildExtractiveFlashcards(topic, studyPassages);
      if (flashcards.length === 0) flashcards = fallbackFlashcards(topic);
    } catch {
      flashcards = buildExtractiveFlashcards(topic, studyPassages);
      if (flashcards.length === 0) flashcards = fallbackFlashcards(topic);
    }

    const moduleId = makeId("mod");
    await dbExecute(
      `INSERT INTO study_modules (id, user_id, title, topic, module_type, content_json)
       VALUES (?, ?, ?, ?, 'flashcards', ?)`,
      [moduleId, userId, `${topic} Flashcards`, topic, JSON.stringify(flashcards)]
    );

    res.json(flashcards);
  } catch (err: any) {
    console.error("[Study] Flashcard generation error:", err);
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, "Failed to generate flashcards.") });
  }
}

export async function generateStudyPlan(req: Request, res: Response) {
  try {
    const { examName = "Semester Exam", days = 7 } = req.body;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const safeDays = Math.min(21, Math.max(1, Number(days) || 7));
    const rows = await dbQuery<StudyPassage>(
      `SELECT d.title, d.file_name, c.content, c.page_number
       FROM document_chunks c JOIN documents d ON d.id = c.document_id
       WHERE d.user_id = ? AND d.status = 'Ready'
       ORDER BY d.created_at DESC, c.chunk_index ASC LIMIT 300`,
      [userId]
    );
    const studyPassages = selectStudyPassages(examName, rows, 30);
    const contextSample = studyPassages.map(row =>
      `[${row.file_name}, page ${row.page_number}] ${row.content}`
    ).join("\n\n");
    const prompt = `Generate a ${safeDays}-day structured study plan for "${examName}".
Prioritize the indexed passages below. Do not invent facts about source documents:

${contextSample || "No matching indexed passages are available."}

Output ONLY a JSON array in this format:
[
  {
    "day": 1,
    "title": "Day Theme Title",
    "topics": ["Subtopic 1", "Subtopic 2", "Subtopic 3"],
    "durationHours": 3
  }
]`;
    let plan: any[];
    try {
      const raw = await generateText(prompt, "You output pure valid JSON only.", resolveTextModel());
      const cleaned = raw.replace(/```json/g, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleaned);
      plan = Array.isArray(parsed) && parsed.length > 0
        ? parsed
        : buildExtractiveStudyPlan(examName, safeDays, studyPassages);
      if (plan.length === 0) plan = fallbackStudyPlan(examName, safeDays);
    } catch {
      plan = buildExtractiveStudyPlan(examName, safeDays, studyPassages);
    }

    const moduleId = makeId("mod");
    await dbExecute(
      `INSERT INTO study_modules (id, user_id, title, topic, module_type, content_json)
       VALUES (?, ?, ?, ?, 'study_plan', ?)`,
      [moduleId, userId, `${examName} Revision Plan`, examName, JSON.stringify(plan)]
    );

    res.json(plan);
  } catch (err: any) {
    console.error("[Study] Study plan generation error:", err);
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, "Failed to generate study plan.") });
  }
}

export async function saveStudyAttempt(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const { attemptType = "mcq", score = null, totalItems = 0, correctItems = 0, content = null } = req.body;
    if (!["mcq","flashcard","plan"].includes(attemptType)) {
      return res.status(400).json({ error: "Invalid study attempt type." });
    }
    await dbExecute(
      `INSERT INTO study_attempts (id, user_id, attempt_type, score, total_items, correct_items, content_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        makeId("sat"),
        userId,
        attemptType,
        score === null ? null : Math.min(100, Math.max(0, Number(score))),
        Math.max(0, Number(totalItems) || 0),
        Math.max(0, Number(correctItems) || 0),
        content ? JSON.stringify(content) : null
      ]
    );
    res.status(201).json({ message: "Study attempt saved." });
  } catch (err: any) {
    res.status(500).json({ error: "Failed to save study attempt." });
  }
}

export async function getStudyHistory(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const rows = await dbQuery(
      `SELECT id, attempt_type as attemptType, score, total_items as totalItems, correct_items as correctItems, content_json as content, created_at as createdAt
       FROM study_attempts
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 100`,
      [userId]
    );
    res.json(rows);
  } catch (err: any) {
    res.status(500).json({ error: "Failed to load study history." });
  }
}

export async function generateChapterSummary(req: Request, res: Response) {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: "Authentication required." });
    const { chapter = "", documentId } = req.body;
    const params: any[] = [userId];
    let documentCondition = "";
    if (documentId) {
      documentCondition = " AND d.id = ?";
      params.push(documentId);
    }
    const rows = await dbQuery<{ title: string; file_name: string; content: string; page_number: number }>(
      `SELECT d.title, d.file_name, c.content, c.page_number
       FROM document_chunks c JOIN documents d ON d.id = c.document_id
       WHERE d.user_id = ? AND d.status = 'Ready'${documentCondition}
       ORDER BY d.created_at DESC, c.chunk_index ASC LIMIT 300`,
      params
    );
    if (rows.length === 0) return res.status(422).json({ error: "No indexed passages are available for a chapter summary." });
    const matches = selectStudyPassages(chapter, rows, 60);
    const relevantRows = matches.length > 0 ? matches : rows.slice(0, 60);
    const evidence = relevantRows.map(row => `[${row.file_name}, page ${row.page_number}] ${row.content}`).join("\n\n");
    let raw: string;
    try {
      raw = await generateText(
        `Create a structured chapter summary for "${chapter || "the selected document"}".
Use only the supplied passages. Include key concepts, important terms, a concise explanation, and 3 exam takeaways.

${evidence}`,
        "Return clear Markdown with headings and bullet points. Do not invent facts.",
        resolveTextModel()
      );
    } catch (error) {
      if (!(error instanceof GeminiServiceError)) throw error;
      raw = buildExtractiveChapterSummary(chapter, relevantRows);
    }
    await dbExecute(
      `INSERT INTO study_modules (id, user_id, title, topic, module_type, content_json)
       VALUES (?, ?, ?, ?, 'notes', ?)`,
      [makeId("mod"), userId, `${chapter || "Document"} Chapter Summary`, chapter || "Document", JSON.stringify({ summary: raw })]
    );
    res.json({ summary: raw });
  } catch (err: any) {
    res.status(err?.status || 500).json({ error: publicErrorMessage(err, "Failed to generate chapter summary.") });
  }
}
