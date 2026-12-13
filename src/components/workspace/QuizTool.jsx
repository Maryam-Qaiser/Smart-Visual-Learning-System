import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bookmark, Check, ChevronLeft, ChevronRight, Flame, Shuffle, X } from "lucide-react";
import ProgressRing from "../ProgressRing.jsx";
import { flashcardId, getFlashcardBookmarks, saveFlashcardBookmarks, saveQuizAttempt } from "../../lib/dashboardStore.js";
import { useAuth } from "../../auth/AuthContext.jsx";
import { apiConfigured, apiRequest } from "../../lib/api.js";
import { useDocument } from "../../lib/DocumentContext.jsx";

/* Quiz Generator: flashcards and a short quiz built from the current document's concepts. */
export default function QuizTool({ analysis }) {
  const { user } = useAuth();
  const { reportSyncWarning } = useDocument();
  const cards = analysis.flashcards || []; const questions = analysis.questions || [];
  const [flip, setFlip] = useState(false); const [cardIndex, setCardIndex] = useState(0);
  const [qi, setQi] = useState(0); const [choice, setChoice] = useState(""); const [score, setScore] = useState(0);
  const [answered, setAnswered] = useState(false); const [complete, setComplete] = useState(false); const [streak, setStreak] = useState(0);
  const [cardOrder, setCardOrder] = useState(() => cards.map((_, i) => i)); const [marked, setMarked] = useState(() => new Set()); const markedRef = useRef(marked); const [bookmarkBusy, setBookmarkBusy] = useState(false); const [bookmarkLoading, setBookmarkLoading] = useState(false); const [bookmarkMessage, setBookmarkMessage] = useState(""); const [wrong, setWrong] = useState([]);
  const [responses, setResponses] = useState([]); const quizRun = useRef(0); const recordedRun = useRef("");
  const card = cards[cardOrder[cardIndex]];
  const currentCardId = card ? flashcardId(card) : "";
  const ownerUid = analysis.ownerUid || user?.uid || null;
  const canSyncBookmarks = Boolean(user?.uid && ownerUid === user.uid && apiConfigured && analysis.source === "document" && analysis.remoteSynced && analysis.documentId);
  const timer = useRef(0); useEffect(() => () => clearTimeout(timer.current), []);
  const q = questions[qi]; const total = questions.length;
  const progress = complete ? 100 : total ? ((qi + (answered ? 1 : 0)) / total) * 100 : 0;
  const submit = () => { if (!choice || answered) return; const correct = choice === q.answer; const concept = analysis.concepts.find((item) => item.name === q.answer); setResponses((items) => [...items, { topicId: concept?.id || "", topicName: q.answer, correct, question: q.prompt }]); if (correct) { setScore((v) => v + 1); setStreak((v) => v + 1); } else { setStreak(0); setWrong((items) => [...items, qi]); } setAnswered(true); };
  const next = () => { if (qi === total - 1) setComplete(true); else { setQi((v) => v + 1); setChoice(""); setAnswered(false); } };
  const restart = () => { quizRun.current += 1; setStreak(0); setQi(0); setChoice(""); setScore(0); setResponses([]); setWrong([]); setAnswered(false); setComplete(false); };
  const move = (d) => { const change = () => setCardIndex((v) => (v + d + cards.length) % cards.length); clearTimeout(timer.current); if (flip) { setFlip(false); timer.current = setTimeout(change, 320); } else change(); };
  const shuffle = () => { setFlip(false); setCardIndex(0); setCardOrder((current) => { const next = [...current]; for (let i = next.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [next[i], next[j]] = [next[j], next[i]]; } return next; }); };

  useEffect(() => {
    if (analysis.source !== "document" || !analysis.documentId) return undefined;
    let active = true;
    const validIds = new Set(cards.map(flashcardId));
    const localIds = getFlashcardBookmarks(analysis.documentId, ownerUid).filter((id) => validIds.has(id));
    const localSet = new Set(localIds);
    markedRef.current = localSet;
    setMarked(localSet);
    setBookmarkMessage("");
    if (!canSyncBookmarks) return () => { active = false; };
    setBookmarkLoading(true);
    apiRequest(`/api/documents/${encodeURIComponent(analysis.documentId)}/flashcard-bookmarks`).then(async (result) => {
      if (!active) return;
      const storedRemoteIds = Array.isArray(result?.card_ids) ? result.card_ids : [];
      const remoteIds = storedRemoteIds.filter((id) => validIds.has(id));
      const merged = new Set([...localIds, ...remoteIds]);
      const ids = [...merged];
      const browserSaved = saveFlashcardBookmarks(analysis.documentId, ids, ownerUid);
      markedRef.current = merged;
      setMarked(merged);
      if (ids.some((id) => !remoteIds.includes(id)) || storedRemoteIds.some((id) => !validIds.has(id))) {
        try {
          await apiRequest(`/api/documents/${encodeURIComponent(analysis.documentId)}/flashcard-bookmarks`, { method: "PUT", body: JSON.stringify({ card_ids: ids }) });
          if (active) setBookmarkMessage(browserSaved ? "Saved bookmarks are synced to your account." : "Saved to your account; browser storage is unavailable.");
        } catch (error) {
          if (active) setBookmarkMessage(browserSaved ? "Saved on this device; account sync is unavailable." : "Bookmarks could not be saved on this device or synced to your account.");
          reportSyncWarning(`Flashcard bookmark sync failed: ${error.message}`, ownerUid);
        }
      } else if (!browserSaved) {
        if (active) setBookmarkMessage("Bookmarks are on your account; browser storage is unavailable.");
        reportSyncWarning("Browser storage could not cache your flashcard bookmarks.", ownerUid);
      }
    }).catch((error) => {
      if (active) setBookmarkMessage(localIds.length ? "Saved on this device; account sync is unavailable." : "Account sync is unavailable. Bookmarks will be saved on this device.");
      reportSyncWarning(`Flashcard bookmark sync failed: ${error.message}`, ownerUid);
    }).finally(() => { if (active) setBookmarkLoading(false); });
    return () => { active = false; };
  }, [analysis.documentId, analysis.source, canSyncBookmarks, cards, ownerUid, reportSyncWarning]);

  const toggleBookmark = async () => {
    if (!currentCardId || bookmarkBusy) return;
    const previous = new Set(markedRef.current);
    const next = new Set(previous);
    if (next.has(currentCardId)) next.delete(currentCardId); else next.add(currentCardId);
    markedRef.current = next;
    setMarked(next);
    const browserSaved = analysis.source === "document" && analysis.documentId
      ? saveFlashcardBookmarks(analysis.documentId, [...next], ownerUid)
      : false;
    if (analysis.source !== "document" || !analysis.documentId) {
      markedRef.current = previous; setMarked(previous); setBookmarkMessage("Sample flashcards are not saved to an account."); return;
    }
    if (!browserSaved && !canSyncBookmarks) {
      markedRef.current = previous; setMarked(previous); setBookmarkMessage("Could not save this bookmark on this device. Try again.");
      reportSyncWarning("Browser storage could not save a flashcard bookmark.", ownerUid);
      return;
    }
    if (canSyncBookmarks) {
      setBookmarkBusy(true);
      try {
        await apiRequest(`/api/documents/${encodeURIComponent(analysis.documentId)}/flashcard-bookmarks`, { method: "PUT", body: JSON.stringify({ card_ids: [...next] }) });
        setBookmarkMessage(next.has(currentCardId) ? "Flashcard saved to your account." : "Flashcard removed from saved cards.");
      } catch (error) {
        if (browserSaved) setBookmarkMessage("Saved on this device; account sync is unavailable.");
        else { markedRef.current = previous; setMarked(previous); setBookmarkMessage("Bookmark could not be saved. Try again."); }
        reportSyncWarning(`Flashcard bookmark sync failed${browserSaved ? "; the bookmark remains on this device" : " and browser storage also failed"}: ${error.message}`, ownerUid);
      } finally { setBookmarkBusy(false); }
    } else {
      setBookmarkMessage(next.has(currentCardId) ? "Flashcard saved on this device." : "Flashcard removed from saved cards on this device.");
    }
  };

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
        <div className="practicehead"><div><label>FLASHCARDS</label><h3>Test your memory</h3></div><small>{cards.length ? cardIndex + 1 : 0} / {cards.length}</small></div>
        {cards.length > 0 ? <button type="button" className={`flash${flip ? " flipped" : ""}`} aria-pressed={flip} aria-label={`${flip ? "Answer" : "Question"}: ${flip ? card[1] : card[0]}. Activate to flip.`} onClick={() => setFlip((v) => !v)}>
          <span className="flash-inner">
            <span className="flash-face front"><small>QUESTION</small><b>{card[0]}</b><span>Activate to flip card</span></span>
            <span className="flash-face back" aria-hidden="true"><small>ANSWER</small><b>{card[1]}</b><span>Activate to flip back</span></span>
          </span>
        </button> : <div className="empty-state" role="status">No flashcards are available for this document.</div>}
        {cards.length > 0 && <div className="flashnav"><div className="flashnav-main"><button type="button" aria-label="Previous flashcard" onClick={() => move(-1)}><ChevronLeft /></button><button type="button" className="btn small" onClick={() => setFlip((v) => !v)}>Flip card</button><button type="button" aria-label="Next flashcard" onClick={() => move(1)}><ChevronRight /></button></div><div className="flashnav-tools"><button type="button" className={`flash-tool${marked.has(currentCardId) ? " on" : ""}`} aria-pressed={marked.has(currentCardId)} aria-label={marked.has(currentCardId) ? "Remove card from review" : "Mark card for review"} disabled={bookmarkBusy || bookmarkLoading} onClick={toggleBookmark}><Bookmark size={15} fill={marked.has(currentCardId) ? "currentColor" : "none"}/></button><button type="button" className="flash-tool" onClick={shuffle} aria-label="Shuffle flashcards"><Shuffle size={15}/></button></div></div>}
        {(marked.size > 0 || bookmarkMessage || bookmarkBusy || bookmarkLoading) && <small className="review-count" role="status" aria-live="polite">{bookmarkLoading ? "Loading saved cards…" : bookmarkBusy ? "Saving bookmarks…" : bookmarkMessage || `${marked.size} marked for review`}</small>}
      </div>
      <div className="panel">
        <div className="practicehead"><div><label>QUICK QUIZ</label><h3>Check your understanding</h3></div>
          {total > 0 && <div className="practice-meta"><AnimatePresence>{!complete && streak >= 2 && <motion.span key="streak" className="streak" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 18 }}><Flame size={13} aria-hidden="true" /><b>{streak}</b> in a row</motion.span>}</AnimatePresence><small>{complete ? `${score} / ${total} correct` : `${qi + 1} / ${total}`}</small></div>}
        </div>
        {total === 0 ? <div className="empty-state" role="status"><b>No quiz questions for this document</b><p>Questions are built from sentences that define a concept, and this document had too few of them. Flashcards are still available.</p></div> : <>
          <div className="qprogress" role="progressbar" aria-label="Quiz progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={complete ? total : qi + (answered ? 1 : 0)} style={{ "--quiz-progress": `${progress}%` }} />
          {complete ? <div className="quiz-result" aria-live="polite"><ProgressRing value={Math.round((score / total) * 100)} size={128} stroke={10} label={`Score ${score} of ${total}`}><span className="ring-center"><b className="ring-score">{Math.round((score / total) * 100)}%</b><small className="ring-sub">{score}/{total}</small></span></ProgressRing><h4>Quiz complete</h4><p>You got <b>{score} out of {total}</b> correct ({Math.round((score / total) * 100)}%).</p>{wrong.length > 0 && <details className="quiz-review"><summary>Review {wrong.length} incorrect {wrong.length === 1 ? "answer" : "answers"}</summary>{wrong.map((index) => <div key={index}><b>{questions[index].prompt}</b><p>{questions[index].explain}</p></div>)}</details>}<button type="button" className="btn small" onClick={restart}>Try again</button></div> : <>
            <motion.div key={qi} className="qbody" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
              <small className="qnum">Question {qi + 1} of {total}</small>
              <h4>{q.prompt}</h4>
              <div className="options">{q.options.map((o, i) => { const st = answered && o === q.answer ? "right" : answered && choice === o ? "wrong" : choice === o ? "chosen" : ""; return <button type="button" className={st} aria-pressed={choice === o} disabled={answered} onClick={() => setChoice(o)} key={o}><i>{st === "right" || st === "chosen" ? <Check size={13} aria-hidden="true" /> : st === "wrong" ? <X size={13} aria-hidden="true" /> : String.fromCharCode(65 + i)}</i>{o}</button>; })}</div>
            </motion.div>
            {answered && <motion.small key={"fb" + qi} className={`feedback ${choice === q.answer ? "ok" : "no"}`} role="status" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}>{choice === q.answer ? "Correct! " : "Not quite. "}{q.explain}</motion.small>}
            {answered ? <button type="button" className="btn small submit" onClick={next}>{qi === total - 1 ? "See result" : "Next question"}</button> : <button type="button" className="btn small submit" disabled={!choice} onClick={submit}>Submit answer</button>}
          </>}
        </>}
      </div>
    </div>
  );
}
