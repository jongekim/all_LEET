import type { GradingResult, Subject } from '../App';
import { gradeAnswers, getQuestionCount } from './grading';
import { parseGradingExam, validAnswers } from './gradingDraft';
import { sameAnswers } from '../../supabase/functions/_shared/user-data-rules/answerEdit';

export const guestResultPath = '/result?save=guest';
const handoffKey = 'all-leet:guest-grading:v1';
const receiptKey = 'all-leet:guest-grading-receipts:v1';
const lifetime = 30 * 60 * 1000;

export type GuestTransfer = {
  id: string; expiresAt: number; ownerId: string | null; results: GradingResult[];
  saved: GradingResult[]; unknown: Subject[]; authInProgress: boolean;
};
export type GuestHistoryResult = GradingResult & { guestImportId?: string };
export type GuestSaveOptions = { id: string; expiresAt: number; verifyOnly: boolean };
export type GuestSaveOutcome = { saved: GradingResult[]; unknown: Subject[]; failed: Subject[]; conflict: Subject[] };

export function readGuestTransfer() {
  try {
    const transfer = JSON.parse(sessionStorage.getItem(handoffKey) ?? 'null') as GuestTransfer | null;
    if (transfer && transfer.expiresAt > Date.now() && /^[0-9a-f-]{36}$/.test(transfer.id) && transfer.results?.length) return transfer;
    if (transfer) clearGuestTransfer();
  } catch {
    clearGuestTransfer();
  }
  return null;
}

export function writeGuestTransfer(transfer: GuestTransfer) {
  try {
    sessionStorage.setItem(handoffKey, JSON.stringify(transfer));
    return true;
  } catch {
    return false;
  }
}

export function clearGuestTransfer() {
  try { sessionStorage.removeItem(handoffKey); } catch { /* Storage can be unavailable. */ }
}

export function beginGuestTransfer(id: string, results: GradingResult[]) {
  const previous = readGuestTransfer();
  if (previous?.id === id && previous.ownerId) return false;
  const expiresAt = previous?.id === id ? previous.expiresAt : Date.now() + lifetime;
  return writeGuestTransfer({ id, expiresAt, ownerId: null, results, saved: [], unknown: [], authInProgress: true });
}

export function guestAuthDestination() {
  const transfer = readGuestTransfer();
  return transfer?.authInProgress ? guestResultPath : '/';
}

export function isGuestAuthReturn(value: unknown): boolean {
  return (value as { guestGrading?: boolean } | null)?.guestGrading === true;
}

export function previewGuestResults(results: GradingResult[]) {
  return results.map(result => {
    const exam = parseGradingExam(result);
    if (!exam || (result.subject !== 'verbal' && result.subject !== 'reasoning') || !Number.isSafeInteger(result.groupTimestamp)) {
      throw new Error('채점 결과를 확인하지 못했어요.');
    }
    const total = getQuestionCount(exam.year, result.subject);
    const answers = validAnswers(result.userAnswers, total);
    if (!Object.keys(answers).length) throw new Error('저장할 답안을 찾을 수 없어요.');
    const latest = gradeAnswers(exam.year, result.subject, answers, total, exam.examType);
    if (Object.keys(latest.correctAnswers ?? {}).length !== total) throw new Error('정답 자료를 확인하지 못했어요.');
    return { ...latest, timestamp: result.timestamp, groupTimestamp: result.groupTimestamp };
  });
}

export function sameGuestResult(record: GradingResult, expected: GradingResult) {
  return record.year === expected.year && record.subject === expected.subject &&
    record.examType === expected.examType && record.groupTimestamp === expected.groupTimestamp &&
    record.total === expected.total && sameAnswers(record.userAnswers, expected.userAnswers ?? {}, expected.total);
}

export function sameGuestScore(record: GradingResult, expected: GradingResult) {
  return record.correct === expected.correct && record.standardScore === expected.standardScore &&
    record.percentile === expected.percentile && record.adjustedScore === expected.adjustedScore &&
    sameAnswers(record.correctAnswers, expected.correctAnswers ?? {}, expected.total);
}

type Receipt = { ownerId: string; expiresAt: number; subjects: Partial<Record<Subject, 'pending' | 'saved'>> };
type Receipts = Record<string, Receipt>;

export async function withGuestReceipt<T>(
  ownerId: string, options: GuestSaveOptions, action: (receipt: Receipt, update: () => void) => Promise<T>,
) {
  if (!navigator.locks) throw new Error('이 브라우저에서는 결과를 안전하게 저장할 수 없어요.');
  // One origin-wide lock covers concurrent copies of the same transfer and all
  // updates to the receipt map. No answers or scores are written to localStorage.
  return navigator.locks.request('all-leet:guest-grading-save', async () => {
    const now = Date.now();
    if (now >= options.expiresAt) throw new Error('저장할 결과의 보관 시간이 지났어요.');
    const stored = JSON.parse(localStorage.getItem(receiptKey) ?? '{}') as Receipts;
    const receipts = Object.fromEntries(Object.entries(stored).filter(([, receipt]) => receipt.expiresAt > now));
    const receipt = receipts[options.id] ?? { ownerId, expiresAt: options.expiresAt, subjects: {} };
    if (receipt.ownerId !== ownerId) throw new Error('이 결과를 저장할 계정이 변경되었어요.');
    receipts[options.id] = receipt;
    const update = () => localStorage.setItem(receiptKey, JSON.stringify(receipts));
    update();
    return action(receipt, update);
  });
}
