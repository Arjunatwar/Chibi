'use strict';
// Local rendering and navigation only. No model requests, merchant visits or payments.
const {chromium}=require('playwright-core');
const assert=require('node:assert/strict');
// Isolated microphone and Live transport. No real audio or commands leave this page.
async function checkHandsFree(browser,base,errors){
  const p=await browser.newPage();
  const messages=[];
  let connections=0;
  p.on('pageerror',e=>errors.push(e.message.slice(0,100)));
  try{
    await p.addInitScript(()=>{
      window.nativeCalls=[];
      window.__TAURI__={core:{invoke:async(cmd)=>{window.nativeCalls.push(cmd);return null;}}};
      navigator.mediaDevices.getUserMedia=async()=>{
        const ctx=new AudioContext({sampleRate:16000});
        const dest=ctx.createMediaStreamDestination();
        window.speechSample=async()=>{
          await ctx.resume();
          const tone=ctx.createOscillator(),level=ctx.createGain();
          level.gain.value=.18;tone.connect(level).connect(dest);
          tone.start();tone.stop(ctx.currentTime+.44);
        };
        return dest.stream;
      };
    });
    const state={setupComplete:true,alwaysLive:true,listenEnabled:true,voiceEnabled:false,autoMediaReact:false,roamEnabled:false,characterId:'mochi'};
    await p.route('**/api/companion/**',r=>r.fulfill({json:{ok:true,state,alwaysLive:true,localOnly:false}}));
    await p.routeWebSocket('**/live',ws=>{
      connections++;
      ws.onMessage(payload=>{
        const message=JSON.parse(payload);
        messages.push(Object.keys(message)[0]);
        if(message.end){
          ws.send(JSON.stringify({type:'result',data:{reply:'Okay!',ok:true,animation:'wave'}}));
          ws.send(JSON.stringify({type:'turnComplete'}));
        }
      });
      ws.send(JSON.stringify({type:'status',status:'connected'}));
    });
    await p.goto(base+'/companion.html');
    await p.waitForFunction(()=>window.speechSample&&window.__kira.state().chibiReady&&document.querySelector('#kc-live')?.dataset.ready==='true',null,{timeout:15000});
    await p.waitForTimeout(500);
    assert.equal(messages.length,0,'Idle silence should stay local');
    await p.mouse.click(780,500);
    await p.evaluate(()=>window.speechSample());
    await p.waitForFunction(()=>window.__kira.state().anim==='wave',null,{timeout:7500});
    assert.equal(messages.filter(x=>x==='start').length,1);
    assert.equal(messages.filter(x=>x==='end').length,1);
    assert.ok(messages.includes('audio'));
    assert.equal(connections,1);
    assert.equal(await p.evaluate(()=>window.nativeCalls.includes('open_workspace')),false);
    console.log('One local audio burst, one Live action, no workspace window.');
  }catch(err){
    console.log('Audio events',messages.join(' '),'animation',await p.evaluate(()=>window.__kira?.state()?.anim));
    throw err;
  }finally{await p.close();}
}
(async()=>{
  const browser=await chromium.launch({channel:process.env.CHIBI_TEST_BROWSER||'chrome',headless:true,args:['--enable-unsafe-swiftshader','--autoplay-policy=no-user-gesture-required']});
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
    const options=await browser.newPage({viewport:{width:820,height:640}});
    try{
      const data={voiceMode:false,screenSharing:false,computerControl:false,autoStart:true,characterId:'mochi',scale:.72};
      await options.route('**/api/**',route=>{
        if(route.request().method()==='POST')Object.assign(data,route.request().postDataJSON());
        return route.fulfill({json:{ok:true,hasApiKey:true,state:data}});
      });
      await options.goto(base+'/settings.html');
      await options.waitForSelector('#autoStart:checked');
      assert.equal(await options.locator('#computerControl').isDisabled(),true);
      for(const key of ['voiceMode','screenSharing','computerControl']){
        await options.locator('#'+key).check();
        await options.waitForFunction(k=>document.getElementById(k).checked,key);
      }
      await options.waitForTimeout(300);
      assert.ok(data.voiceMode&&data.screenSharing&&data.computerControl);
      assert.doesNotMatch(await options.locator('body').innerText(),/wake word|gemini live/i);
      assert.ok(await options.evaluate(()=>document.querySelector('summary').getBoundingClientRect().bottom<innerHeight));
      if(process.env.CHIBI_TEST_PREVIEW)await options.screenshot({path:process.env.CHIBI_TEST_PREVIEW});
      await options.locator('#voiceMode').uncheck();await options.waitForTimeout(150);
      assert.equal(data.voiceMode,false);
      console.log('Settings permissions and compact layout verified on local fixtures.');
    }finally{await options.close();}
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
    await checkHandsFree(browser,base,errors);
  } finally {await browser.close();console.log('Browser errors',errors);}
  assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e.message.slice(0,430));process.exitCode=1;});
