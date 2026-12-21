import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const a='00000000-0000-4000-8000-000000000001';
const b='00000000-0000-4000-8000-000000000002';
async function main() {
  const db=new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth; create schema private;
      create table auth.users(id uuid primary key, deleted_at timestamptz);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      create function private.user_data_active_actor() returns boolean language sql stable as $$select current_setting('test.active',true)='yes'$$;
      grant usage on schema auth,private to authenticated;
      create table public.kv_store_cd835c22(key text primary key,value jsonb);`);
    await db.exec(await readFile(new URL('../supabase/migrations/20261221000100_grading_bookmarks.sql',import.meta.url),'utf8'));
    await db.query('insert into auth.users(id) values($1),($2)',[a,b]);
    const first={year:'2026',subject:'reasoning',timestamp:1,total:40};
    const second={...first,timestamp:2};
    const sample=(records:object[])=>db.query('insert into public.kv_store_cd835c22 values($1,$2) on conflict(key) do update set value=excluded.value',['history:'+a,JSON.stringify(records)]);
    const role=async(id:string,active='yes')=>{
      await db.exec('reset role; set role authenticated');
      await db.query("select set_config('request.jwt.claim.sub',$1,false),set_config('test.active',$2,false)",[id,active]);
    };
    const insert=(owner=a,ts=1,key='2026:reasoning:E12')=>db.query("insert into public.grading_bookmarks values($1,'2026','reasoning',$3,$2) on conflict do nothing",[owner,ts,key]);
    const list=()=>db.query('select * from public.grading_bookmarks');
    await sample([first,second]);
    await db.exec('set role anon');
    await assert.rejects(list(),/permission denied/);
    await role(a);
    await assert.rejects(insert(b),/INVALID_OWNER/);
    await assert.rejects(insert(a,3),/MISSING_GRADING_RECORD/);
    await assert.rejects(insert(a,1,'2026:reasoning:E99'),/INVALID_QUESTION/);
    await assert.rejects(insert(a,1,'2025:reasoning:E12'),/INVALID_QUESTION/);
    await insert();
    await insert();
    assert.equal((await list()).rows.length,1);
    await role(b);
    assert.equal((await list()).rows.length,0);
    await db.exec('delete from public.grading_bookmarks');
    await role(a,'no');
    assert.equal((await list()).rows.length,0);
    await assert.rejects(insert(),/INVALID_OWNER/);
    await db.exec('reset role');
    await sample([second]);
    await role(a);
    assert.equal((await list()).rows.length,1);
    await db.exec('reset role');
    await sample([]);
    await sample([second]);
    await role(a);
    assert.equal((await list()).rows.length,0);
    await insert(a,2);
    await db.exec('reset role');
    await db.query('update auth.users set deleted_at=now() where id=$1',[a]);
    assert.equal((await list()).rows.length,0);
    console.log('Grading bookmarks SQL: owner policies, active user, history validation, deduplication and deletion passed.');
  } finally {await db.close();}
}
void main().catch(error=>{console.error(error);process.exitCode=1;});
