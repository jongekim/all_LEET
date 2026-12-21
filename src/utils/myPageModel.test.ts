import { describe,expect,it } from 'vitest';
import { buildMyPage,buildReview,compareRounds,fieldsFor,groupAttempts,identityFor,recordId } from './myPageModel';
import { exampleBookmarks,exampleHistory,exampleNotes } from './myPageExample';

describe('마이페이지 집계',()=>{
  it('같은 응시의 두 과목을 묶되 다른 학년도·문형과 명시적으로 다른 응시는 분리한다',()=>{
    const [a,b]=exampleHistory;
    expect(groupAttempts([a,b,a])).toHaveLength(1);
    expect(groupAttempts([a,{...b,year:'2025'}])).toHaveLength(2);
    expect(groupAttempts([a,{...b,examType:'odd'}])).toHaveLength(2);
    expect(groupAttempts([a,{...b,groupTimestamp:b.groupTimestamp!+1}])).toHaveLength(2);
    expect(groupAttempts([a,b,exampleHistory[2]])).toHaveLength(2);
  });
  it('같은 문항을 문형 사이에 연결하고 오답 개선율에서 미응답을 분모에 남겨 둔다',()=>{
    const [after,before]=[exampleHistory[1],exampleHistory[3]];
    expect(identityFor(before,11)?.question_id).toBe(identityFor(after,12)?.question_id);
    const model=buildMyPage([before,after]);
    const prev=model.questions.get(recordId(before))!,next=model.questions.get(recordId(after))!;
    const comparison=compareRounds(prev,next);
    expect([comparison.denominator,comparison.rows.fixed.length,comparison.rows.repeat.length,comparison.skipped]).toEqual([15,7,6,2]);
    expect(Math.round(100*comparison.rows.fixed.length/comparison.denominator)).toBe(47);
    const changed=next.map(item=>item.no===12?{...item,key:-1}:item);
    const excluded=compareRounds(prev,changed);
    expect([excluded.excludedWrong,excluded.denominator]).toEqual([1,14]);
  });
  it('오답·미응답·별표·회독별 메모를 각각 집계한다',()=>{
    const model=buildMyPage(exampleHistory);
    const list=buildReview(model,exampleNotes,exampleBookmarks());
    const row=list.repeat.find(row=>row.item.record.year==='2026'&&row.item.record.subject==='reasoning'&&row.item.no===12)!;
    expect(row.wrongs).toBe(2);
    expect(row.notes.map(note=>note.no)).toEqual([12,11]);
    expect(list.blank.find(row=>row.item.record.year==='2026'&&row.item.record.subject==='reasoning'&&row.item.no===38)).toBeDefined();
    expect(list.wrong.some(row=>row.item.record.year==='2026'&&row.item.record.subject==='reasoning'&&row.item.no===38)).toBe(false);
    expect(list.stars.length).toBe(3);
    expect(buildReview(model,[],[]).stars).toEqual([]);
  });
  it('저장 답안이 없는 최신 기록은 오답으로 간주하지 않고 첫 풀이 통계는 유지한다',()=>{
    const old=exampleHistory[2];
    const latest={...exampleHistory[0],userAnswers:undefined};
    const model=buildMyPage([old,latest]);
    expect(model.groups).toHaveLength(2);
    expect(model.omitted.has(recordId(latest))).toBe(true);
    expect(buildReview(model,[],[]).wrong).toEqual([]);
    expect(buildReview(model,[],[],true).wrong).not.toEqual([]);
    expect(fieldsFor(model,'verbal').years).toBe(1);
    expect(fieldsFor(model,'verbal').ranked).toEqual([]);
  });
});
