import type { LawSchoolAnalysis } from './lawschool';

export type AdmissionResult = {
  owner: string | null;
  analyses: LawSchoolAnalysis[];
  input: { leet: number; gpa: number };
};

const RESULT_KEY = 'admissionResult';

export function cacheAdmissionResult(result: AdmissionResult) {
  try {
    sessionStorage.setItem(RESULT_KEY, JSON.stringify(result));
    sessionStorage.removeItem('admissionAnalyses');
    sessionStorage.removeItem('admissionInput');
  } catch (error) {
    console.error('지원 분석 결과를 브라우저에 저장하지 못했습니다.', error);
  }
}

export function readAdmissionResult(state: unknown, owner: AdmissionResult['owner']): AdmissionResult | null {
  try {
    const stored = state ?? JSON.parse(sessionStorage.getItem(RESULT_KEY) ?? 'null');
    if (stored) {
      return (stored.owner === owner || (stored.owner === undefined && owner !== null)) &&
        Array.isArray(stored.analyses) && stored.input ? stored : null;
    }

    // Existing open tabs may still have results from before guest access was added.
    if (owner === null) return null;
    const analyses = JSON.parse(sessionStorage.getItem('admissionAnalyses') ?? 'null');
    const input = JSON.parse(sessionStorage.getItem('admissionInput') ?? 'null');
    return Array.isArray(analyses) && input ? { owner, analyses, input } : null;
  } catch (error) {
    console.error('지원 분석 결과를 브라우저에서 불러오지 못했습니다.', error);
    return null;
  }
}
