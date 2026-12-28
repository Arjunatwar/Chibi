'use strict';
// Opt-in integration check. Uses Windows synthesized speech and the same /live socket as the companion.
// Running this test opens a real Chrome tab and searches Google. No purchases or clicks on results.
const {speak}=require('./voice.test.cjs');
const {setTimeout:delay}=require('node:timers/promises');
const root='http://127.0.0.1:47230/api/companion/';
const get=async path=>(await fetch(root+path,{signal:AbortSignal.timeout(5000)})).json();
const set=async voiceMode=>(await fetch(root+'state',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({voiceMode})})).json();
async function check(){
  if(process.env.CHIBI_REAL_CHROME!=='1')throw Error('Opt in with CHIBI_REAL_CHROME=1 to run this real search.');
  const phrase='Open Chrome and search for wireless headphones';
  const pcm=Buffer.from(speak(phrase),'base64').subarray(44);
  const {state}=await get('state'),info=await get('live');
  if(!state.voiceMode||!state.screenSharing||!state.computerControl||info.localOnly||info.work.active.length||info.state!=='connected')
    throw Error('Wait for an idle Voice session with screen sharing and control enabled.');
  let ws,resume=false,report=null;
  try{
    // Release the single-session slot. Keep sharing and control preferences untouched.
    await set(false);resume=true;await delay(2500);
    if((await get('live')).state!=='off')throw Error('Voice still busy');
    await set(true);resume=false;
    ws=new WebSocket('ws://127.0.0.1:47230/live');
    const reply=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('No action returned')),35000);
      const finish=r=>{clearTimeout(timer);resolve(r);};
      ws.onerror=()=>finish(null);
      ws.onclose=()=>finish(null);
      ws.onmessage=async e=>{
        const m=JSON.parse(e.data);
        if(m.type==='error')return finish(null);
        if(m.status==='connected'){
          console.log('Spoken request:',phrase);
          ws.send(JSON.stringify({start:true}));
          for(let i=0;i<pcm.length;i+=2048){
            if(ws.readyState!==1)return;
            ws.send(JSON.stringify({audio:pcm.subarray(i,i+2048).toString('base64')}));
            await delay(64);
          }
          if(ws.readyState===1)ws.send(JSON.stringify({end:true}));
        }
        if(m.type==='result')finish(m.data);
      };
    });
    if(!reply)throw Error('No voice result from Chibi');
    report={wirelessHeadphones:/wireless headphones/i.test(reply.transcript||''),verified:!!reply.searchVerified,
      steps:reply.searchSteps||[],reason:reply.searchReason||'',failed:!!reply.actionFailed,confirmation:!!reply.awaitingConfirmation,
      legacyShortcut:reply.reply==='Opening the search results.'};
    console.log(report);
    if(!report.verified||!report.wirelessHeadphones||!['click','type','submit','results'].every(s=>report.steps.includes(s)))throw Error('Physical Chrome search not verified');
  }finally{
    ws?.close();
    if(resume)await set(true);
  }
}
if(require.main===module)check().catch(e=>{console.error(e.message);process.exitCode=1;});
