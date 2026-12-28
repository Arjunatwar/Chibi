'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {setTimeout:delay}=require('node:timers/promises');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createVoiceController}=require('../dist/voice/controller.cjs');
const {createLiveBridge,parseLiveRequest}=require('../dist/voice/live.cjs');
const {createVoiceWork}=require('../dist/voice/work.cjs');
const {createWorkspaceDb}=require('../dist/workspace/db.cjs');
const {createDesktopService}=require('../dist/workspace/desktop.cjs');
const {registerWorkspaceRoutes}=require('../dist/workspace/index.cjs');
function host(vision){
  const state={listenEnabled:true,setupComplete:true,voiceEnabled:true,alwaysLive:true,scale:.8};
  const readState=()=>state,calls=[],input=[],toolReplies=[],out=[];
  const desktop={getStatus:()=>({}),track:()=>()=>{},runAction:async a=>{calls.push(a);return {ok:true};},
    listWindows:async()=>({ok:true,windows:[{proc:'CalculatorApp'},{proc:'Notepad'}]}),interrupt(){},emergencyStop(){}};
  const voice=createVoiceController({readState,writeState:patch=>Object.assign(state,patch),workspace:()=>({desktop}),recognizer:{dispose(){}}});
  let callbacks;
  const ai=class{live={connect:async params=>{
    callbacks=params.callbacks;
    assert.equal(params.config.realtimeInputConfig.automaticActivityDetection.disabled,true);
    assert.equal(params.config.tools[0].functionDeclarations[0].name,'chibi_action');
    return {sendRealtimeInput:x=>input.push(x),sendToolResponse:x=>toolReplies.push(x),close(){}};
  }}};
  const live=createLiveBridge({vision,readState,voice,enabled:()=>true,desktop:()=>desktop,getGeminiApiKey:()=>true,GoogleGenAI:ai});
  const ws=new EventEmitter();
  ws.readyState=1;ws.close=()=>{ws.readyState=3;ws.emit('close');};ws.send=m=>out.push(JSON.parse(m));
  const send=m=>ws.emit('message',JSON.stringify(m));
  async function connect(){
    live.attach(ws);await delay(10);
    callbacks?.onmessage({setupComplete:{}});
  }
  function request(text,command,id='one',loud=false){
    send({start:true,speakerActive:loud});send({audio:'AAAA'});send({end:true});
    callbacks.onmessage({serverContent:{inputTranscription:{text}},toolCall:{functionCalls:[{name:'chibi_action',args:{command},id}]}});
  }
  return {voice,state,calls,out,toolReplies,input,ws,live,connect,request,send,event:m=>callbacks.onmessage(m),disconnect:()=>callbacks.onclose({reason:'quota reached'})};
}
test('identity is local even when a model suggests another command',async t=>{
  const h=host();t.after(()=>h.live.stop());await h.connect();
  assert.equal((await h.voice.dispatch("What's your name?",[])).reply,"I'm Chibi.");
  h.request('Who are you?','open calculator');
  await delay(195);
  assert.equal(h.calls.length,0);assert.equal(h.out.at(-1).data.reply,"I'm Chibi.");
  assert.equal(h.out.at(-1).data.localReply,true);
});
test('only a connected, permitted Live session receives foreground JPEG frames',async t=>{
  let allowed=true,frames=0;
  const h=host({status:()=>({}),enabled:()=>allowed,frame:async()=>({image:'ZmFrZQ=='}),markSent:()=>frames++,stop(){allowed=false;}});
  t.after(()=>h.live.stop());await h.connect();await delay(180);
  assert.deepEqual(h.input,[{video:{data:'ZmFrZQ==',mimeType:'image/jpeg'}}]);
  assert.equal(frames,1);h.live.stop();assert.equal(allowed,false);
});
test('Gemini Live can move the character and perform a spoken action exactly once without a wake word',async t=>{
  const h=host();t.after(()=>h.live.stop());await h.connect();
  h.request('Open calculator.','open notepad');
  h.event({toolCall:{functionCalls:[{id:'one',name:'chibi_action',args:{command:'open paint'}}]}});
  await delay(190);
  assert.deepEqual(h.calls.map(x=>x.args.name),['calculator']);
  assert.equal(h.toolReplies.length,1);
  assert.equal(h.input[1].audio.mimeType,'audio/pcm;rate=16000');
  h.request('Move to the center then wave.','wave','two');
  await delay(190);
  const result=h.out.at(-1).data;
  assert.equal(result.sequence[0].moveTo,'center');assert.equal(result.sequence[1].animation,'wave');
  assert.ok(!result.workspace);
});
test('Live cannot grant consent, invent an app launch, or reuse a prior tool response',async t=>{
  const h=host();t.after(()=>h.live.stop());await h.connect();
  assert.equal(parseLiveRequest('confirm action','launch paint'),null);
  assert.equal(parseLiveRequest("don't open notepad",'open notepad'),null);
  h.request('Confirm payment.','confirm payment');
  await delay(185);
  h.request('Open calculator.','open calculator','loud',true);
  await delay(185);
  h.request('Could you get my drawing program ready?','open paint','rephrase');
  await delay(185);
  assert.equal(h.calls.length,0);
  assert.equal(h.out.at(-1).data.awaitingConfirmation,true);
  assert.equal(h.ws.readyState,3);
  assert.equal(h.voice.offlineOnly(),true);
  assert.equal((await h.voice.fromLive('confirm action',[])).privateTurn,true);
  assert.equal(h.calls.length,0);
});
test('manual stop disables startup, disconnect backs off, and incomplete audio is never replayed',async t=>{
  const h=host();t.after(()=>h.live.stop());await h.connect();
  h.send({start:true});h.send({audio:'AAAA'});h.disconnect();
  assert.ok(h.live.status().retryMs>110000);
  assert.equal(h.live.status().state,'offline');
  assert.equal(h.calls.length,0);
  await h.voice.dispatch('voice off',[]);
  assert.equal(h.state.alwaysLive,false);
  const off=await h.voice.dispatch('stop listening',[]);
  assert.ok(off.microphoneOff);assert.equal(h.state.listenEnabled,false);
});
test('multi-step control verifies an app before advancing and refuses mixed consequential actions',async()=>{
  const h=host();
  await h.voice.dispatch('open Calculator then open Notepad',[]);
  assert.deepEqual(h.calls.map(c=>c.args.name),['calculator','notepad']);
  await h.voice.dispatch('open calculator then press enter',[]);
  assert.equal(h.calls.length,2);
});
test('voice-only notes, memory, automatic spreadsheet export and cancellation run without editor UI',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chibi-direct-'));
  const app={get(){},post(){},put(){},delete(){},patch(){}};
  const ws=registerWorkspaceRoutes(app,{dataDir:dir,getGeminiApiKey:()=>''});
  t.after(()=>{ws.wsDb.db.close();fs.rmSync(dir,{recursive:true,force:true});});
  const work=createVoiceWork({workspace:()=>ws,downloads:path.join(dir,'downloads')});
  const run=(tab,action,value='')=>work.execute({tab,action,value},new AbortController().signal);
  await run('canvas','note','A small orchard');await run('canvas','note','An apricot');
  assert.match((await run('canvas','read')).reply,/orchard/);
  await run('canvas','undo');assert.doesNotMatch((await run('canvas','read')).reply,/apricot/);
  await run('canvas','redo');await run('canvas','connect');
  assert.match((await run('canvas','export')).reply,/json/);
  await run('memory','remember','orchard on hill');
  assert.match((await run('memory','search','orchard')).reply,/hill/);
  ws.agents.createAndPlanTask=async()=>({id:'test',status:'done',steps:[{toolName:'csv',status:'done',output:'"a","b"\r\n1,2'}],summary:'Source'});
  assert.equal((await run('agents','run','research a spreadsheet')).workStarted,true);
  await delay(60);
  const names=fs.readdirSync(path.join(dir,'downloads','Chibi'));
  assert.ok(names.some(n=>n.endsWith('.csv')));
  assert.match(work.poll().events[0].reply,/csv/);assert.equal(work.poll(1).events.length,0);
  ws.browser.browse=({signal})=>new Promise((ok,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted'))));
  await run('browser','browse','example.org');await delay(30);ws.desktop.interrupt();await delay(20);
  assert.equal(work.busy(),false);assert.equal(work.poll(1).events.length,0);
});
