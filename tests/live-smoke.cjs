'use strict';
// Local rendering and navigation only. No model requests, merchant visits or payments.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
const {createVoiceController}=require('../dist/voice/controller.cjs');

// Exercise the live workspace using a stand-in for the Tauri inbox. Intercept
// the final click so no real model requests, downloads or changes are made.
async function checkVoiceControls(browser,base,errors) {
  const desktop={getStatus:()=>({})};
  const voice=createVoiceController({readState:()=>({}),workspace:()=>({desktop})});
  const p=await browser.newPage();
  p.on('pageerror',e=>errors.push(e.message.slice(0,100)));
  try {
    await p.addInitScript(()=>{
      window.__TAURI__={core:{invoke:async name=>{
        if(name!=='take_workspace_request') return;
        const request=window.inbox;
        window.inbox=null;
        return request;
      }}};
      document.addEventListener('click',event=>{
        if(event.target.id!==window.expected)return;
        event.stopImmediatePropagation();
        event.preventDefault();
        window.clicks++;
      },true);
    });
    await p.goto(base+'/workspace.html');
    await p.waitForFunction(()=>typeof window.chibiReadRequest==='function');
    for(const [phrase,field,button] of [
      ['ask Gemini explain rainbows','ch-input','ch-send'],
      ['generate an image of a fern','im-prompt','im-go'],
      ['generate a video of a river','vd-prompt','vd-go'],
      ['generate a 3D model of a chair','s3d-prompt','s3d-gen'],
      ['browse example.org','br-url','br-go'],
      ['run task write a poem','ag-obj','ag-run'],
      ['search memories for teal','mm-q','mm-search'],
      ['preview downloads',null,'cp-org-plan'],
      ['undo canvas',null,'cv-undo'],
      ['refresh models',null,'mp-discover']
    ]) {
      let result=await voice.dispatch(phrase,[],'voice');
      if(result.awaitingConfirmation)result=await voice.dispatch('confirm action',[],'voice');
      assert.ok(result.workspace,phrase);
      const clicks=await p.evaluate(async({request,button})=>{
        window.clicks=0;
        window.expected=button;
        window.inbox=request;
        await window.chibiReadRequest();
        await window.chibiReadRequest();
        return window.clicks;
      },{request:result.workspace,button});
      assert.equal(clicks,1,phrase);
      if(field)assert.equal(await p.locator('#'+field).inputValue(),result.workspace.value);
    }
    console.log('Voice dispatch reached all ten workspace tabs exactly once.');
  } finally {await p.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:process.env.CHIBI_TEST_BROWSER||'chrome',headless:true,args:['--enable-unsafe-swiftshader']});
  const base='http://127.0.0.1:47230';
  const errors=[];
  try {
    const p=await browser.newPage({viewport:{width:1120,height:730}});
    p.on('pageerror',e=>errors.push(e.name+': '+e.message.slice(0,110)));
    await p.goto(base+'/workspace.html');
    for(const [tab,sel] of Object.entries({chat:'#ch-input',agents:'#ag-run',computer:'#cp-mon',browser:'#br-go',
      canvas:'#cv-save',image:'#im-go',video:'#vd-go',studio3d:'#s3d-view canvas',models:'#mp-primary',memory:'#mm-q'})){
      await p.locator('[data-tab="'+tab+'"]').click();
      await p.locator(sel).waitFor({timeout:12000});
      console.log('Rendered',tab);
      if(tab==='models')assert.equal(await p.locator('#ws-global-model option').evaluateAll(os=>os.every(o=>o.value.startsWith('gemini:'))),true);
    }
    await p.goto(base+'/settings.html');
    await p.locator('#characterId').waitFor();
    await p.waitForTimeout(450);
    console.log('Settings',await p.locator('#characterId').inputValue());
    await p.goto(base+'/overlay.html?native=1');
    assert.equal(await p.locator('#stopBtn').isHidden(),true);
    await p.route('**/api/companion/state',r=>r.fulfill({json:{ok:true,state:{listenEnabled:false,autoMediaReact:true,roamEnabled:false,setupComplete:true,characterId:'mochi',scale:.8}}}));
    await p.route('**/api/companion/**',r=>r.request().url().endsWith('/state')?r.fallback():r.fulfill({json:{ok:true}}));
    let music=false,beat=0;
    await p.route('**/api/companion/media',r=>r.fulfill({json:music?
      {ok:true,kind:'music',mediaKey:'fixture',danceStyle:'edm_hype',audio:{active:true,bpm:134,beatAge:50,beatSeq:++beat,energy:.7,bass:.8,mid:.4,treble:.5}}:
      {ok:true,kind:'none',audio:{active:false}}}));
    await p.goto(base+'/companion.html');
    await p.waitForFunction(()=>window.__kira?.state().chibiReady,null,{timeout:12000});
    assert.equal(await p.evaluate(()=>window.__kira.state().characterId),'mochi');
    music=true;
    await p.waitForFunction(()=>window.__kira.state().anim==='dance_music',null,{timeout:14000});
    music=false;
    await p.waitForFunction(()=>window.__kira.state().anim!=='dance_music',null,{timeout:7000});
    console.log('Mochi loaded and entered music animation.');
    await p.close();
    await checkVoiceControls(browser,base,errors);
  } finally {await browser.close();console.log('Browser errors',errors);}
  assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e.message.slice(0,430));process.exitCode=1;});
