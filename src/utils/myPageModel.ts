import type { GradingResult, Subject } from '../App';
import { ANSWER_DATA } from './answerData';
import { isSingleFormYear } from './examType';
import { questionIdentity } from '../../supabase/functions/_shared/user-data-rules/questionIdentity';
import { projectHistoricalFields } from '../../supabase/functions/_shared/user-data-rules/fieldProjection';

export const subjects = ['verbal', 'reasoning'] as const;
export const subjectLabel = { verbal: '언어이해', reasoning: '추리논증' };
export const gradingYears = Object.keys(ANSWER_DATA).sort((a,b) => (Number(b)||0)-(Number(a)||0));
export const yearLabel = (year: string) => year === '09예비' ? '09예비' : year+'학년도';
export const recordId = (r: GradingResult) => [r.year, r.subject, r.examType, r.timestamp, r.round].join(':');
export const timeOf = (r: GradingResult) => r.groupTimestamp ?? r.timestamp;
export const dateLabel = (time: number) => new Intl.DateTimeFormat('ko-KR', {
  timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric',
}).format(time);
export type Bookmark = { year: string; subject: Subject; question_id: string; origin_timestamp: number };
export type NoteRef = { group_timestamp: number; year: string; exam_type: GradingResult['examType']; subject: Subject; question_no: number };
export type ReviewKind = 'wrong'|'repeat'|'stars'|'notes'|'blank';
export const reviewLabel: Record<ReviewKind,string> = {
  wrong: '전체 오답', repeat: '반복 오답', stars: '★ 다시 볼 문항', notes: '메모한 문항', blank: '미응답',
};
export type Item = { record: GradingResult; no: number; id: string; field?: string; key: number; status: 'wrong'|'correct'|'blank' };
export type ReviewItem = { item: Item; notes: Item[]; attempts: number; wrongs: number; latest?: Item };

export function identityFor(record: GradingResult, no: number) {
  if (!Number.isInteger(no) || no<1 || no>record.total) return null;
  if (isSingleFormYear(record.year)) return { question_id: `${record.year}:${record.subject}:${no}`, choice_to_canonical: [1,2,3,4,5] };
  try { return questionIdentity(record.year, record.subject, record.examType, no); } catch { return null; }
}

export function groupAttempts(history: readonly GradingResult[]) {
  const unique = [...new Map(history.filter(r=>r && subjects.includes(r.subject) && Number.isSafeInteger(timeOf(r)) &&
    gradingYears.includes(r.year) && (r.examType==='odd'||r.examType==='even')).map(r=>[recordId(r),r])).values()];
  const ordered = unique.sort((a,b)=>timeOf(b)-timeOf(a)||b.timestamp-a.timestamp);
  const groups: GradingResult[][] = [];
  for (const record of ordered) {
    const match=groups.find(([first,...rest])=>first.year===record.year && first.examType===record.examType &&
      ![first,...rest].some(r=>r.subject===record.subject) &&
      (timeOf(first)===timeOf(record) || ((first.groupTimestamp==null || record.groupTimestamp==null) &&
        Math.abs(timeOf(first)-timeOf(record))<1000)));
    if (match) match.push(record);
    else groups.push([record]);
  }
  return groups.map(group=>group.sort((a,b)=>subjects.indexOf(a.subject)-subjects.indexOf(b.subject)));
}

export function buildMyPage(history: readonly GradingResult[]) {
  const groups=groupAttempts(history);
  const records=groups.flat();
  const cohorts=new Map<string,GradingResult[]>();
  const questions=new Map<string,Item[]>();
  const omitted=new Set<string>();
  for (const record of records) {
    const key=`${record.year}:${record.subject}`;
    const list=cohorts.get(key) ?? [];
    list.push(record);
    cohorts.set(key,list);
    const projected=projectHistoricalFields(record);
    if (projected.status!=='ready') { omitted.add(recordId(record)); continue; }
    const names=new Map(projected.analysis.flatMap(field=>field.questions.map(no=>[no,field.field] as const)));
    const items: Item[]=[];
    for (let no=1; no<=record.total; no++) {
      const actual=record.correctAnswers![no];
      const answer=record.userAnswers![no];
      const identity=identityFor(record,no);
      items.push({record,no,id:identity?.question_id ?? `${key}:${record.examType}:${no}`,
        field:names.get(no), key:identity?.choice_to_canonical[actual-1] ?? actual,
        status:!answer?'blank':answer===actual?'correct':'wrong'});
    }
    questions.set(recordId(record),items);
  }
  for (const list of cohorts.values()) list.sort((a,b)=>a.round-b.round||a.timestamp-b.timestamp);
  return {groups,records,cohorts,questions,omitted};
}
export type MyPageModel = ReturnType<typeof buildMyPage>;

export const recentFirst = (a: Item,b: Item) =>
  timeOf(b.record)-timeOf(a.record) || subjects.indexOf(a.record.subject)-subjects.indexOf(b.record.subject) || a.no-b.no;

export function buildReview(model: MyPageModel, notes: NoteRef[], bookmarks: Bookmark[], baseline=false) {
  const lists: Record<ReviewKind,ReviewItem[]>={wrong:[],repeat:[],stars:[],notes:[],blank:[]};
  const noteKeys=new Set(notes.map(n=>[n.year,n.exam_type,n.subject,n.group_timestamp,n.question_no].join(':')));
  const marked=new Map(bookmarks.map(b=>[b.question_id,b]));
  for (const attempts of model.cohorts.values()) {
    const latest=attempts.at(-1)!;
    const first=attempts.find(r=>r.round===1);
    const selected=baseline?first:latest;
    const byId=new Map<string,Item[]>();
    for (const record of attempts) for (const item of model.questions.get(recordId(record))??[]) {
      const series=byId.get(item.id)??[];
      series.push(item);
      byId.set(item.id,series);
    }
    for (const series of byId.values()) {
      const focus=series.find(i=>i.record===selected);
      const selectedNotes=series.filter(i=>noteKeys.has([i.record.year,i.record.examType,i.record.subject,timeOf(i.record),i.no].join(':'))).reverse();
      const saved=marked.get(series[0].id);
      const latestItem=series.find(i=>i.record===latest);
      const item=focus??latestItem??series.at(-1)!;
      const compatible=series.filter(i=>i.key===item.key);
      const row={ item, latest: latestItem, attempts:compatible.length, wrongs:compatible.filter(i=>i.status==='wrong').length, notes:selectedNotes };
      if (focus?.status==='wrong') {
        lists.wrong.push(row);
        if (row.wrongs>=2) lists.repeat.push(row);
      }
      if (focus?.status==='blank') lists.blank.push(row);
      if (saved) lists.stars.push({...row,item:series.find(i=>i.record.timestamp===Number(saved.origin_timestamp))??series.at(-1)!});
      if (selectedNotes.length) lists.notes.push({...row,item:selectedNotes[0]});
    }
  }
  for (const list of Object.values(lists)) list.sort((a,b)=>recentFirst(a.item,b.item));
  return lists;
}

export const comparisonLabels = {
  fixed:'다시 맞힌 문항',repeat:'또 틀린 문항',new:'새로 틀린 문항',blank:'미응답이 있는 문항',steady:'계속 맞힌 문항',
};
export type CompareType = keyof typeof comparisonLabels;
export function compareRounds(previous: Item[], next: Item[]) {
  const rows: Record<CompareType,{before:Item;after:Item}[]>={fixed:[],repeat:[],new:[],blank:[],steady:[]};
  const byId=new Map(next.map(item=>[item.id,item]));
  let excluded=0, excludedWrong=0, skipped=0;
  for (const before of previous) {
    const after=byId.get(before.id);
    if (!after || before.key!==after.key) {
      excluded++;
      if (before.status==='wrong') excludedWrong++;
      continue;
    }
    let kind: CompareType='steady';
    if (before.status==='blank' || after.status==='blank') {
      kind='blank';
      if (before.status==='wrong') skipped++;
    } else if (before.status==='wrong') kind=after.status==='correct'?'fixed':'repeat';
    else if (after.status==='wrong') kind='new';
    rows[kind].push({before,after});
  }
  return {rows,excluded,excludedWrong,skipped,denominator:rows.fixed.length+rows.repeat.length+skipped};
}

export function fieldsFor(model: MyPageModel, subject: Subject) {
  type Field = { name:string; correct:number; wrong:number; blank:number; total:number; years:Set<string> };
  const fields=new Map<string,Field>();
  const first=model.records.filter(record=>record.subject===subject && record.round===1 && model.questions.has(recordId(record)));
  for (const record of first) for (const item of model.questions.get(recordId(record))!) {
    if (!item.field) continue;
    const field=fields.get(item.field)??{name:item.field,correct:0,wrong:0,blank:0,total:0,years:new Set<string>()};
    field[item.status]++;
    field.total++;
    if (item.status!=='blank') field.years.add(record.year);
    fields.set(item.field,field);
  }
  const all=[...fields.values()];
  const ranked=all.filter(f=>f.years.size>=2 && f.total-f.blank>=10)
    .sort((a,b)=>a.correct/a.total-b.correct/b.total||b.total-b.blank-(a.total-a.blank));
  return {all,ranked,years:new Set(first.map(r=>r.year)).size};
}
