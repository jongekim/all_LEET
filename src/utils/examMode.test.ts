import { describe, expect, it } from 'vitest';
import { examPaper, examTimetable } from './examMode';
import { PAST_EXAM_DOCUMENTS } from './pastExamDocuments';

describe('시험 모드 자료', () => {
  it('등록된 문제지마다 시간표, 답안지, 정답 및 환산 자료를 선택한다', () => {
    for (const document of PAST_EXAM_DOCUMENTS) {
      const paper = examPaper({
        year: document.year,
        subject: document.subject,
        examType: document.examType === 'even' ? 'even' : 'odd',
      });
      expect(paper?.document.fileName, document.fileName).toBe(document.fileName);
    }
    expect(examPaper({ year: '2027', subject: 'verbal', examType: 'even' })).toBeUndefined();
  });

  it('2009학년도 예비시험과 본시험의 추리논증 종료 시각을 구분한다', () => {
    expect(examTimetable('09예비', 'reasoning')).toEqual({ minutes: 120, end: 770 });
    expect(examTimetable('2009', 'reasoning')).toEqual({ minutes: 120, end: 780 });
    expect(examTimetable('2028', 'reasoning')).toBeUndefined();
  });
});
