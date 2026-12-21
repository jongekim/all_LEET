import { expect,test,type Page } from '@playwright/test';
import { exampleHistory, exampleNotes } from '../src/utils/myPageExample';
import type { GradingResult } from '../src/App';
import type { Bookmark } from '../src/utils/myPageModel';
import statistics from './fixtures/question-statistics-v2.json';

async function fixture(page:Page,baseURL:string|undefined,initial:GradingResult[],fault=false) {
  const id='00000000-0000-4000-8000-000000000001';
  const records=structuredClone(initial);
  const bookmarks:Bookmark[]=[];
  const writes:string[]=[];
  const stats:string[]=[];
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(({id})=>localStorage.setItem('sb-jkxxtyaanyhmjbdtybkp-auth-token', JSON.stringify({
    access_token:'mypage-token',refresh_token:'test-refresh',token_type:'bearer',expires_at:Math.floor(Date.now()/1000)+3600,
    user:{id,email:'my@example.test',user_metadata:{name:'지민'},app_metadata:{},aud:'authenticated'},
  })),{id});
  await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url()), path=url.pathname;
    if(url.origin===new URL(baseURL!).origin)return route.continue();
    if(!url.hostname.endsWith('.supabase.co'))return route.fulfill({body:''});
    if(path.includes('/rpc/current_user_is_admin'))return route.fulfill({json:false});
    if(path.includes('/make-server-cd835c22/history/')) {
      expect(req.headers().authorization).toBe('Bearer mypage-token');
      if(req.method()==='POST'){
        writes.push('history');
        const record=req.postDataJSON() as GradingResult;
        const saved={...record,round:records.filter(r=>r.year===record.year&&r.subject===record.subject).length+1};
        records.push(saved);
        return route.fulfill({json:{success:true,data:saved}});
      }
      if(req.method()==='DELETE'){
        writes.push('history-delete');
        const removed=records.findIndex(record=>record.timestamp===Number(path.split('/').at(-1)));
        if(removed>=0)records.splice(removed,1);
        return route.fulfill({json:{success:true,data:{}}});
      }
      if(fault)return route.fulfill({status:503,json:{error:'test failure'}});
      return route.fulfill({json:{success:true,data:records}});
    }
    if(path.includes('/make-server-cd835c22/mock-history/'))return route.fulfill({json:{success:true,data:[]}});
    if(path.endsWith('/grading_bookmarks')){
      if(req.method()==='POST'){writes.push('bookmark');bookmarks.push(req.postDataJSON() as Bookmark);}
      if(req.method()==='DELETE'){writes.push('bookmark-delete');bookmarks.splice(0);}
      return route.fulfill({json:bookmarks});
    }
    if(path.endsWith('/grading_notes')){
      if(req.method()!=='GET') writes.push('note');
      return route.fulfill({json:exampleNotes});
    }
    if(path.endsWith('/question_statistics_snapshots_v2')){
      stats.push(path);
      return route.fulfill({json:statistics.filter(row=>row.year==='2026')});
    }
    return route.fulfill({json:[]});
  });
  return {records,writes,stats,errors};
}
const grouped=[...exampleHistory.slice(2,4)];
const matching=[...exampleHistory.slice(0,4)];
const button=(page:Page,name:string|RegExp)=>page.getByRole('button',{name,exact:typeof name==='string'});
async function noOverflow(page:Page) {
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
}

test('0회 예시와 실제 첫 채점 후 1회',async({page,baseURL})=>{
  await page.setViewportSize({width:320,height:870});
  const state=await fixture(page,baseURL,[]);
  await page.goto('/mypage');
  await expect(page.getByText('예시 데이터로 미리보기 중',{exact:true})).toBeVisible();
  await expect(page.getByRole('region',{name:'예시 학습 현황'})).toContainText('9회');
  await button(page,/2026학년도 추리논증 2회독 펼치기/).click();
  await expect(page.getByText('47%',{exact:true})).toBeVisible();
  await button(page,/또 틀린 문항/).click();
  await button(page,/1회독 홀수형 11번 · 오답/).click();
  await expect(page.locator('[data-result-answers="reasoning"] [data-question-number="11"]')).toBeFocused();
  await expect(button(page,'답안 수정')).toHaveCount(0);
  await button(page,'11번 문항 메모').click();
  await expect(page.getByText('예시 메모',{exact:true})).toBeVisible();
  await button(page,'닫기').last().click();
  await button(page,'추리논증 다시 볼 문항 선택').click();
  await button(page,'11번 다시 볼 문항').click();
  await expect(button(page,'11번 다시 볼 문항')).toHaveAttribute('aria-pressed','true');
  await button(page,'돌아가기').click();
  await expect(page.getByText('예시 데이터로 미리보기 중',{exact:true})).toBeVisible();
  expect(state.writes).toEqual([]);
  expect(state.stats).toEqual([]);
  await noOverflow(page);
  await page.getByRole('link',{name:'첫 기출 채점하기'}).click();
  await expect(page).toHaveURL('/');
  const q=page.locator('input').filter({visible:true}).first();
  await q.fill('2');
  await page.getByRole('button',{name:'채점하기',exact:true}).click();
  await expect.poll(()=>state.records.length).toBe(1);
  await page.goto('/mypage');
  await expect(page.getByText('내 기록 · 채점 1회')).toBeVisible();
  await noOverflow(page);
  expect(state.errors).toEqual([]);
});

test('1회 두 과목을 묶어서 계산하고 예시 별표를 내 기록에 저장하지 않는다',async({page,baseURL})=>{
  const state=await fixture(page,baseURL,grouped);
  await page.goto('/');
  await page.getByRole('link',{name:'마이페이지 열기'}).click();
  await expect(page.getByText('내 기록 · 채점 1회')).toBeVisible();
  const saved=page.getByRole('button',{name:/★ 다시 볼 문항 0문항/});
  await expect(saved).toBeVisible();
  await button(page,'예시로 보기').click();
  await expect(page.getByText('예시 데이터로 미리보기 중',{exact:true})).toBeVisible();
  await button(page,/전체 오답 \d+문항/).click();
  await page.getByRole('combobox',{name:'오답노트 정렬'}).selectOption('rate');
  await expect(page.getByText(/예시 수치/)).toBeVisible();
  await page.locator('.mp-review .mp-row').first().click();
  const demoMark=page.getByRole('button',{name:/다시 볼 문항 선택$/});
  await demoMark.click();
  const question=page.getByRole('button',{name:/^\d+번 다시 볼 문항$/}).first();
  const before=await question.getAttribute('aria-pressed');
  await question.click();
  await expect(question).toHaveAttribute('aria-pressed',before==='true'?'false':'true');
  await button(page,'내 기록으로').click();
  await expect(page.getByText('내 기록 · 채점 1회')).toBeVisible();
  await expect(saved).toBeVisible();
  await expect(button(page,'예시로 보기')).toBeFocused();
  expect(state.writes).toEqual([]);
  expect(state.stats).toEqual([]);
  expect(state.errors).toEqual([]);
});

for(const [label, records, same] of [
  ['같은 기출',matching,true],['다른 학년도',[...grouped,exampleHistory[8]],false],
] as const) test(`2회 ${label}에서 내 기록과 예시 전환`,async({page,baseURL})=>{
  const state=await fixture(page,baseURL,[...records]);
  await page.goto('/mypage');
  await expect(page.getByText('내 기록 · 채점 2회')).toBeVisible();
  await expect(page.getByText(same?'회독 숫자를 눌러 오답 개선율을 확인해 보세요.':'같은 기출을 다시 풀면 어떤 문제가 달라졌는지 볼 수 있어요.')).toBeVisible();
  await button(page,/2026학년도 추리논증 \d회독 펼치기/).click();
  await expect(page.getByRole('heading',{name:'오답 개선율'})).toHaveCount(same?1:0);
  await button(page,'예시로 보기').click();
  await expect(page.getByText('예시 데이터로 미리보기 중',{exact:true})).toBeVisible();
  await page.goBack();
  await expect(page.getByText('내 기록 · 채점 2회')).toBeVisible();
  expect(state.errors).toEqual([]);
});

test('3회 이상이라면 예시 없이 내 기록을 표시하고 문항별 정렬은 요청한 뒤 조회한다',async({page,baseURL})=>{
  const state=await fixture(page,baseURL,[...matching,exampleHistory[8]]);
  await page.setViewportSize({width:1280,height:900});
  await page.goto('/mypage');
  await expect(page.getByRole('region',{name:'학습 현황'})).toContainText('3회');
  await expect(button(page,'예시로 보기')).toHaveCount(0);
  expect(state.stats).toEqual([]);
  await button(page,/전체 오답 \d+문항/).click();
  await page.getByRole('combobox',{name:'학년도 필터'}).selectOption('2026');
  await page.getByRole('combobox',{name:'오답노트 정렬'}).selectOption('rate');
  await expect.poll(()=>state.stats.length).toBeGreaterThan(0);
  await expect(page.getByText(/all LEET 채점 기록 기준/)).toBeVisible();
  await page.locator('.mp-review .mp-row').first().click();
  await expect(button(page,'답안 수정')).toBeVisible();
  await page.getByRole('button',{name:/다시 볼 문항 선택$/}).click();
  await page.getByRole('button',{name:/^\d+번 다시 볼 문항$/}).first().click();
  await expect.poll(()=>state.writes).toEqual(['bookmark']);
  await button(page,'돌아가기').click();
  await expect(page.getByRole('combobox',{name:'오답노트 정렬'})).toHaveValue('rate');
  await noOverflow(page);
  expect(state.errors).toEqual([]);
});

test('공식 이력을 불러오지 못하면 예시로 전환하지 않는다',async({page,baseURL})=>{
  await fixture(page,baseURL,[],true);
  await page.goto('/mypage');
  await expect(page.getByText('채점 기록을 불러오지 못했어요.')).toBeVisible();
  await expect(page.getByText('예시 데이터로 미리보기 중',{exact:true})).toHaveCount(0);
});

test('2회에서 세 번째 기록 저장 후 예시를 숨기고, 삭제 후 2회에서 다시 표시한다',async({page,baseURL})=>{
  await page.setViewportSize({width:390,height:870});
  const state=await fixture(page,baseURL,matching);
  await page.goto('/mypage');
  await expect(page.getByText('내 기록 · 채점 2회')).toBeVisible();
  await button(page,'돌아가기').click();
  await page.getByRole('spinbutton',{name:'언어이해 1번 답안',exact:true}).fill('3');
  await button(page,'채점하기').click();
  await expect.poll(()=>state.writes).toContain('history');
  await page.goto('/mypage');
  await expect(page.getByRole('region',{name:'학습 현황'})).toContainText('3회');
  await expect(button(page,'예시로 보기')).toHaveCount(0);
  await page.goto('/history');
  page.once('dialog',dialog=>dialog.accept());
  await button(page,'삭제').first().click();
  await expect.poll(()=>state.writes).toContain('history-delete');
  await page.goto('/mypage');
  await expect(page.getByText('내 기록 · 채점 2회')).toBeVisible();
  await expect(button(page,'예시로 보기')).toBeVisible();
  await noOverflow(page);
});
