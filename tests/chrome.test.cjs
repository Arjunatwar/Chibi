'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseCommand}=require('../dist/voice/commands.cjs');
const {parseLiveRequest}=require('../dist/voice/live.cjs');
const {searchChrome}=require('../dist/voice/chrome.cjs');
const {windowWorker}=require('../dist/voice/vision.cjs');
const query='wireless headphones';
test('Chrome requests use the spoken words even when the model suggests a different action',()=>{
  for(const phrase of ['Open Chrome and search for wireless headphones.',
    'Open Google Chrome, then search for wireless headphones using the mouse and keyboard.',
    'Use my computer to open Chrome and search for wireless headphones']){
    const a=parseCommand(parseLiveRequest(phrase,'open another app'));
    assert.equal(a.name,'searchWeb');assert.deepEqual(a.args,{query,browser:'chrome'});
  }
  assert.equal(parseCommand('Open Chrome and search YouTube for jazz').name,'searchYouTube');
});
function fixture(alter){
  const calls=[],ctrl=new AbortController();
  const defaults={id:'bounds',field:'field',hwnd:'22'};
  let opened;
  const run=(q=query)=>searchChrome({query:q,signal:ctrl.signal,sleep:async()=>{},
    open:async token=>{assert.match(token,/^[a-f0-9]{24}$/);opened=token;},
    worker:{request:async r=>{
      assert.equal(r.query,q);assert.equal(r.token,opened);calls.push(r.step);
      if(r.step!=='locate')for(const k of Object.keys(defaults))assert.equal(r[k],defaults[k]);
      return alter?.(r.step,ctrl,calls)||{ok:true,...defaults};
    }},check:()=>ctrl.signal.throwIfAborted()});
  return {run,calls};
}
test('Chrome search checks the same tab and field and verifies after input',async()=>{
  const h=fixture((step,c,calls)=>step==='locate'&&calls.length===1?{ok:false,reason:'loading'}:null);
  const r=await h.run();assert.equal(r.verified,true);
  assert.deepEqual(h.calls,['locate','locate','click','type','submit','results']);
  assert.deepEqual(r.steps,['open','locate','click','type','submit','results']);
});
test('a changed field, covered click or cancelled request cannot silently retry input',async()=>{
  for(const [action,reason] of [['click','window_covered'],['click','hit_test'],['type','field_focus'],['submit','text_changed'],['results','focus_changed']]){
    const h=fixture(step=>step===action?{ok:false,reason}:null);
    const r=await h.run();assert.equal(r.verified,false);assert.equal(r.reason,reason);
    assert.equal(h.calls.at(-1),action);assert.equal(h.calls.filter(x=>x===action).length,1);
  }
  const h=fixture((step,ctrl)=>{if(step==='click')ctrl.abort();});
  await assert.rejects(h.run(),/abort/i);assert.deepEqual(h.calls,['locate','click']);
});
test('typed search cannot inject control keys or secrets',async()=>{
  for(const q of ['hello\nworld','password test','1'.repeat(16),'x'.repeat(241)]){
    const h=fixture();assert.equal((await h.run(q)).reason,'query');assert.deepEqual(h.calls,[]);
  }
});
test('Windows Chrome helper compiles without touching a window',{skip:process.platform!=='win32'},async t=>{
  const w=windowWorker();t.after(()=>w.dispose());assert.ok((await w.request({action:'chromeCheck'})).ok);
});
