import type { ExamType, Subject } from '../App';
import { ANSWER_DATA } from './answerData';
import { SCORE_DATA } from './scoreData';
import { getQuestionCount } from './grading';
import { getPastExamDocuments } from './pastExamDocuments';
import { PAST_EXAM_YEARS } from './pastExamData';

export type ExamSelection = { year: string; subject: Subject; examType: ExamType };

const documents = getPastExamDocuments(import.meta.env.VITE_PAST_EXAM_PDF_ORIGIN);

export function examTimetable(year: string, subject: Subject) {
  if (year !== '09예비' && (!/^\d{4}$/.test(year) || +year < 2009 || +year > 2027)) return;
  const early = year === '09예비' || year === '2009';
  const modern = +year >= 2019;
  if (subject === 'verbal') {
    const minutes = early ? 90 : modern ? 70 : 80;
    return { minutes, end: 540 + minutes };
  }
  return { minutes: early ? 120 : modern ? 125 : 110, end: year === '2009' ? 780 : 770 };
}

export function examPaper({ year, subject, examType }: ExamSelection) {
  const timetable = examTimetable(year, subject);
  const document = documents.find(item => item.year === year && item.subject === subject &&
    (item.examType === examType || (item.examType === 'single' && examType === 'odd')));
  const total = getQuestionCount(year, subject);
  const answers = ANSWER_DATA[year]?.[subject]?.[examType];
  const scores = SCORE_DATA[year]?.[subject];
  if (!timetable || !document || ![30, 35, 40].includes(total) || !answers || !scores) return;
  for (let index = 1; index <= total; index++) {
    if (!Number.isInteger(answers[index]) || answers[index] < 1 || answers[index] > 5 || !scores[index]) return;
  }
  return { ...timetable, total, document };
}

export function hasExamConversion({ year, subject }: ExamSelection, correct: number) {
  return !!SCORE_DATA[year]?.[subject]?.[correct];
}

export const examYears = PAST_EXAM_YEARS.filter(year => examTimetable(year, 'verbal') && documents.some(item => item.year === year));

export function examQuery({ year, subject, examType }: ExamSelection) {
  return new URLSearchParams({ year, subject, type: examType }).toString();
}

export function examYearLabel(year: string) {
  return year === '09예비' ? '09학년도 예비시험' : year + '학년도';
}

export function examDuration(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0')).join(':');
}

export type ExamSession = ExamSelection & {
  id: string;
  owner: string | null;
  phase: 'ready' | 'running' | 'paused' | 'result';
  adjustment: number;
  alerts: number[];
  ten: boolean;
  five: boolean;
  elapsed: number;
  deadline: number | null;
  completedAt: number | null;
  endedByTimeout: boolean;
  marks: Record<number, number>;
  mode: number;
  digitalMode: number;
  paperView: string;
  lastQuestion: number;
  fromPast: boolean;
  updatedAt: number;
};

export const examSessionKey = 'all-leet:exam-session:v1';

export function readExamSession(owner: string | null): ExamSession | null {
  try {
    const saved: ExamSession | null = JSON.parse(sessionStorage.getItem(examSessionKey) ?? 'null');
    if (!saved || saved.owner !== owner || typeof saved.id !== 'string' ||
      !examYears.includes(saved.year) || !['verbal', 'reasoning'].includes(saved.subject) ||
      !['odd', 'even'].includes(saved.examType) || !['ready', 'running', 'paused', 'result'].includes(saved.phase) ||
      !Number.isInteger(saved.adjustment) || !Number.isFinite(saved.elapsed) ||
      (saved.phase === 'running' && !Number.isFinite(saved.deadline)) ||
      (saved.phase === 'result' && !Number.isFinite(saved.completedAt))) return null;
    const paper = examPaper(saved);
    const minutes = (paper?.minutes ?? 0) + saved.adjustment;
    if (!paper || minutes < 1 || minutes > 240) return null;
    const expiryBase = saved.completedAt ?? saved.deadline ?? saved.updatedAt;
    if (!Number.isFinite(expiryBase) || Date.now() - expiryBase > 86_400_000) return null;
    return {
      ...saved,
      marks: Object.fromEntries(Object.entries(saved.marks ?? {}).filter(([q, value]) =>
        /^[1-9]\d?$/.test(q) && Number(q) <= paper.total && Number.isInteger(value) && value >= 1 && value <= 5)),
    };
  } catch {
    return null;
  }
}

export function writeExamSession(session: ExamSession | null) {
  try {
    if (session) sessionStorage.setItem(examSessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(examSessionKey);
    return true;
  } catch {
    return false;
  }
}

export type ExamResultInfo = ExamSelection & {
  id: string;
  elapsed: number;
  minutes: number;
  expired: boolean;
};

type SaveStatus = { pending: true } | { timestamp: number };
export function examSaveStatus(id: string): SaveStatus | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem('all-leet:exam-result-save') ?? 'null');
    return saved?.id === id ? saved.status : undefined;
  } catch {
    return undefined;
  }
}

export function setExamSaveStatus(id: string, status: SaveStatus | null) {
  try {
    if (status) sessionStorage.setItem('all-leet:exam-result-save', JSON.stringify({ id, status }));
    else if (examSaveStatus(id)) sessionStorage.removeItem('all-leet:exam-result-save');
  } catch {
    // Result saving remains available on the current screen.
  }
}
