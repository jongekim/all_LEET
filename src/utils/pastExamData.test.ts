import { describe, expect, it } from 'vitest';
import { ANSWER_DATA, getCorrectAnswers } from './answerData';
import { getQuestionCount } from './grading';
import { getPastExamSelection, PAST_EXAM_DOCUMENTS, PAST_EXAM_YEARS } from './pastExamData';
import { getPastExamDocuments } from './pastExamDocuments';
import { getPastExamHwpFile } from './pastExamHwpFiles';
import hwpManifest from './pastExamHwpManifest.json';
import uploadRecords from '../../output/pdf/watermarked/supabase-upload-records.json';

describe('기출문제 정답 데이터', () => {
  it('최신 학년도부터 표시하고 예비시험을 마지막에 표시한다', () => {
    expect(PAST_EXAM_YEARS.at(-1)).toBe('09예비');
    const years = PAST_EXAM_YEARS.filter(year => year !== '09예비').map(Number);
    expect(years).toEqual([...years].sort((a, b) => b - a));
    expect(PAST_EXAM_YEARS[0]).toBe('2027');
    expect(PAST_EXAM_YEARS).toHaveLength(20);
    expect(PAST_EXAM_YEARS).toEqual(expect.arrayContaining(Object.keys(ANSWER_DATA)));
  });

  for (const year of Object.keys(ANSWER_DATA)) {
    for (const subject of ['verbal', 'reasoning'] as const) {
      for (const type of ['odd', 'even'] as const) {
        it(`${year} ${subject} ${type}의 모든 문항에 1~5 정답이 있다`, () => {
          const answers = getCorrectAnswers(year, subject, type);
          const count = getQuestionCount(year, subject);
          expect(Object.keys(answers).map(Number).sort((a, b) => a - b))
            .toEqual(Array.from({ length: count }, (_, index) => index + 1));
          for (const answer of Object.values(answers)) {
            expect(Number.isInteger(answer)).toBe(true);
            expect(answer).toBeGreaterThanOrEqual(1);
            expect(answer).toBeLessThanOrEqual(5);
          }
        });
      }
    }
  }

  it('두 과목의 홀수형·짝수형 및 단일 문형 문제지 78개를 등록한다', () => {
    const legacyDocuments = getPastExamDocuments();
    expect(legacyDocuments).toHaveLength(78);
    expect(new Set(legacyDocuments.map(document => document.url)).size).toBe(78);
    expect(legacyDocuments.filter(document => document.format === 'pdf')).toHaveLength(78);
    for (const document of legacyDocuments) {
      const uploaded = uploadRecords.files.find(file => file.year === document.year && file.subject === document.subject && file.examType === document.examType);
      expect(uploaded).toBeDefined();
      expect(document.url).toBe(uploaded?.publicUrl);
      expect(document.downloadUrl).toBe(`${document.url}?download=${document.fileName}`);
      expect(document.fileName).toBe(uploaded?.fileName);
      expect(document.sizeLabel).toBe(`${((uploaded?.bytes ?? 0) / 1024 / 1024).toFixed(1)} MB`);
      expect(document.url).toContain('/past-exams/watermarked/v1/');
      expect(document.fileName).toMatch(/\.pdf$/);
      expect(document).not.toHaveProperty('sourceUrl');
    }
    for (const year of PAST_EXAM_YEARS) {
      for (const subject of ['verbal', 'reasoning'] as const) {
        const documents = PAST_EXAM_DOCUMENTS.filter(document => document.year === year && document.subject === subject);
        expect(documents.map(document => document.examType).sort()).toEqual(year === '2027' ? ['single'] : ['even', 'odd']);
      }
    }
  });

  it.each([
    ['https://pdf.example.com/', 'https://pdf.example.com'],
    ['same-origin', ''],
  ])('R2 설정 %s에 따라 78개 객체와 다운로드 링크를 사용한다', (configuredOrigin, origin) => {
    const documents = getPastExamDocuments(configuredOrigin);
    expect(documents).toHaveLength(78);
    expect(new Set(documents.map(document => document.url)).size).toBe(78);
    for (const document of documents) {
      const record = uploadRecords.files.find(file => file.fileName === document.fileName);
      expect(record).toBeDefined();
      expect(document.url).toBe(`${origin}/${record?.objectPath}`);
      expect(document.downloadUrl).toBe(`${document.url}?download=1`);
    }
  });

  it('2027학년도는 짝수형 URL로 들어와도 단일 문형을 조회한다', () => {
    expect(getPastExamSelection(new URLSearchParams('year=2027&subject=reasoning&type=even')))
      .toEqual({ year: '2027', subject: 'reasoning', examType: 'odd' });
  });

  it('공식 HWP 55개를 같은 PDF 문제지에 연결하고 보류 문형과 최신 학년도를 제외한다', () => {
    const expectedNames = PAST_EXAM_DOCUMENTS.filter(document =>
      (document.year === '09예비' || Number(document.year) <= 2021) &&
      document.fileName !== 'LEET-2017-verbal-even.pdf'
    ).map(document => document.fileName.replace(/\.pdf$/, '.hwp'));
    expect(expectedNames).toHaveLength(55);
    expect(Object.keys(hwpManifest).sort()).toEqual(expectedNames.sort());
    expect(new Set(Object.values(hwpManifest).map(entry => entry.sha256)).size).toBe(55);

    for (const [fileName, entry] of Object.entries(hwpManifest)) {
      expect(entry.bytes).toBeGreaterThan(0);
      expect(entry.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(entry.sourceBoardId).toMatch(/^\d+$/);
      expect(getPastExamHwpFile(fileName.replace(/\.hwp$/, '.pdf'))).toMatchObject({
        fileName,
        url: `/original-hwp/v1/${fileName}`,
      });
    }
    expect(getPastExamHwpFile('LEET-2017-verbal-even.pdf')).toBeUndefined();
    expect(getPastExamHwpFile('LEET-2027-verbal-single.pdf')).toBeUndefined();
  });

  it('빈 URL과 잘못된 선택을 지원하는 기본값으로 보정한다', () => {
    const defaults = { year: PAST_EXAM_YEARS[0], subject: 'verbal', examType: 'odd' };
    expect(getPastExamSelection(new URLSearchParams())).toEqual(defaults);
    expect(getPastExamSelection(new URLSearchParams('year=2099&subject=invalid&type=invalid'))).toEqual(defaults);
  });

  it('예비시험과 선택한 과목·유형을 유지한다', () => {
    expect(getPastExamSelection(new URLSearchParams('year=09예비&subject=reasoning&type=even')))
      .toEqual({ year: '09예비', subject: 'reasoning', examType: 'even' });
  });
});
