import React, { useState } from "react";
import {
  GraduationCap,
  Sparkles,
  CheckCircle2,
  XCircle,
  RotateCw,
  Calendar,
  Layers,
  ChevronLeft,
  ChevronRight,
  BookOpen
} from "lucide-react";
import { generateChapterSummary, generateStudyContent, saveStudyAttempt } from "../../services/api.ts";
import { MCQQuestion, Flashcard, StudyPlanDay } from "../../types.ts";

export const StudyAssistantView: React.FC = () => {
  const [topic, setTopic] = useState("Database Management Systems - Normalization & Transactions");
  const [activeTab, setActiveTab] = useState<"mcq" | "flashcards" | "plan" | "summary">("mcq");
  const [isLoading, setIsLoading] = useState(false);
  const [chapterSummary, setChapterSummary] = useState("");
  const [generationError, setGenerationError] = useState("");

  // MCQs state
  const [mcqs, setMcqs] = useState<MCQQuestion[]>([
    {
      id: "q1",
      question: "Which normal form guarantees the elimination of all transitive dependencies for non-prime attributes?",
      options: ["1NF", "2NF", "3NF", "BCNF"],
      correctIndex: 2,
      explanation: "3NF requires the relation to be in 2NF and no non-prime attribute should be transitively dependent on the primary key.",
      userSelectedIndex: undefined
    },
    {
      id: "q2",
      question: "In ACID transaction properties, which component ensures durability against sudden power failure?",
      options: ["Two-phase locking", "Write-Ahead Logging (WAL)", "Deadlock graph cycles", "Timestamp ordering"],
      correctIndex: 1,
      explanation: "Write-Ahead Logging (WAL) ensures all transactional mutations are recorded on durable storage before being applied to disk blocks.",
      userSelectedIndex: undefined
    }
  ]);
  const [mcqAnswers, setMcqAnswers] = useState<Record<string, number>>({});

  // Flashcards state
  const [flashcards, setFlashcards] = useState<Flashcard[]>([
    {
      id: "fc-1",
      front: "What is BCNF (Boyce-Codd Normal Form)?",
      back: "A stricter version of 3NF where for every non-trivial functional dependency X -> Y, X must be a superkey of the table.",
      topic: "DBMS"
    },
    {
      id: "fc-2",
      front: "Explain the ACID 'I' (Isolation) property.",
      back: "Isolation guarantees that concurrently executing transactions do not interfere with each other, producing results equivalent to sequential execution.",
      topic: "DBMS"
    },
    {
      id: "fc-3",
      front: "What is the difference between Clustered and Non-Clustered index?",
      back: "A clustered index defines the physical order of data on disk (only 1 per table). A non-clustered index stores key values with pointers to disk locations.",
      topic: "DBMS"
    }
  ]);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);

  // Study Plan state
  const [studyPlan, setStudyPlan] = useState<StudyPlanDay[]>([
    {
      day: 1,
      title: "ER Diagrams & Relational Model",
      topics: ["Entities and Relationships", "Relational Algebra", "Primary and Foreign Keys"],
      estimatedHours: 2.5
    },
    {
      day: 2,
      title: "Functional Dependencies & Normalization",
      topics: ["Closure of Attribute Sets", "1NF, 2NF, 3NF", "BCNF Decomposition"],
      estimatedHours: 3.0
    },
    {
      day: 3,
      title: "Transaction Processing & ACID",
      topics: ["Atomicity & Consistency", "WAL Protocol", "Serializability Checks"],
      estimatedHours: 2.5
    },
    {
      day: 4,
      title: "Concurrency Control & Deadlocks",
      topics: ["Two-Phase Locking (2PL)", "Deadlock Detection", "Timestamp Ordering"],
      estimatedHours: 3.0
    },
    {
      day: 5,
      title: "Indexing & Query Optimization",
      topics: ["B-Trees & B+ Trees", "Hash Indexes", "Cost-based Query Plans"],
      estimatedHours: 2.5
    },
    {
      day: 6,
      title: "NoSQL & Distributed DBMS",
      topics: ["CAP Theorem", "Consistent Hashing", "Replication & Sharding"],
      estimatedHours: 2.0
    },
    {
      day: 7,
      title: "Full Mock Exam & Synthesis",
      topics: ["50 Practice Questions", "Weak Area Flashcard Drill", "Summary Review"],
      estimatedHours: 3.5
    }
  ]);
  const [planProgress, setPlanProgress] = useState<Record<number, boolean>>({});
  const [editingPlan, setEditingPlan] = useState(false);

  const handleGenerate = async () => {
    setIsLoading(true);
    setGenerationError("");
    try {
      if (activeTab === "summary") {
        setChapterSummary(await generateChapterSummary(topic));
        setIsLoading(false);
        return;
      }
      const res = await generateStudyContent(topic, activeTab);
      if (res.mcqs) {
        setMcqs(res.mcqs);
        setMcqAnswers({});
      }
      if (res.flashcards) {
        setFlashcards(res.flashcards);
        setCurrentCardIndex(0);
        setIsFlipped(false);
      }
      if (res.plan) {
        setStudyPlan(res.plan);
        void saveStudyAttempt({ attemptType: "plan", totalItems: res.plan.length, content: res.plan });
      }
    } catch (err) {
      console.error(err);
      setGenerationError(err instanceof Error ? err.message : "Study content could not be generated.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleSelectOption = (qId: string, optIdx: number) => {
    setMcqAnswers(prev => {
      const next = { ...prev, [qId]: optIdx };
      if (Object.keys(next).length === mcqs.length) {
        const correct = mcqs.reduce((sum, q) => sum + (next[q.id] === q.correctIndex ? 1 : 0), 0);
        void saveStudyAttempt({
          attemptType: "mcq",
          totalItems: mcqs.length,
          correctItems: correct,
          score: mcqs.length ? (correct / mcqs.length) * 100 : 0,
          content: next
        });
      }
      return next;
    });
  };

  return (
    <div id="study-assistant-view" className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-white tracking-wide flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-pink-400" />
            <span>AI Study Assistant & Exam Preparation</span>
          </h2>
          <p className="text-xs text-slate-400">
            Generate customized MCQs, flashcards, and revision schedules tailored to your indexed documents.
          </p>
        </div>

        {/* Tab Selectors */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
          {[
            { id: "mcq" as const, label: "MCQ Test" },
            { id: "flashcards" as const, label: "Flashcards" },
            { id: "plan" as const, label: "Study Plan" },
            { id: "summary" as const, label: "Chapter Summary" }
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setActiveTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeTab === t.id
                  ? "bg-purple-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Input Generator */}
      <div className="p-4 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-3">
        <label className="text-xs font-semibold text-slate-300">
          Study Topic or Syllabus Module
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="e.g. Operating Systems - Process Synchronization & Semaphores"
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-900 border border-indigo-900/50 text-white text-xs placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
          />
          <button
            onClick={handleGenerate}
            disabled={isLoading || !topic.trim()}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-semibold shadow-md active:scale-95 disabled:opacity-40 transition-all"
          >
            <Sparkles className="w-4 h-4" />
            <span>Generate {(activeTab || "").toUpperCase()}</span>
          </button>
        </div>
        {generationError && (
          <p role="alert" className="rounded-lg border border-red-500/30 bg-red-950/30 px-3 py-2 text-xs text-red-200">
            {generationError}
          </p>
        )}
      </div>

      {/* Tab 1: Interactive MCQs */}
      {activeTab === "mcq" && (
        <div className="space-y-4">
          {mcqs.map((q, qIndex) => {
            const selected = mcqAnswers[q.id];
            const isAnswered = selected !== undefined;
            const isCorrect = selected === q.correctIndex;

            return (
              <div
                key={q.id}
                className="p-5 rounded-2xl bg-[#060a1c] border border-indigo-950/80 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <h4 className="text-xs font-bold text-white leading-relaxed">
                    <span className="text-purple-400 mr-1.5">Q{qIndex + 1}.</span>
                    {q.question}
                  </h4>
                  {isAnswered && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 ${
                        isCorrect
                          ? "bg-emerald-950/60 text-emerald-300 border border-emerald-500/30"
                          : "bg-red-950/60 text-red-300 border border-red-500/30"
                      }`}
                    >
                      {isCorrect ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                      {isCorrect ? "Correct" : "Incorrect"}
                    </span>
                  )}
                </div>

                {/* Options */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {q.options.map((opt, optIdx) => {
                    let optStyle = "bg-slate-900/60 border-slate-800 text-slate-300 hover:border-purple-500/50";
                    if (isAnswered) {
                      if (optIdx === q.correctIndex) {
                        optStyle = "bg-emerald-950/40 border-emerald-500/50 text-emerald-200 font-semibold";
                      } else if (optIdx === selected) {
                        optStyle = "bg-red-950/40 border-red-500/50 text-red-200";
                      }
                    }

                    return (
                      <button
                        key={optIdx}
                        disabled={isAnswered}
                        onClick={() => handleSelectOption(q.id, optIdx)}
                        className={`p-3 rounded-xl border text-xs text-left transition-all ${optStyle}`}
                      >
                        <span className="font-mono text-purple-400 mr-2 font-bold">
                          {String.fromCharCode(65 + optIdx)}.
                        </span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Explanation */}
                {isAnswered && (
                  <div className="p-3 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-300 leading-relaxed animate-in fade-in">
                    <span className="font-bold text-purple-400">Explanation: </span>
                    {q.explanation}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Tab 2: Flashcards */}
      {activeTab === "flashcards" && flashcards.length > 0 && (
        <div className="max-w-xl mx-auto space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>
              Card {currentCardIndex + 1} of {flashcards.length}
            </span>
            <span className="text-purple-400 font-medium">Click card to flip</span>
          </div>

          {/* Flashcard Flip Surface */}
          <div
            onClick={() => setIsFlipped(!isFlipped)}
            className="min-h-[220px] p-8 rounded-2xl bg-gradient-to-br from-[#090e24] via-[#060b1c] to-[#040715] border border-purple-500/30 shadow-2xl flex flex-col items-center justify-center text-center cursor-pointer select-none transition-all hover:border-purple-500/60"
          >
            <span className="text-[10px] font-bold text-purple-400 uppercase tracking-widest mb-3">
              {isFlipped ? "Answer" : "Question"}
            </span>
            <p className="text-sm font-semibold text-white leading-relaxed">
              {isFlipped
                ? flashcards[currentCardIndex].back
                : flashcards[currentCardIndex].front}
            </p>
          </div>

          {/* Flashcard Navigation */}
          <div className="flex items-center justify-between">
            <button
              onClick={() => {
                setIsFlipped(false);
                setCurrentCardIndex(prev => Math.max(0, prev - 1));
              }}
              disabled={currentCardIndex === 0}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 disabled:opacity-40 hover:text-white"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Previous</span>
            </button>
            <button
              onClick={() => setIsFlipped(!isFlipped)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs text-purple-400 hover:bg-purple-950/40"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Flip</span>
            </button>
            <button
              onClick={() => {
                void saveStudyAttempt({
                  attemptType: "flashcard",
                  totalItems: flashcards.length,
                  correctItems: currentCardIndex + 1,
                  content: { cardIndex: currentCardIndex, status: "revision" }
                });
              }}
              className="rounded-xl border border-amber-500/30 px-3 py-2 text-xs text-amber-300"
            >
              Mark Revision
            </button>
            <button
              onClick={() => {
                void saveStudyAttempt({
                  attemptType: "flashcard",
                  totalItems: flashcards.length,
                  correctItems: currentCardIndex + 1,
                  score: ((currentCardIndex + 1) / flashcards.length) * 100,
                  content: { cardIndex: currentCardIndex, status: "learned" }
                });
              }}
              className="rounded-xl border border-emerald-500/30 px-3 py-2 text-xs text-emerald-300"
            >
              Mark Learned
            </button>
            <button
              onClick={() => {
                setIsFlipped(false);
                setCurrentCardIndex(prev => Math.min(flashcards.length - 1, prev + 1));
              }}
              disabled={currentCardIndex === flashcards.length - 1}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 border border-slate-800 text-xs text-slate-300 disabled:opacity-40 hover:text-white"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Tab 3: Study Plan */}
      {activeTab === "plan" && (
        <div className="space-y-3">
          <div className="flex justify-end gap-2">
            <button
              onClick={() => setEditingPlan(value => !value)}
              className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs text-slate-300"
            >
              {editingPlan ? "Done Editing" : "Edit Plan"}
            </button>
            <button
              onClick={() => void saveStudyAttempt({
                attemptType: "plan",
                totalItems: studyPlan.length,
                correctItems: Object.values(planProgress).filter(Boolean).length,
                score: studyPlan.length ? (Object.values(planProgress).filter(Boolean).length / studyPlan.length) * 100 : 0,
                content: { plan: studyPlan, progress: planProgress }
              })}
              className="rounded-xl border border-emerald-500/30 px-3 py-1.5 text-xs text-emerald-300"
            >
              Save Progress
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {studyPlan.map(day => (
              <div
                key={day.day}
                className="p-4 rounded-xl bg-[#060a1c] border border-indigo-950/80 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-md bg-purple-950/60 text-purple-300 text-[10px] font-bold border border-purple-500/30">Day {day.day}</span>
                  {editingPlan ? (
                    <input
                      type="number"
                      min="0.5"
                      step="0.5"
                      value={day.estimatedHours || 0}
                      onChange={event => setStudyPlan(prev => prev.map(item =>
                        item.day === day.day ? { ...item, estimatedHours: Number(event.target.value) } : item
                      ))}
                      className="w-16 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-right text-[11px] text-white"
                    />
                  ) : (
                    <span className="text-[11px] text-slate-400 font-mono">{day.estimatedHours} hrs</span>
                  )}

                </div>
                {editingPlan ? (
                  <input
                    value={day.title}
                    onChange={event => setStudyPlan(prev => prev.map(item =>
                      item.day === day.day ? { ...item, title: event.target.value } : item
                    ))}
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs text-white"
                  />
                ) : (
                  <h4 className="text-xs font-bold text-white">{day.title}</h4>
                )}
                <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                  {day.topics.map((top, idx) => (
                    <li key={idx} className="truncate">
                      {editingPlan ? (
                        <input
                          value={top}
                          onChange={event => setStudyPlan(prev => prev.map(item =>
                            item.day === day.day
                              ? { ...item, topics: item.topics.map((topic, topicIndex) => topicIndex === idx ? event.target.value : topic) }
                              : item
                          ))}
                          className="w-[calc(100%-1.5rem)] rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
                        />
                      ) : top}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => setPlanProgress(prev => ({ ...prev, [Number(day.day)]: !prev[Number(day.day)] }))}
                  className={`w-full rounded-lg border px-3 py-1.5 text-[11px] ${planProgress[Number(day.day)] ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-300" : "border-slate-700 text-slate-400"}`}
                >
                  {planProgress[Number(day.day)] ? "Completed" : "Mark Complete"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      {activeTab === "summary" && (
        <div className="rounded-2xl border border-indigo-950/80 bg-[#060a1c] p-5">
          {chapterSummary ? (
            <article className="whitespace-pre-wrap text-xs leading-relaxed text-slate-300">{chapterSummary}</article>
          ) : (
            <p className="text-xs text-slate-500">Generate a document-grounded chapter summary from the indexed passages.</p>
          )}
        </div>
      )}
    </div>
  );
};
