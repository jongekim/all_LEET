import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { GradingResult, Subject } from '../App';
import { useAuth } from '../contexts/AuthContext';
import { useBookmarks, useMyPageNotes, useReviewRates } from '../hooks/useMyPageData';
import { DdayText } from '../components/DdayText';
import { PageBackButton } from '../components/PageBackButton';
import { exampleBookmarks, exampleHistory, exampleNotes } from '../utils/myPageExample';
import {
  buildMyPage, buildReview, gradingYears, recentFirst, recordId, reviewLabel, subjectLabel, subjects, yearLabel,
  type Bookmark, type Item, type MyPageModel, type ReviewItem, type ReviewKind,
} from '../utils/myPageModel';
import { Card, Fields, Options, Pick, Recent, Rounds, Row, formLabel, initialRoundSelection, linkClass, roundLabel, type OpenResult, type RoundSelection } from './MyPageParts';
import { ResultPage } from './ResultPage';
import { MY_PAGE_PATHS } from '../utils/appRoutes';
import '../styles/my-page.css';

type MyPath = typeof MY_PAGE_PATHS[number];
type ReviewOptions = {kind:ReviewKind;subject:Subject|'';year:string;order:'latest'|'rate'|'repeat';field:string;baseline:boolean;limit:number;open:string};
const initialReview: ReviewOptions = {kind:'wrong',subject:'',year:'',order:'latest',field:'',baseline:false,limit:20,open:''};
const statusLabel = {correct:'정답',wrong:'오답',blank:'미응답'};
const reviewKinds = Object.entries(reviewLabel) as [ReviewKind,string][];
type NavState = { mp?:boolean; step?:number; sample?:number; records?:string[]; focus?:{subject:Subject;no:number} };
type HistoryProps = { history:GradingResult[]; loading:boolean; error:string|null; retry:()=>void;
  onUpdateAnswers:(expected:GradingResult,answers:Record<number,number>)=>Promise<GradingResult> };

function RateText(rate:number|null, item:Item) {
  if (rate===null) return '공개 정답률 —';
  const rounded=Math.round(rate);
  const display=rounded===80 && rate<80?'80% 미만':rounded===40 && rate<40?'40% 미만':`${rounded}%`;
  const tag=item.status==='wrong' && rate>=80?' · 우선 복습'
    :rate<40 && item.status!=='blank'?` · 고난도 ${statusLabel[item.status]}`:'';
  return `공개 정답률 ${display}${tag}`;
}
function Review({options,change,list,demo,failed,reload,openResult,openHistory}:{
  options:ReviewOptions;change:(options:Partial<ReviewOptions>)=>void;list:ReviewItem[];demo:boolean;
  failed:boolean;reload:()=>void;openResult:OpenResult;openHistory:()=>void;
}) {
  const filtered=list.filter(({item})=>
    (!options.subject||item.record.subject===options.subject) &&
    (!options.year||item.record.year===options.year) && (!options.field||item.field===options.field));
  const byRate=options.order==='rate';
  const rates=useReviewRates([...new Set(filtered.map(r=>r.item.record.year))].sort().join(','),byRate,demo);
  const withRate=filtered.map(row=>({...row,rate:byRate?rates.rate(row.item):null}));
  if(byRate && !rates.loading)withRate.sort((a,b)=>(b.rate??-1)-(a.rate??-1)||recentFirst(a.item,b.item));
  if(options.order==='repeat')withRate.sort((a,b)=>b.wrongs-a.wrongs||recentFirst(a.item,b.item));
  const hasRate=withRate.some(r=>r.rate!==null);
  const orderItems: [ReviewOptions['order'],string][]=[['latest','최신순'],['rate','정답률 높은순']];
  if(!options.baseline && (options.kind==='repeat'||options.kind==='wrong'))orderItems.push(['repeat','반복 오답순']);
  const filter=(patch:Partial<ReviewOptions>)=>change({...patch,limit:20,open:''});
  return <section className="mp-card mp-review">
    <Options className="mp-review-tabs" options={reviewKinds} selected={options.kind} choose={kind=>filter({kind,
      baseline:options.baseline&&kind==='wrong',
      order:options.order==='repeat'&&kind!=='repeat'&&kind!=='wrong'?'latest':options.order,
    })}/>
    <div className="mp-selects">
      <Pick label="과목 필터" items={[['','모든 과목'],...subjects.map(s=>[s,subjectLabel[s]] as const)]}
        value={options.subject} onChange={subject=>filter({subject,field:subject===options.subject?options.field:''})}/>
      <Pick label="학년도 필터" items={[['','전체 학년도'],...gradingYears.map(y=>[y,yearLabel(y)] as const)]}
        value={options.year} onChange={year=>filter({year})}/>
    </div>
    {options.field && <button type="button" className="mp-option" onClick={()=>filter({field:''})}>{options.field} ×</button>}
    {options.baseline && <div className="mp-banner mp-between"><strong>첫 풀이 기준</strong><button type="button" className={linkClass} onClick={()=>filter({baseline:false})}>현재 오답으로 전환</button></div>}
    <div className="mp-between mp-review-order"><span className="mp-muted" role="status">{reviewLabel[options.kind]} {failed?'—':`${filtered.length}문항`}</span>
      <Pick label="오답노트 정렬" items={orderItems} value={options.order} onChange={order=>filter({order})}/></div>
    {byRate && withRate.length>0 && <p className="mp-muted" role="status">{rates.loading?'공개 정답률을 불러오고 있어요.':
      hasRate?`all LEET 채점 기록 기준 · 반복 풀이 포함${demo?' · 예시 수치':''}`:'공개 정답률이 없어 최신순으로 표시합니다.'}</p>}
    {byRate && rates.failed && <button className={linkClass} type="button" onClick={rates.retry}>공개 정답률 다시 불러오기</button>}
    {failed ? <div className="mp-empty"><p>{options.kind==='notes'?'메모를':'다시 볼 문항을'} 불러오지 못했어요.</p>
      <button type="button" className={linkClass} onClick={reload}>다시 불러오기</button></div> :
      withRate.length ? <div className="mp-rows">{withRate.slice(0,options.limit).map(({item,latest,notes,wrongs,attempts,rate})=>{
        const multi=options.kind==='notes'&&notes.length>1;
        const key=item.id;
        return <div key={key}><Row title={`${demo?'예시 · ':''}${yearLabel(item.record.year)} ${subjectLabel[item.record.subject]} · ${formLabel(item.record)} ${item.no}번`}
          subtitle={[item.field,`${item.record.round}회독`,
            options.kind==='repeat'||options.order==='repeat'?`${attempts}회 중 ${wrongs}회 오답`:'',
            options.kind==='stars'?statusLabel[item.status]:'',options.baseline&&latest?.status==='correct'?'최근 정답':'',
          ].filter(Boolean).join(' · ')}
          detail={byRate&&!rates.loading?RateText(rate,item):undefined}
          tail={multi?`${notes.length}개 메모`:undefined} expanded={multi?options.open===key:undefined}
          onClick={event=>multi?change({open:options.open===key?'':key}):openResult([item.record],event,item)}/>
          {multi&&options.open===key&&<div className="mp-inset">{notes.map(note=>
            <button key={recordId(note.record)} type="button" className={linkClass} onClick={e=>openResult([note.record],e,note)}>{roundLabel(note.record)} {note.no}번</button>)}</div>}
        </div>;
      })}</div>:<div className="mp-empty">
        <p>{options.year||options.subject||options.field?'조건에 맞는 문항이 없어요.':options.kind==='stars'?'채점 결과에서 다시 볼 문항에 별표를 붙여 보세요.':options.kind==='wrong'?'현재 오답이 없어요.':'해당하는 문항이 없어요.'}</p>
        {(options.year||options.subject||options.field)?<button type="button" className={linkClass} onClick={()=>filter({year:'',subject:'',field:''})}>필터 초기화</button>
          :options.kind==='stars'&&<button type="button" className={linkClass} onClick={openHistory}>최근 기록 보기</button>}</div>}
    {withRate.length>options.limit && <button type="button" className="mp-option" onClick={()=>change({limit:options.limit+20})}>더 보기</button>}
  </section>;
}

function Summary({model,demo,counts,history,rounds,review,notesError,starsStatus,retryNotes,retryStars,showExample,empty,enterDemo,openResult,state,changeRounds}:{
  model:MyPageModel; demo:boolean; counts:Record<ReviewKind,ReviewItem[]>;
  history:()=>void;rounds:()=>void;review:(kind:ReviewKind,subject?:Subject,field?:string)=>void;
  notesError:boolean;starsStatus:'loading'|'failed'|'ready';retryNotes:()=>void;retryStars:()=>void;
  showExample:boolean;empty:boolean;enterDemo:(event:React.MouseEvent<HTMLButtonElement>)=>void;openResult:OpenResult;state:RoundSelection;changeRounds:(change:Partial<RoundSelection>)=>void;
}) {
  return <>
    {demo ? <section className="mp-banner" aria-label="예시 기록 안내"><h2>예시 데이터로 미리보기 중</h2>
      <p>2026학년도 추리논증의 ‘2회독’을 눌러 보세요.</p>
      {empty&&<div className="mp-actions">
        <Link to="/" className="mp-primary">첫 기출 채점하기</Link>
        <Link to="/past-exams" className={linkClass}>기출문제 보기 ›</Link>
      </div>}</section> : <div className="mp-between mp-greeting"><MyName/><strong><DdayText/></strong></div>}
    {demo&&<h2 className="mp-stats-title">예시 학습 현황</h2>}
    <section aria-label={demo?'예시 학습 현황':'학습 현황'} className="mp-stats">
      <button type="button" onClick={rounds}><span>기출 풀이</span><strong>{new Set(model.records.map(r=>r.year)).size}개년</strong></button>
      <button type="button" onClick={history}><span>채점 횟수</span><strong>{model.groups.length}회</strong></button>
      <button type="button" onClick={()=>review('wrong')}><span>현재 오답</span><strong>{model.omitted.size===model.records.length?'—':`${counts.wrong.length}문항`}</strong></button>
    </section>
    {showExample&&<section className="mp-banner mp-between" aria-label="예시 보기 안내">
      <div><strong>내 기록 · 채점 {model.groups.length}회</strong>
        <p>{[...model.cohorts.values()].some(items=>items.filter(r=>model.questions.has(recordId(r))).length>1)
          ?'회독 숫자를 눌러 오답 개선율을 확인해 보세요.':'같은 기출을 다시 풀면 어떤 문제가 달라졌는지 볼 수 있어요.'}</p></div>
      <button type="button" className={linkClass} aria-label="예시로 보기" onClick={enterDemo}>예시로 보기 ›</button>
    </section>}
    <div className="mp-grid">
      <Card title={demo?'기출 회독 현황 · 예시':'기출 회독 현황'} action={<button className={linkClass} type="button" onClick={rounds} aria-label="기출 회독 현황 전체보기">전체보기 ›</button>}>
        <Rounds model={model} full={false} selection={state} setSelection={changeRounds} openResult={openResult} demo={demo}/>
      </Card>
      <Card title={demo?'오답노트 · 예시':'오답노트'}><div className="mp-rows">{reviewKinds.map(([kind,title])=>{
        const retry=kind==='notes'&&notesError?retryNotes:kind==='stars'&&starsStatus==='failed'?retryStars:null;
        return <Row key={kind} title={title} tail={retry?'다시 불러오기':kind==='stars'&&starsStatus==='loading'?'—':`${counts[kind].length}문항`}
          onClick={retry??(()=>review(kind))}/>;
      })}</div></Card>
      <Fields model={model} openReview={(subject,field)=>review('wrong',subject,field)}/>
      <Recent groups={model.groups} demo={demo} openResult={openResult}
        action={<button className={linkClass} type="button" onClick={history} aria-label="최근 채점 기록 전체보기">전체보기 ›</button>}/>
    </div>
  </>;
}

function MyName(){
  const {currentUser}=useAuth();
  const name=currentUser?.user_metadata?.name;
  return <strong>{typeof name==='string'&&name.trim()?name+'님':currentUser?.email||'내 기록'}</strong>;
}

export function MyPage({history,loading,error,retry,onUpdateAnswers}:HistoryProps) {
  const {currentUser}=useAuth();
  const location=useLocation();
  const navigate=useNavigate();
  const owner=currentUser?.id??'';
  const state=(location.state??{}) as NavState;
  const path=location.pathname as MyPath;
  const personal=useMemo(()=>buildMyPage(history),[history]);
  const example=useMemo(()=>buildMyPage(exampleHistory),[]);
  const count=personal.groups.length;
  const [trial,setTrial]=useState<{id:number;origin:number}|null>(null);
  const [trialStars,setTrialStars]=useState(exampleBookmarks);
  const [zeroStars,setZeroStars]=useState(exampleBookmarks);
  const [live,setLive]=useState('');
  const nextTrial=useRef(0);
  const visitedTrial=useRef<number|null>(null);
  const focusStore=useRef(new Map<string,{scroll:number;index:number}>());
  const root=useRef<HTMLDivElement>(null);
  const zero=!loading&&!error&&count===0;
  const demo=zero || (!loading&&!error&&count<3&&!!trial&&state.sample===trial.id);
  const [personalRounds,setPersonalRounds]=useState(initialRoundSelection);
  const [trialRounds,setTrialRounds]=useState(initialRoundSelection);
  const [personalReview,setPersonalReview]=useState(initialReview);
  const [trialReview,setTrialReview]=useState(initialReview);
  const [summaryKey,newSummary]=useState(0);
  const myBookmarks=useBookmarks(owner,!loading&&!error&&count>0);
  const myNotes=useMyPageNotes(owner,!!owner&&!demo&&!loading&&!error&&count>0&&path!=='/mypage/result',location.key);
  const trialMarks=zero?zeroStars:trialStars;
  const setTrialMarks=zero?setZeroStars:setTrialStars;
  const marks=demo?trialMarks:myBookmarks.items;
  const notes=demo?exampleNotes:myNotes.items;
  const model=demo?example:personal;
  const roundsState=demo?trialRounds:personalRounds;
  const reviewState=demo?trialReview:personalReview;
  const list=useMemo(()=>buildReview(model,notes,marks,reviewState.baseline),[model,notes,marks,reviewState.baseline]);
  const roundsPatch=(patch:Partial<RoundSelection>)=>(demo?setTrialRounds:setPersonalRounds)(s=>({...s,...patch}));
  const reviewPatch=(patch:Partial<ReviewOptions>)=>(demo?setTrialReview:setPersonalReview)(s=>({...s,...patch}));

  const expired=!demo&&state.sample!==undefined;
  const direct=path!=='/mypage'&&!state.mp;
  useLayoutEffect(()=>{
    const saved=focusStore.current.get(location.key);
    const buttons=[...(root.current?.querySelectorAll<HTMLButtonElement>('button')??[])].filter(button=>button.offsetParent!==null);
    if(saved) {
      const target=buttons[saved.index]??buttons.at(-1)??root.current?.querySelector<HTMLElement>('h1');
      target?.focus({preventScroll:true});
      window.scrollTo(0,saved.scroll);
    } else if(path!=='/mypage/result') {
      window.scrollTo(0,0);
      root.current?.querySelector<HTMLElement>('h1')?.focus({preventScroll:true});
    }
  },[location.key,path]);
  useEffect(()=>{
    if(!trial)return;
    if(state.sample===trial.id && count<3) {
      visitedTrial.current=trial.id;
      return;
    }
    // The route may commit after the click's state update. End only a trial
    // that was actually entered, including when returning via browser history.
    if(visitedTrial.current!==trial.id)return;
    visitedTrial.current=null;
    const ticket=requestAnimationFrame(()=>{
      setTrial(previous=>previous?.id===trial.id?null:previous);
      setLive('내 기록으로 돌아왔습니다.');
    });
    return ()=>cancelAnimationFrame(ticket);
  },[state.sample,count,trial]);

  function go(url:MyPath,extra:NavState={},event?:React.MouseEvent<HTMLButtonElement>) {
    const buttons=[...(root.current?.querySelectorAll<HTMLButtonElement>('button')??[])].filter(button=>button.offsetParent!==null);
    focusStore.current.set(location.key,{scroll:window.scrollY,index:buttons.indexOf(event?.currentTarget??document.activeElement as HTMLButtonElement)});
    navigate(url,{state:{mp:true,step:(state.step??0)+1,sample:demo&&!zero?trial?.id:undefined,...extra}});
  }
  function startDemo(event?: React.MouseEvent<HTMLButtonElement>) {
    const id=++nextTrial.current;
    setTrial({id,origin:state.step??0});
    setTrialStars(exampleBookmarks());setTrialRounds(initialRoundSelection);setTrialReview(initialReview);
    newSummary(n=>n+1);
    setLive('예시 기록을 보고 있습니다.');
    go('/mypage',{sample:id},event);
  }
  function exitDemo() {
    if(!trial)return;
    setLive('내 기록으로 돌아왔습니다.');
    navigate(trial.origin-(state.step??1));
  }
  const back=()=>state.step?navigate(-1):navigate(path==='/mypage'?'/':'/mypage');
  const openResult: OpenResult=(group,event,item)=>go('/mypage/result',{records:group.map(recordId),
    focus:item?{subject:item.record.subject,no:item.no}:undefined},event);
  const openHistory=()=>demo?go('/mypage/records'):navigate('/history');
  const openReview=(kind:ReviewKind,subject?:Subject,field?:string)=>{
    (demo?setTrialReview:setPersonalReview)({...initialReview,kind,subject:subject??'',field:field??'',baseline:!!field});
    go('/mypage/review');
  };
  const toggleExample=useCallback(async (bookmark:Bookmark)=>{
    setTrialMarks(previous=>previous.some(b=>b.question_id===bookmark.question_id)
      ? previous.filter(b=>b.question_id!==bookmark.question_id):[...previous,bookmark]);
  },[setTrialMarks]);
  if ((!loading&&!error&&(expired||direct)) || !MY_PAGE_PATHS.includes(path))return <Navigate to="/mypage" replace/>;
  const optionalExit=demo&&!zero&&trial?<button type="button" className={linkClass} aria-label="내 기록으로" onClick={exitDemo}>내 기록으로 ›</button>:null;
  const result=path==='/mypage/result' ? (state.records??[]).flatMap(id=>{
    const record=model.records.find(r=>recordId(r)===id);
    return record?[record]:[];
  }):[];
  const pageTitle=path==='/mypage/rounds'?'기출 회독 현황':path==='/mypage/review'?'오답노트':path==='/mypage/records'?'채점 기록':'마이페이지';
  return <div className="mypage" ref={root}>
    <p className="mp-sr" role="status">{live}</p>
    {loading||error||path!=='/mypage/result'?<header className="mp-header"><div className="mp-container mp-between">
      <div className="mp-title"><h1 tabIndex={-1}>{loading||error?'마이페이지':pageTitle}</h1>
        {demo&&path!=='/mypage'&&<span className="mp-tag">예시</span>}</div>
      <div className="mp-actions">{optionalExit}<PageBackButton onClick={back}/></div>
    </div></header>:null}
    {loading || error ? <main className="mp-container"><section className="mp-card mp-empty" role={error?'alert':'status'}>
      <p>{error?'채점 기록을 불러오지 못했어요.':'채점 기록을 불러오고 있어요.'}</p>
      {error&&<button type="button" className="mp-primary" onClick={retry}>다시 불러오기</button>}
    </section></main> : <>
      <main className="mp-container mp-stack" hidden={path!=='/mypage'}>
        <Summary key={`${demo}:${summaryKey}`} model={model} demo={demo} counts={list} history={openHistory} rounds={()=>go('/mypage/rounds')}
          review={openReview} state={roundsState} changeRounds={roundsPatch} empty={zero}
          openResult={openResult} showExample={!demo&&count<3} enterDemo={startDemo}
          notesError={!demo&&myNotes.error} retryNotes={myNotes.retry}
          starsStatus={demo?'ready':myBookmarks.error?'failed':myBookmarks.loading?'loading':'ready'} retryStars={()=>void myBookmarks.retry()}/>
      </main>
      {path==='/mypage/rounds' && <main className="mp-container mp-detail"><section className="mp-card">
        <Rounds model={model} full selection={roundsState} setSelection={roundsPatch} openResult={openResult} demo={demo}/>
      </section></main>}
      {path==='/mypage/review' && <main className="mp-container mp-detail mp-stack">
        {!demo&&model.omitted.size>0&&<p className="mp-banner">일부 기록은 문항별 분석에서 제외했어요. ({model.omitted.size}건)</p>}
        <Review list={list[reviewState.kind]} options={reviewState} change={reviewPatch} demo={demo} openHistory={openHistory}
          failed={!demo&&(reviewState.kind==='notes'&&myNotes.error||reviewState.kind==='stars'&&myBookmarks.error)}
          reload={reviewState.kind==='notes'?myNotes.retry:()=>void myBookmarks.retry()} openResult={openResult}/>
      </main>}
      {path==='/mypage/records' && <main className="mp-container mp-detail"><Recent groups={model.groups} demo={demo} openResult={openResult} all/></main>}
      {path==='/mypage/result' && (result.length?<ResultPage key={location.key} onUpdateAnswers={onUpdateAnswers}
        myPage={{results:result,demo,target:state.focus,onBack:back,exit:optionalExit,onHistory:openHistory,
          bookmarks:demo?{items:trialMarks,loading:false,error:false,saveError:false,pending:null,retry:async()=>{},toggle:toggleExample}:myBookmarks}}/>
        :<Navigate to="/mypage" replace/>)}
    </>}
  </div>;
}
