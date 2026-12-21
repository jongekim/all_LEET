import type { ExamType, Subject } from '../App';
import { gradeAnswers, getQuestionCount } from './grading';
import { getCorrectAnswers } from './answerData';
import { registryCohort } from '../../supabase/functions/_shared/user-data-rules/questionIdentity';
import { identityFor, timeOf, type Bookmark, type NoteRef } from './myPageModel';

function attempt(year: string, subject: Subject, round: number, form: ExamType, day: number, wrong: number[], blanks: number[] = []) {
  const total=getQuestionCount(year,subject);
  const key=getCorrectAnswers(year,subject,form);
  const numbers=year==='2027' || form==='even' ? Array.from({length:total},(_,i)=>i+1)
    : registryCohort(year,subject).questions.map(item=>item.odd_question_no);
  const answers=Object.fromEntries(numbers.flatMap((no,i)=>blanks.includes(i+1)?[]:[[no,wrong.includes(i+1)?key[no]%5+1:key[no]]]));
  const groupTimestamp=Date.UTC(2026,11,day,3);
  return {...gradeAnswers(year,subject,answers,total,form),round,groupTimestamp,timestamp:groupTimestamp+(subject==='reasoning'?2:1)};
}
export const exampleHistory = [
  attempt('2026','verbal',2,'even',20,[2,7,10,14,21,28]),
  attempt('2026','reasoning',2,'even',20,[5,8,12,14,16,17,35,39],[38,40]),
  attempt('2026','verbal',1,'odd',18,[1,2,4,5,7,9,10,12,13,16,20],[18]),
  attempt('2026','reasoning',1,'odd',18,[1,2,3,4,5,6,7,8,9,12,14,16,17,38,40]),
  attempt('2025','verbal',3,'odd',16,[2,4,6,8,25]),
  attempt('2025','verbal',2,'even',15,[2,3,4,5,6,8,12,17],[16]),
  attempt('2025','verbal',1,'odd',13,[1,2,3,5,6,7,8,11,14,23],[26]),
  attempt('2025','reasoning',1,'odd',13,[1,3,5,6,7,8,14,21,24,27,32,33],[39]),
  attempt('2024','verbal',1,'even',10,[1,3,4,5,6,9,10,13,18,21,22],[23]),
  attempt('2023','verbal',5,'odd',9,[4,6,9,13,18,22],[23]),
  attempt('2023','verbal',1,'even',8,[1,4,5,6,9,10,13,18,19,21,22],[23]),
  attempt('2023','reasoning',1,'even',8,[1,3,7,9,12,14,18,19,20,22,26,32,35],[37]),
  attempt('2027','reasoning',1,'odd',7,[2,4,7,11,21,24,29,32,34],[37]),
];
const notes=[[1,12,'결론의 방향을 먼저 표시하고, 전제를 하나씩 대조하기.'],[1,39,'반례를 하나 만들어 보기.'],
  [3,11,'충분조건과 필요조건을 바꿔 읽었는지 확인하기.'],[8,9,'판단 근거를 지문에서 먼저 찾기.']] as const;
export const exampleNotes: (NoteRef & {content:string})[] = notes.map(([i,question_no,content])=>{
  const r=exampleHistory[i];
  return {group_timestamp:timeOf(r),year:r.year,exam_type:r.examType,subject:r.subject,question_no,content};
});
export function exampleBookmarks(): Bookmark[] {
  return [[1,3],[0,10],[5,6]].map(([i,no])=>{
    const r=exampleHistory[i];
    return {year:r.year,subject:r.subject,question_id:identityFor(r,no)!.question_id,origin_timestamp:r.timestamp};
  });
}
