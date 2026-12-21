import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../contexts/AuthContext';
import type { Bookmark, NoteRef, Item } from '../utils/myPageModel';
import { loadStatisticsYears } from './useQuestionStatistics';
import { supportsCanonicalSnapshot } from '../utils/canonicalStatisticsModel';
import { hasMatchingAnswers } from '../utils/questionStatisticsModel';

async function allRows<T>(from: (start:number,end:number)=>PromiseLike<{data:unknown[]|null;error:unknown}>) {
  const result: T[]=[];
  for(let start=0;;start+=500) {
    const {data,error}=await from(start,start+499);
    if(error) throw error;
    result.push(...(data??[]) as T[]);
    if(!data || data.length<500) return result;
  }
}

export function useMyPageNotes(owner: string, enabled: boolean, refresh: string) {
  const [items,setItems]=useState<NoteRef[]>([]);
  const [error,setError]=useState(false);
  const [revision,retry]=useState(0);
  useEffect(()=>{
    if(!enabled) return;
    const controller=new AbortController();
    allRows<NoteRef>((a,b)=>supabase.from('grading_notes')
      .select('group_timestamp,year,exam_type,subject,question_no').eq('user_id',owner)
      .neq('content','').order('id').range(a,b).abortSignal(controller.signal))
      .then(data=>{if(!controller.signal.aborted){setItems(data);setError(false);}})
      .catch(error=>{if(!controller.signal.aborted){console.error('마이페이지 메모 조회 실패',error);setError(true);}});
    return ()=>controller.abort();
  },[owner,enabled,refresh,revision]);
  return {items,error,retry:()=>retry(n=>n+1)};
}

export function useBookmarks(owner: string|null, enabled: boolean) {
  const [items,setItems]=useState<Bookmark[]>([]);
  const [error,setError]=useState(false);
  const [loading,setLoading]=useState(enabled);
  const [pending,setPending]=useState<string|null>(null);
  const [saveError,setSaveError]=useState(false);
  const busy=useRef(false);
  const request=useRef(0);
  const read=useCallback(async ()=>{
    if(!owner || !enabled) return;
    const version=++request.current;
    setLoading(true);
    try {
      const result=await allRows<Bookmark>((a,b)=>supabase.from('grading_bookmarks')
        .select('year,subject,question_id,origin_timestamp').eq('user_id',owner)
        .order('year').order('subject').order('question_id').range(a,b));
      if(version===request.current){setItems(result);setError(false);}
    } catch(error) {
      if(version===request.current){console.error('다시 볼 문항 조회 실패',error);setError(true);}
    } finally {if(version===request.current)setLoading(false);}
  },[owner,enabled]);
  useEffect(()=>{
    void read();
    const onFocus=()=>{if(!busy.current)void read();};
    if(enabled)window.addEventListener('focus',onFocus);
    return ()=>{request.current++;window.removeEventListener('focus',onFocus);};
  },[read,enabled]);
  const toggle=async (bookmark: Bookmark)=>{
    if(!owner || !enabled || loading || error || busy.current) return;
    const version=++request.current;
    busy.current=true; setPending(bookmark.question_id); setSaveError(false);
    const present=items.some(b=>b.question_id===bookmark.question_id);
    try {
      const result=present
        ? await supabase.from('grading_bookmarks').delete().eq('user_id',owner).eq('year',bookmark.year)
          .eq('subject',bookmark.subject).eq('question_id',bookmark.question_id)
        : await supabase.from('grading_bookmarks').upsert({...bookmark,user_id:owner},
          {onConflict:'user_id,year,subject,question_id',ignoreDuplicates:true});
      if(result.error) throw result.error;
      if(version===request.current)setItems(previous=>present
        ? previous.filter(b=>b.question_id!==bookmark.question_id):[...previous,bookmark]);
    } catch(error) {
      if(version===request.current){
        console.error('다시 볼 문항 저장 실패',error);setSaveError(true);await read();
      }
    } finally {busy.current=false;setPending(null);}
  };
  return {items,error,loading,pending,saveError,retry:read,toggle};
}
export type BookmarkControls = ReturnType<typeof useBookmarks>;

export function useReviewRates(years: string, enabled: boolean, demo: boolean) {
  const [result,setResult]=useState<{key:string; rows:Awaited<ReturnType<typeof loadStatisticsYears>>['rows']; failed:boolean}>();
  const [revision,setRevision]=useState(0);
  const key=years+':'+revision;
  useEffect(()=>{
    if (!enabled || demo || !years) return;
    let active=true;
    void loadStatisticsYears(years.split(','),revision>0).then(({rows,failed})=>{
      if(active)setResult({key,rows,failed});
    });
    return ()=>{active=false;};
  },[demo,enabled,key,revision,years]);
  const current=enabled && result?.key===key ? result : undefined;
  const loading=enabled && !demo && !!years && !current;
  function rate(item: Item) {
    if (demo) {
      if (item.record.year==='2027') return null;
      if(item.record.year==='2026' && item.record.subject==='reasoning' && item.id.endsWith('E12'))return 84;
      return 25+(item.no*17+Number(item.record.year))%63;
    }
    if(!hasMatchingAnswers(item.record,item.record.correctAnswers)) return null;
    const row=current?.rows.find(r=>r.year===item.record.year && r.subject===item.record.subject);
    if(!row || row.sample_count<=30 || !supportsCanonicalSnapshot(row))return null;
    const q=row.items.find(q=>q.question_id===item.id);
    return q && q.correct_answer===item.key ? 100*q.choice_counts[q.correct_answer-1]/row.sample_count : null;
  }
  return {rate,loading,failed:current?.failed??false,retry:()=>setRevision(n=>n+1)};
}
