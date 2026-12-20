import type { ExamType, Subject, Year } from '../App';
import { ANSWER_DATA } from './answerData';
import { isSingleFormYear } from './examType';
import { getQuestionCount } from './grading';

export const gradingSubjects = ['verbal', 'reasoning'] as const;
export const subjectLabels = { verbal: '언어이해', reasoning: '추리논증' };
export const emptyAnswers = () => ({ verbal: {}, reasoning: {} }) as AnswerGroups;
export const defaultExam: GradingExam = { year: '2027', examType: 'odd' };
const storageKey = 'all-leet:grading-drafts:v1';
export const gradingDraftLifetime = 24 * 60 * 60 * 1000;

export type AnswerGroups = Record<Subject, Record<number, number>>;
export type GradingExam = { year: Year; examType: ExamType };
export type GradingEntry = GradingExam & { subject: Subject };
type Draft = { answers: AnswerGroups; updatedAt: number };
export type GradingDrafts = { owner: string | null; selected: GradingExam; forms: Record<Year, ExamType>; drafts: Record<string, Draft> };

export const examKey = (exam: GradingExam) => `${exam.year}:${exam.examType}`;
export const examYearLabel = (year: Year) => year === '09예비' ? '09학년도 예비시험' : `${year}학년도`;
export const hasAnswers = (answers: AnswerGroups) => gradingSubjects.some(subject => Object.keys(answers[subject]).length > 0);

export function limitAnswersToExam(exam: GradingExam, current: AnswerGroups): AnswerGroups {
  return {
    verbal: validAnswers(current.verbal, getQuestionCount(exam.year, 'verbal')),
    reasoning: validAnswers(current.reasoning, getQuestionCount(exam.year, 'reasoning')),
  };
}

export function parseGradingExam(value: unknown): GradingExam | null {
  if (!value || typeof value !== 'object') return null;
  const { year, examType } = value as GradingExam;
  if (typeof year !== 'string' || !Object.prototype.hasOwnProperty.call(ANSWER_DATA, year) || (examType !== 'odd' && examType !== 'even')) return null;
  return { year, examType: isSingleFormYear(year) ? 'odd' : examType };
}

export function parseGradingEntry(value: unknown): GradingEntry | null {
  const exam = parseGradingExam(value);
  const subject = (value as GradingEntry | null)?.subject;
  return exam && (subject === 'verbal' || subject === 'reasoning') ? { ...exam, subject } : null;
}

export function validAnswers(value: unknown, total: number): Record<number, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([key, answer]) =>
    /^[1-9]\d*$/.test(key) && Number(key) <= total && Number.isInteger(answer) && answer >= 1 && answer <= 5,
  ));
}

export function readGradingDrafts(owner: string | null, now = Date.now()): GradingDrafts {
  const fallback = { owner, selected: defaultExam, forms: {}, drafts: {} };
  try {
    const value = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null') as GradingDrafts | null;
    if (!value || value.owner !== owner) return fallback;
    const drafts: GradingDrafts['drafts'] = {};
    for (const [key, draft] of Object.entries(value.drafts ?? {})) {
      const [year, examType] = key.split(':');
      const exam = parseGradingExam({ year, examType });
      if (!exam || key !== examKey(exam) || !Number.isFinite(draft?.updatedAt) || draft.updatedAt > now || now - draft.updatedAt >= gradingDraftLifetime) continue;
      const answers = {
        verbal: validAnswers(draft.answers?.verbal, getQuestionCount(year, 'verbal')),
        reasoning: validAnswers(draft.answers?.reasoning, getQuestionCount(year, 'reasoning')),
      };
      if (hasAnswers(answers)) drafts[key] = { answers, updatedAt: draft.updatedAt };
    }
    const forms: Record<Year, ExamType> = {};
    for (const [year, examType] of Object.entries(value.forms ?? {})) {
      const exam = parseGradingExam({ year, examType });
      if (exam) forms[year] = exam.examType;
    }
    return { owner, selected: parseGradingExam(value.selected) ?? defaultExam, forms, drafts };
  } catch {
    return fallback;
  }
}

export function writeGradingDrafts(drafts: GradingDrafts) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(drafts));
    return true;
  } catch {
    return false;
  }
}
