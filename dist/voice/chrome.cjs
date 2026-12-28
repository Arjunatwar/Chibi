'use strict';
const {existsSync}=require('node:fs');
const {join}=require('node:path');
const {randomBytes}=require('node:crypto');
const {spawn}=require('node:child_process');
const {redactSecrets}=require('../workspace/db.cjs');

function launch(token){
  const exe=[process.env.PROGRAMFILES,process.env['PROGRAMFILES(X86)'],process.env.LOCALAPPDATA]
    .filter(Boolean).map(p=>join(p,'Google','Chrome','Application','chrome.exe')).find(p=>existsSync(p));
  if(!exe)return Promise.reject(Error('missing'));
  // Only a random fragment goes on the URL. The actual query must arrive through the keyboard.
  return new Promise((resolve,reject)=>{
    const child=spawn(exe,['--new-tab','https://www.google.com/?hl=en#chibi-'+token],{detached:true,stdio:'ignore'});
    child.once('error',()=>reject(Error('launch')));
    child.once('spawn',()=>{child.unref();resolve();});
  });
}
async function searchChrome({query,worker,check,signal,sleep,open=launch}){
  const steps=[];
  const fail=reason=>({verified:false,steps,reason});
  if(!query||query.length>240||/[\p{Cc}\p{Cf}]|(?:\d[ -]?){12}|(?:password|api key|passcode|private key|otp)\b/iu.test(query)||redactSecrets(query)!==query)return fail('query');
  check();
  const token=randomBytes(12).toString('hex');
  let id,hwnd,field;
  try{await open(token);}catch{return fail('launch');}
  steps.push('open');
  for(const step of ['locate','click','type','submit','results']){
    const readOnly=step==='locate'||step==='results';
    const until=Date.now()+(readOnly?11000:0);
    let result;
    do{
      check();
      result=await worker.request({action:'chromeSearch',step,query,token,id,hwnd,field});
      check();
      if(result.ok)break;
      if(!readOnly||!['loading','page','other_window','no_window','search_field','unavailable','results_pending'].includes(result.reason))break;
      await sleep(300,undefined,{signal});
    }while(Date.now()<until);
    if(!result.ok)return fail(result.reason);
    if(step==='locate'){
      ({id,hwnd,field}=result);
      if(!id||!hwnd||!field)return fail('field');
    }
    steps.push(step);
    if(step!=='results')await sleep(step==='submit'?650:220,undefined,{signal});
  }
  return {verified:true,steps};
}
module.exports={searchChrome};
