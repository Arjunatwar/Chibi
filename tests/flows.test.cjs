'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {createVoiceController}=require('../dist/voice/controller.cjs');
const {createCheckout,hostOK,totalOnPage}=require('../dist/voice/checkout.cjs');
const {createRhythm}=require('../dist/voice/rhythm.cjs');
const {createWorkspaceDb}=require('../dist/workspace/db.cjs');
const {createStudioService,meshObj}=require('../dist/workspace/studios.cjs');
const {createDesktopService}=require('../dist/workspace/desktop.cjs');

test('wake and confirmation are bounded, single-use and cannot cross input channels',async()=>{
  const calls=[];
  let phrase='Chibi', settings={listenEnabled:true};
  const recognizer={recognize:async()=>({mode:'command',confidence:.95,first:.9,text:phrase}),dispose(){}};
  const desktop={getStatus:()=>({}),runAction:async a=>{calls.push(a);return {ok:true};},interrupt:()=>{}};
  const voice=createVoiceController({readState:()=>settings,recognizer,workspace:()=>({desktop}),speakerActive:()=>false,
    log:()=>{},wakeLine:()=>'Listening',getGeminiApiKey:()=>assert.fail(),native:async n=>{calls.push(n);return {ok:true};}});
  assert.equal((await voice.hear({})).wakeOnly,true);
  phrase='open calculator';
  await voice.hear({followUpActive:true});
  assert.equal(calls[0].action,'app.launch');
  await voice.hear({followUpActive:true});
  assert.equal(calls.length,1);
  phrase='Chibi press enter';
  assert.ok((await voice.hear({})).awaitingConfirmation);
  await voice.dispatch('confirm action',[]);
  assert.equal(calls.length,1);
  await voice.hear({});
  phrase='confirm action';
  await voice.hear({followUpActive:true});
  assert.equal(calls[1],'pressKey');
  await voice.hear({followUpActive:true});
  assert.equal(calls.length,2);
  settings.listenEnabled=false;
  phrase='Chibi open calculator';
  assert.ok((await voice.hear({})).empty);
});
test('isolated checkout, price changes and one-use confirmations on intercepted local fixtures', {timeout:45000},async()=>{
  const {chromium}=require('playwright-core');
  const b=await chromium.launch({channel:process.env.CHIBI_TEST_BROWSER||'chrome',headless:true});
  try {
    const context=await b.newContext();
    await context.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<title>Test shop</title><button onclick="this.textContent=\'Added to cart\'">Add to Cart</button><div id="total">Order total: ₹500</div><button onclick="document.title=\'payment-button-clicked\'">Pay Now</button>'}));
    const c=createCheckout({openBrowser:async()=>context,cityLookup:async()=>'',dataDir:'.'});
    const ask=async t=>(await c.handle(t,'voice',new AbortController().signal))?.reply;
    assert.match(await ask('book movie tickets'),/city/i);
    assert.match(await ask('Mumbai'),/where should I book/i);
    assert.match(await ask('BookMyShow'),/movie/);
    assert.match(await ask('sample film'),/showtime/);
    assert.match(await ask('tomorrow at six, two seats'),/sample film/);
    await ask('cancel');
    assert.match(await ask('add headphones to cart on Amazon'),/Review amazon/);
    const page=context.pages().at(-1);
    assert.match(await ask('add to cart'),/confirm cart/);
    assert.match(await ask('confirm cart'),/site confirms/);
    assert.match(await ask('pay now'),/₹500/);
    await page.locator('#total').evaluate(e=>e.textContent='Order total: ₹600');
    assert.match(await ask('confirm payment'),/changed/);
    assert.equal(await page.title(),'Test shop');
    assert.match(await ask('pay now'),/₹600/);
    assert.match(await ask('confirm payment'),/requested/);
    assert.equal(await page.title(),'payment-button-clicked');
    assert.match(await ask('confirm payment'),/Start a shopping/);
    assert.equal(hostOK('https://amazon.in.fake.invalid','amazon.in'),false);
    assert.equal(totalOnPage('Total: ₹30\nTotal: ₹60'),'');
    assert.equal(totalOnPage('Subtotal: ₹30'),'');
    assert.equal(totalOnPage('Order total: ₹45.99\n'),'₹45.99');
    assert.equal(totalOnPage('Order total: ₹30 + tax'),'');
  } finally {await b.close();}
});
test('Gemini-only studios validate meshes, poll persisted job IDs, deduplicate and save outputs',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'chibi_studio_'));
  const db=createWorkspaceDb(dir);
  try {
    let requests=0;
    t.mock.method(global,'fetch',async(url,opt)=>{
      assert.ok(url.startsWith('https://generativelanguage.googleapis.com/v1beta/interactions'));
      assert.equal(opt.headers['x-goog-api-key'],'unit-test');
      assert.ok(!url.includes('unit-test'));
      requests++;
      return Response.json(requests===1?{id:'task_77',status:'in_progress'}:{status:'completed',steps:[{type:'model_output',content:[{type:'video',mime_type:'video/mp4',data:Buffer.from('unit-test').toString('base64')}]}]});
    });
    const models={getSecret:()=> 'unit-test',normalizeApiError:(p,m,e)=>e,generate:async()=>({ok:true,text:'{"vertices":[[0,0,0],[1,0,0],[0,1,0]],"faces":[[0,1,2]]}'})};
    const service=createStudioService(db,models);
    assert.equal((await service.generateVideo({providerId:'other',prompt:'A'})).ok,false);
    const submit=await service.generateVideo({prompt:'A'});
    assert.equal(submit.status,'queued');
    const [a,b]=await Promise.all([service.pollJob(submit.jobId),service.pollJob(submit.jobId)]);
    assert.equal(requests,2);assert.equal(a.outputUrl,b.outputUrl);assert.equal(a.status,'done');
    assert.ok(service.resolveMediaFile(path.basename(a.outputUrl)));
    assert.ok(!service.resolveMediaFile('../data.mp4'));
    const m=await service.generate3D({prompt:'triangle'});
    assert.match(m.outputUrl,/\.obj$/);
    assert.throws(()=>meshObj('{"vertices":[],"faces":[]}'));
  } finally {db.db.close();fs.rmSync(dir,{recursive:true,force:true});}
});
test('desk cancellation stops all tracked work, permission guards survive force and target lookup',async()=>{
  const calls=[];
  const desktop=createDesktopService({audit(){}},{dataDir:'.',getWindowsState:async()=>({ok:true,windows:[{title:'notes',hwnd:35}]}),
    executeDesktopTool:async(tool,args)=>{calls.push({tool,args});return {ok:true,result:{image_base64:'YWJj'}};}});
  assert.equal((await desktop.runAction({action:'screen.read'})).ok,false);
  assert.equal((await desktop.runAction({action:'window.close'})).needsConfirmation,true);
  desktop.setPermissions({screen:true,targetWindow:'bad'});
  assert.equal((await desktop.captureScreen()).ok,false);
  assert.equal(calls.length,0);
  desktop.setPermissions({targetWindow:'35'});
  await desktop.captureScreen();assert.equal(calls[0].args.hwnd,35);
  desktop.setPermissions({sharingPaused:true});
  await desktop.captureScreen({force:true});assert.equal(calls.length,1);
  const ctrls=[new AbortController(),new AbortController()];
  ctrls.forEach(c=>desktop.track(c));
  desktop.emergencyStop();
  assert.ok(ctrls.every(c=>c.signal.aborted));
});
test('screen questions deduplicate exact frames and invalidate on pause and change of target',async()=>{
  let requests=0;
  const models={generate:async q=>{assert.equal(q.task,'vision');requests++;return {ok:true,text:'Window'};}};
  const desktop=createDesktopService({audit(){}},{dataDir:'.',executeDesktopTool:async()=>({ok:true,result:{image_base64:'ZWZnaA=='}})});
  assert.equal((await desktop.analyzeScreen(models)).ok,false);
  desktop.setPermissions({screen:true});
  assert.equal((await desktop.analyzeScreen(models)).text,'Window');
  assert.equal((await desktop.analyzeScreen(models)).cached,true);
  assert.equal(requests,1);
  desktop.setPermissions({sharingPaused:true});
  assert.equal((await desktop.analyzeScreen(models)).ok,false);
  desktop.setPermissions({sharingPaused:false});
  await desktop.analyzeScreen(models);
  assert.equal(requests,2);
  desktop.setPermissions({targetWindow:'missing'});
  assert.equal((await desktop.analyzeScreen(models)).ok,false);
});
test('Notepad saves only after approval and verifies the new document name',async t=>{
  const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'chibi-note-'));
  t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));
  let file;
  const desktop=createDesktopService({audit(){}},{dataDir,launchNote:p=>file=p,getWindowsState:async()=>({ok:true,windows:[{title:path.basename(file)+' - Notepad'}]})});
  const voice=createVoiceController({workspace:()=>({desktop}),readState:()=>({}),recognizer:{dispose(){}}});
  const r=await voice.dispatch('open notepad and write a sample note');
  assert.equal(r.awaitingConfirmation,true);
  assert.equal(file,undefined);
  assert.match((await voice.dispatch('confirm action')).reply,/Opened Chibi/);
  assert.equal(fs.readFileSync(file,'utf8'),'a sample note');
  assert.equal(path.dirname(file),path.join(dataDir,'workspace','Notes'));
});
test('CSV export checks dimensions and escapes potential spreadsheet formulas',()=>{
  const {asCsv}=require('../dist/workspace/agents.cjs');
  assert.equal(asCsv('[["A","B"],["=FOO","quoted, cell"]]'),'"A","B"\r\n"\'=FOO","quoted, cell"');
  assert.throws(()=>asCsv('[["A","B"],[1]]'));
});
test('an echoed or free-form yes cannot authorize a pending purchase',async()=>{
  let clicks=0,echo=false,mode='command',text='Chibi confirm payment';
  const checkout={busy:()=>true,handle:async q=>{if(q==='confirm payment')clicks++;return {ok:true};}};
  const voice=createVoiceController({readState:()=>({listenEnabled:true}),workspace:()=>null,checkout,
    recognizer:{recognize:async()=>({mode,confidence:.99,first:.99,text})},speakerActive:()=>echo,log(){}});
  await voice.hear({speakerEcho:true});
  mode='free';await voice.hear({});
  assert.equal(clicks,0);
  mode='command';await voice.hear({});
  assert.equal(clicks,1);
});
test('loopback rhythm requires repeated regular onsets and expires after silence',()=>{
  const rhythm=createRhythm();
  for(let i=1;i<9;i++)rhythm.sample({active:true,beat:true,bass:.4},500*i);
  assert.equal(rhythm.musical(4100),true);
  assert.equal(rhythm.musical(8500),false);
});
