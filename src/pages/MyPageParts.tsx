import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { GradingResult, Subject } from '../App';
import { getExamTypeLabel } from '../utils/examType';
import {
  comparisonLabels, compareRounds, dateLabel, fieldsFor, gradingYears, recordId, subjectLabel, subjects, timeOf, yearLabel,
  type Item, type MyPageModel, type CompareType,
} from '../utils/myPageModel';

export const formLabel = (r: GradingResult) => getExamTypeLabel(r.year,r.examType);
export const roundLabel = (r: GradingResult) => `${r.round}회독 ${formLabel(r)}`;
export type OpenResult = (group: GradingResult[], event: React.MouseEvent<HTMLButtonElement>, item?:Item)=>void;
export const linkClass='mp-link';

export function Row({ title, subtitle, detail, tail, onClick, expanded }: {
  title:string; subtitle?:string; detail?:string; tail?:string;
  onClick:(event:React.MouseEvent<HTMLButtonElement>)=>void; expanded?:boolean;
}) {
  return <button type="button" onClick={onClick} className="mp-row" aria-expanded={expanded}>
    <span><strong>{title}</strong>{subtitle && <small>{subtitle}</small>}{detail && <small className="mp-rate">{detail}</small>}</span>
    <span className="mp-tail">{tail} <span aria-hidden="true">{expanded?'⌃':'›'}</span></span>
  </button>;
}
export function Card({title,action,children}:{title:string;action?:ReactNode;children:ReactNode}) {
  return <section className="mp-card">
    <div className="mp-between mp-heading"><h2>{title}</h2>{action}</div>
    {children}
  </section>;
}
export function Bar({percentage}:{percentage:number}) {
  return <div className="mp-track" aria-hidden="true"><div style={{width:`${percentage}%`}} /></div>;
}
export function Options<T extends string>({options,selected,choose,className=''}:{
  options:readonly (readonly [T,string])[];selected:T;choose:(value:T)=>void;className?:string;
}) {
  return <div className={`mp-options ${className}`}>{options.map(([key,label])=>
    <button className={`mp-option ${key}`} type="button" key={key} aria-pressed={selected===key}
      onClick={()=>choose(key)}>{label}</button>
  )}</div>;
}
export function Pick<T extends string>({label,items,value,onChange}:{
  label:string;items:readonly (readonly [T,string])[];value:T;onChange:(value:T)=>void;
}) {
  return <select aria-label={label} value={value} onChange={event=>onChange(event.target.value as T)}>
    {items.map(([key,title])=><option key={key} value={key}>{title}</option>)}
  </select>;
}

function Comparison({attempts,model,openResult,selection,onSelection}: {
  attempts:GradingResult[];model:MyPageModel;openResult:OpenResult;selection:RoundSelection;
  onSelection:(patch:Partial<RoundSelection>)=>void;
}) {
  const before=attempts.slice(0,-1).find(record=>recordId(record)===selection.before)??attempts.at(-2)!;
  const afterCandidates=attempts.slice(attempts.indexOf(before)+1);
  const after=afterCandidates.find(record=>recordId(record)===selection.after)??attempts.at(-1)!;
  const prev=model.questions.get(recordId(before));
  const next=model.questions.get(recordId(after));
  const items=compareRounds(prev??[],next??[]);
  const difference=after.correct-before.correct;
  const percentage=items.denominator?Math.round(items.rows.fixed.length/items.denominator*100):null;
  return <section className="mp-compare">
    <h3>회독별 비교</h3>
    <div className="mp-selects">
      <Pick label="이전 회독" items={attempts.slice(0,-1).map(r=>[recordId(r),roundLabel(r)])}
        value={recordId(before)} onChange={before=>onSelection({before,bucket:null})} />
      <Pick label="이후 회독" items={afterCandidates.map(r=>[recordId(r),roundLabel(r)])}
        value={recordId(after)} onChange={after=>onSelection({after,bucket:null})} />
    </div>
    <div className="mp-between mp-compare-score"><strong>정답 수 {before.correct}/{before.total} → {after.correct}/{after.total}</strong>
      {prev && next && !items.excluded && prev.length===next.length && <strong>{difference>0?'+':''}{difference}문항</strong>}</div>
    {!prev || !next ? <p className="mp-muted">이 두 회독의 문항별 답안을 비교할 수 없어요.</p> : <>
      <div className="mp-improvement">
        <div className="mp-between"><h3>오답 개선율</h3>{percentage!==null && <strong>{percentage}%</strong>}</div>
        {percentage===null ? <p className="mp-muted">{items.excludedWrong?'비교할 수 있는 이전 오답이 없어요.':'이전 회독에 틀린 문항이 없어요.'}</p> : <>
          <Bar percentage={percentage}/>
          <p>이전 오답 {items.denominator}문항 중 {items.rows.fixed.length}문항을 다시 맞혔어요.</p>
          <p className="mp-muted">다시 틀림 {items.rows.repeat.length}문항 · 이번 미응답 {items.skipped}문항</p>
        </>}
        {items.excluded>0 && <p className="mp-muted">비교에서 {items.excluded}문항을 제외했어요. 이전 오답 {items.excludedWrong}문항이 포함돼요.</p>}
      </div>
      <div className="mp-rows">{(Object.keys(comparisonLabels) as CompareType[]).map(key=><div key={key}>
        <Row title={comparisonLabels[key]} tail={String(items.rows[key].length)} expanded={selection.bucket===key}
          onClick={()=>onSelection({bucket:selection.bucket===key?null:key})}/>
        {selection.bucket===key && (items.rows[key].length?items.rows[key].map(({before,after})=>
          <div key={before.id} className="mp-pair">
            {[before,after].map((item,i)=><button key={i} className={linkClass} type="button"
              onClick={e=>openResult([item.record],e,item)}>{roundLabel(item.record)} {item.no}번 · {{correct:'정답',wrong:'오답',blank:'미응답'}[item.status]}</button>)}
          </div>):<p className="mp-muted">해당 문항이 없어요.</p>)}
      </div>)}</div>
    </>}
  </section>;
}
export type RoundSelection = {cell:string;before:string;after:string;bucket:CompareType|null;filter:'all'|'missing'};
export const initialRoundSelection: RoundSelection = {cell:'',before:'',after:'',bucket:null,filter:'all'};

export function Rounds({model,full,selection,setSelection,openResult,demo}:{
  model:MyPageModel;full:boolean;selection:RoundSelection;setSelection:(patch:Partial<RoundSelection>)=>void;
  openResult:OpenResult;demo:boolean;
}) {
  const years=full?gradingYears:[...new Set(model.records.map(r=>r.year))].slice(0,3);
  const visible=full && selection.filter==='missing'?years.filter(year=>subjects.some(s=>!model.cohorts.has(year+':'+s))):years;
  const progress=<div className="mp-progress">{subjects.map(subject=>{
    const count=gradingYears.filter(year=>model.cohorts.has(year+':'+subject)).length;
    return <div key={subject} className={subject}><div className="mp-between"><strong>{subjectLabel[subject]}</strong><b>{count}/{gradingYears.length}</b></div>
      <Bar percentage={100*count/gradingYears.length}/></div>;
  })}</div>;
  return <>
    {progress}
    {full && <Options options={[['all','전체'],['missing','미채점 과목 있음']]} selected={selection.filter}
      choose={filter=>setSelection({filter,cell:''})}/>}
    <table className="mp-rounds"><thead><tr><th scope="col">학년도</th>{subjects.map(s=><th scope="col" className={s} key={s}>{subjectLabel[s]}</th>)}</tr></thead>
      {visible.map(year=>{
        const open=subjects.find(s=>selection.cell===year+':'+s);
        const attempts=open?model.cohorts.get(year+':'+open)??[]:[];
        return <tbody key={year}><tr><th scope="row">{year}{demo && <small>예시</small>}</th>
          {subjects.map(s=>{
            const latest=model.cohorts.get(year+':'+s)?.at(-1);
            const label=latest?`${latest.round}회독`:'미채점';
            return <td key={s}><button type="button" className={`mp-cell ${s}`} aria-expanded={open===s}
              aria-label={`${yearLabel(year)} ${subjectLabel[s]} ${label}${open===s?' 접기':' 펼치기'}`}
              onClick={()=>setSelection({cell:open===s?'':year+':'+s,before:'',after:'',bucket:null})}>
              {latest&&<span className="mp-dots" aria-hidden="true">{[1,2,3].map(n=><i key={n} data-filled={n<=latest.round}/>)}</span>}
              <span>{label}</span></button></td>;
          })}
        </tr>
        {open && <tr><td colSpan={3} className={`mp-expansion ${open}`}>
          <h3>{yearLabel(year)} {subjectLabel[open]}</h3>
          {attempts.length?<>
            <div className="mp-rows">{[...attempts].reverse().map(record=><Row key={recordId(record)}
              title={roundLabel(record)} subtitle={`${dateLabel(record.timestamp)} · 응답 ${Object.values(record.userAnswers??{}).filter(Boolean).length}/${record.total} · 정답 ${record.correct}/${record.total}`}
              tail="결과 보기" onClick={e=>openResult([record],e)}/>)}</div>
            {attempts.length>1 && <Comparison model={model} attempts={attempts} openResult={openResult} selection={selection} onSelection={setSelection}/>}
          </>:<Link className={linkClass} to={`/past-exams?year=${year}&subject=${open}&type=odd`}>{yearLabel(year)} {subjectLabel[open]} 기출문제 보기 ›</Link>}
        </td></tr>}
        </tbody>;
      })}
    </table>
    <p className="mp-muted mp-caption">{demo?'예시 채점 기록 기준':'저장된 채점 기록 기준'}</p>
  </>;
}

export function Fields({model,openReview}: {model:MyPageModel;openReview:(subject:Subject,field:string)=>void}) {
  const [selected,setSelected]=useState<Subject|null>(null);
  const [expanded,setExpanded]=useState('');
  const [allVisible,setAllVisible]=useState(false);
  const subject=selected??(model.records.some(r=>r.subject==='verbal')?'verbal':'reasoning');
  const {all,ranked,years}=fieldsFor(model,subject);
  const top=ranked.length?ranked.slice(0,2):all;
  const other=all.filter(field=>!top.includes(field));
  return <Card title={ranked.length?'취약 분야 분석':'분야별 풀이 현황'}>
    <div className={subject}>
      <Options options={subjects.map(s=>[s,subjectLabel[s]])} selected={subject}
        choose={s=>{setSelected(s);setExpanded('');setAllVisible(false);}}/>
      <p className="mp-muted mp-caption">첫 풀이 기준 · {years}개년</p>
      {!all.length && <p className="mp-muted">이 과목의 첫 풀이 기록이 없어요.</p>}
      {(allVisible?[...top,...other]:top).map(field=><div key={field.name} className="mp-field">
        <button type="button" className="mp-field-button" aria-expanded={expanded===field.name}
          onClick={()=>setExpanded(expanded===field.name?'':field.name)}>
          <span className="mp-between"><strong>{field.name}</strong><span>{field.correct}/{field.total} <b>{Math.round(100*field.correct/field.total)}%</b> <span aria-hidden="true">{expanded===field.name?'⌃':'⌄'}</span></span></span>
          {field.blank>0 && <small>미응답 {field.blank}</small>}
          <Bar percentage={100*field.correct/field.total}/>
        </button>
        {expanded===field.name && <div className="mp-inset"><p>정답 {field.correct} · 오답 {field.wrong} · 미응답 {field.blank}</p>
          <button type="button" className={linkClass} onClick={()=>openReview(subject,field.name)}>첫 풀이 오답 보기 ›</button>
        </div>}
      </div>)}
      {other.length>0 && <button type="button" className={linkClass} aria-expanded={allVisible}
        onClick={()=>{setAllVisible(!allVisible);if(allVisible)setExpanded('');}}>{allVisible?'나머지 분야 접기 ⌃':'나머지 분야 보기 ⌄'}</button>}
    </div>
  </Card>;
}

export function Recent({groups,demo,action,openResult,all=false}:{
  groups:GradingResult[][];demo:boolean;action?:ReactNode;openResult:OpenResult;all?:boolean;
}) {
  return <Card title={all?'상세 기록':'최근 채점 기록'} action={action}><div className="mp-rows">
    {(all?groups:groups.slice(0,3)).map(group=><Row key={recordId(group[0])}
      title={`${demo?'예시 · ':''}${yearLabel(group[0].year)} ${formLabel(group[0])} · ${dateLabel(timeOf(group[0]))}`}
      subtitle={group.map(r=>`${subjectLabel[r.subject]} ${r.round}회독 ${r.correct}/${r.total}`).join(' · ')}
      onClick={event=>openResult(group,event)}/>)}
  </div></Card>;
}
