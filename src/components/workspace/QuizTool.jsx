import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bookmark, Check, ChevronLeft, ChevronRight, Flame, Shuffle, X } from "lucide-react";
import ProgressRing from "../ProgressRing.jsx";
import { saveQuizAttempt } from "../../lib/dashboardStore.js";
import { useAuth } from "../../auth/AuthContext.jsx";
import { apiConfigured, apiRequest } from "../../lib/api.js";
import { useDocument } from "../../lib/DocumentContext.jsx";

/* Quiz Generator: flashcards and a short quiz built from the current document's concepts. */
export default function QuizTool({ analysis }) {
  const { user } = useAuth();
  const { reportSyncWarning } = useDocument();
  const cards = analysis.flashcards; const questions = analysis.questions;
  const [flip, setFlip] = useState(false); const [cardIndex, setCardIndex] = useState(0);
  const [qi, setQi] = useState(0); const [choice, setChoice] = useState(""); const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(false); const [complete, setComplete] = useState(false); const [streak, setStreak] = useState(0);
  const [cardOrder, setCardOrder] = useState(() => cards.map((_, i) => i)); const [marked, setMarked] = useState(() => new Set()); const [wrong, setWrong] = useState([]);
  const [responses, setResponses] = useState([]); const quizRun = useRef(0); const recordedRun = useRef("");
  const card = cards[cardOrder[cardIndex]];
  const timer = useRef(0); useEffect(() => () => clearTimeout(timer.current), []);
  const q = questions[qi]; const total = questions.length;
  const progress = complete ? 100 : total ? ((qi + (answered ? 1 : 0)) / total) * 100 : 0;
  const submit = () => { if (!choice || answered) return; const correct = choice === q.answer; const concept = analysis.concepts.find((item) => item.name === q.answer); setResponses((items) => [...items, { topicId: concept?.id || "", topicName: q.answer, correct, question: q.prompt }]); if (correct) { setScore((v) => v + 1); setStreak((v) => v + 1); } else { setStreak(0); setWrong((items) => [...items, qi]); } setAnswered(true); };
  const next = () => { if (qi === total - 1) setComplete(true); else { setQi((v) => v + 1); setChoice(""); setAnswered(false); } };
  const restart = () => { quizRun.current += 1; setStreak(0); setQi(0); setChoice(""); setScore(0); setResponses([]); setWrong([]); setAnswered(false); setComplete(false); };
  const move = (d) => { const change = () => setCardIndex((v) => (v + d + cards.length) % cards.length); clearTimeout(timer.current); if (flip) { setFlip(false); timer.current = setTimeout(change, 320); } else change(); };
  const shuffle = () => { setFlip(false); setCardIndex(0); setCardOrder((current) => { const next = [...current]; for (let i = next.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [next[i], next[j]] = [next[j], next[i]]; } return next; }); };

  useEffect(() => {
    const runKey = `${analysis.documentId || analysis.id}:${quizRun.current}`;
    if (!complete || analysis.source !== "document" || !analysis.documentId || !total || recordedRun.current === runKey) return;
    recordedRun.current = runKey;
    const percentage = Math.round((score / total) * 100);
    const localSaved = saveQuizAttempt({ documentId: analysis.documentId, documentTitle: analysis.title, score, total, percentage, responses, incorrectTopics: responses.filter((item) => !item.correct).map(({ topicId, topicName }) => ({ topicId, topicName })) });
    if (!localSaved) reportSyncWarning("This quiz result could not be saved in browser storage.", user?.uid || null);
    if (user && apiConfigured) apiRequest("/api/quizzes/attempts", { method: "POST", body: JSON.stringify({ document_id: analysis.documentId, total_questions: total, correct_answers: score, answers_data: responses.map((item) => ({ topic_id: item.topicId, topic_name: item.topicName, correct: item.correct, question: item.question })) }) }).catch((error) => reportSyncWarning(`Quiz account sync failed${localSaved ? "; the result remains in this browser" : " and browser storage also failed"}: ${error.message}`, user.uid));
  }, [analysis, complete, responses, score, total, user, reportSyncWarning]);

  return (
    <div className="practice ws-practice">
      <div className="panel">
        <div className="practicehead"><div><label>FLASHCARDS</label><h3>Test your memory</h3></div><small>{cardIndex + 1} / {cards.length}</small></div>
        {cards.length > 0 ? <button type="button" className={`flash${flip ? " flipped" : ""}`} aria-pressed={flip} aria-label={`${flip ? "Answer" : "Question"}: ${flip ? card[1] : card[0]}. Activate to flip.`} onClick={() => setFlip((v) => !v)}>
          <span className="flash-inner">
            <span className="flash-face front"><small>QUESTION</small><b>{card[0]}</b><span>Activate to flip card</span></span>
            <span className="flash-face back" aria-hidden="true"><small>ANSWER</small><b>{card[1]}</b><span>Activate to flip back</span></span>
          </span>
        </button> : <div className="empty-state" role="status">No flashcards are available for this document.</div>}
        {cards.length > 0 && <div className="flashnav"><button type="button" aria-label="Previous flashcard" onClick={() => move(-1)}><ChevronLeft /></button><button type="button" className="btn small" onClick={() => setFlip((v) => !v)}>Flip card</button><button type="button" aria-label="Next flashcard" onClick={() => move(1)}><ChevronRight /></button><button type="button" className={`flash-tool${marked.has(cardOrder[cardIndex]) ? " on" : ""}`} aria-pressed={marked.has(cardOrder[cardIndex])} aria-label={marked.has(cardOrder[cardIndex]) ? "Remove card from review" : "Mark card for review"} onClick={() => setMarked((old) => { const next = new Set(old); const id = cardOrder[cardIndex]; if (next.has(id)) next.delete(id); else next.add(id); return next; })}><Bookmark size={15}/></button><button type="button" className="flash-tool" onClick={shuffle} aria-label="Shuffle flashcards"><Shuffle size={15}/></button></div>}
        {marked.size > 0 && <small className="review-count">{marked.size} marked for review</small>}
      </div>
      <div className="panel">
        <div className="practicehead"><div><label>QUICK QUIZ</label><h3>Check your understanding</h3></div>
          {total > 0 && <div className="practice-meta"><AnimatePresence>{!complete && streak >= 2 && <motion.span key="streak" className="streak" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 18 }}><Flame size={13} aria-hidden="true" /><b>{streak}</b> in a row</motion.span>}</AnimatePresence><small>{complete ? `${score} / ${total} correct` : `${qi + 1} / ${total}`}</small></div>}
        </div>
        {total === 0 ? <div className="empty-state" role="status"><b>No quiz questions for this document</b><p>Questions are built from sentences that define a concept, and this document had too few of them. Flashcards are still available.</p></div> : <>
          <div className="qprogress" role="progressbar" aria-label="Quiz progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={complete ? total : qi + (answered ? 1 : 0)} style={{ "--quiz-progress": `${progress}%` }} />
          {complete ? <div className="quiz-result" aria-live="polite"><ProgressRing value={Math.round((score / total) * 100)} size={104} stroke={8} label={`Score ${score} of ${total}`}><b className="ring-score">{score}/{total}</b></ProgressRing><h4>Quiz complete</h4><p>You got <b>{score} out of {total}</b> correct ({Math.round((score / total) * 100)}%).</p>{wrong.length > 0 && <details className="quiz-review"><summary>Review {wrong.length} incorrect {wrong.length === 1 ? "answer" : "answers"}</summary>{wrong.map((index) => <div key={index}><b>{questions[index].prompt}</b><p>{questions[index].explain}</p></div>)}</details>}<button type="button" className="btn small" onClick={restart}>Try again</button></div> : <>
            <motion.div key={qi} className="qbody" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
              <small className="qnum">Question {qi + 1} of {total}</small>
              <h4>{q.prompt}</h4>
              <div className="options">{q.options.map((o, i) => { const st = answered && o === q.answer ? "right" : answered && choice === o ? "wrong" : choice === o ? "chosen" : ""; return <button type="button" className={st} aria-pressed={choice === o} disabled={answered} onClick={() => setChoice(o)} key={o}><i>{st === "right" ? <Check size={13} aria-hidden="true" /> : st === "wrong" ? <X size={13} aria-hidden="true" /> : String.fromCharCode(65 + i)}</i>{o}</button>; })}</div>
            </motion.div>
            {answered && <motion.small key={"fb" + qi} className={`feedback ${choice === q.answer ? "ok" : "no"}`} role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>{choice === q.answer ? "Correct! " : "Not quite. "}{q.explain}</motion.small>}
            {answered ? <button type="button" className="btn small submit" onClick={next}>{qi === total - 1 ? "See result" : "Next question"}</button> : <button type="button" className="btn small submit" disabled={!choice} onClick={submit}>Submit answer</button>}
          </>}
        </>}
      </div>
    </div>
  );
}
