import { useEffect, useState } from 'react';
import {
  type GradingDrafts, type GradingExam, defaultExam, emptyAnswers, examKey, gradingDraftLifetime, hasAnswers,
  gradingSubjects, limitAnswersToExam, readGradingDrafts, validAnswers, writeGradingDrafts,
} from '../utils/gradingDraft';
import type { Subject } from '../App';
import { getQuestionCount } from '../utils/grading';

export function useGradingDraft(owner: string | null, ready: boolean) {
  const [drafts, setDrafts] = useState<GradingDrafts>({ owner, selected: defaultExam, forms: {}, drafts: {} });
  const [hydrated, setHydrated] = useState(false);
  const [restored, setRestored] = useState(false);
  const [storageUnavailable, setStorageUnavailable] = useState(false);

  useEffect(() => {
    if (!ready) return;
    const stored = readGradingDrafts(owner);
    setDrafts(stored);
    setRestored(Boolean(stored.drafts[examKey(stored.selected)]));
    setStorageUnavailable(!writeGradingDrafts(stored));
    setHydrated(true);
  }, [owner, ready]);

  useEffect(() => {
    if (hydrated && drafts.owner === owner) setStorageUnavailable(!writeGradingDrafts(drafts));
  }, [drafts, hydrated, owner]);

  useEffect(() => {
    const entries = Object.values(drafts.drafts);
    if (!entries.length) return;
    const expiresAt = Math.min(...entries.map(item => item.updatedAt + gradingDraftLifetime));
    const expire = window.setTimeout(() => {
      const now = Date.now();
      setDrafts(prev => ({ ...prev, drafts: Object.fromEntries(Object.entries(prev.drafts).filter(
        ([, item]) => item.updatedAt + gradingDraftLifetime > now,
      )) }));
    }, Math.max(0, expiresAt - Date.now()));
    return () => window.clearTimeout(expire);
  }, [drafts.drafts]);

  const selected = drafts.selected;
  const answers = drafts.drafts[examKey(selected)]?.answers ?? emptyAnswers();

  function select(exam: GradingExam, action: 'open' | 'move' = 'open') {
    if (examKey(exam) === examKey(selected)) return;
    setRestored(action === 'open' && Boolean(drafts.drafts[examKey(exam)]));
    setDrafts(prev => {
      const sourceKey = examKey(prev.selected);
      const destinationKey = examKey(exam);
      const source = prev.drafts[sourceKey];
      const entries = { ...prev.drafts };
      if (action === 'move' && source) {
        const moved = limitAnswersToExam(exam, source.answers);
        const omitted = gradingSubjects.some(subject =>
          Object.keys(moved[subject]).length < Object.keys(source.answers[subject]).length,
        );
        if (hasAnswers(moved)) entries[destinationKey] = { answers: moved, updatedAt: source.updatedAt };
        else delete entries[destinationKey];
        if (!omitted) delete entries[sourceKey];
      }
      return {
        ...prev, selected: exam, drafts: entries,
        forms: { ...prev.forms, [prev.selected.year]: prev.selected.examType, [exam.year]: exam.examType },
      };
    });
  }

  function update(subject: Subject, patch: Record<number, number>) {
    const key = examKey(selected);
    const updatedAt = Date.now();
    setDrafts(prev => {
      const current = prev.drafts[key]?.answers ?? emptyAnswers();
      const next = { ...current, [subject]: validAnswers({ ...current[subject], ...patch }, getQuestionCount(selected.year, subject)) };
      const entries = { ...prev.drafts };
      if (hasAnswers(next)) entries[key] = { answers: next, updatedAt };
      else delete entries[key];
      return { ...prev, drafts: entries };
    });
  }

  function clear(flush = false) {
    const next = { ...drafts, drafts: { ...drafts.drafts } };
    delete next.drafts[examKey(selected)];
    if (flush && hydrated) writeGradingDrafts(next);
    setDrafts(next);
    setRestored(false);
  }

  return { selected, forms: drafts.forms, answers, hydrated: hydrated && drafts.owner === owner, restored, storageUnavailable, select, update, clear };
}
