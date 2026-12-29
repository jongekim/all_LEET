import type { ExamSelection, ExamSession } from '../../utils/examMode';

export function mountExam(
  host: HTMLDivElement,
  options: {
    owner: string | null;
    selection: ExamSelection;
    fromPast: boolean;
    invalid: boolean;
    resume: boolean;
    onLeave: (path: string) => void;
    onFinish: (session: ExamSession) => void;
  },
  existing: ExamSession | null,
): () => void;
