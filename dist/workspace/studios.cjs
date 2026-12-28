'use strict';
const fs = require('node:fs');
const path = require('node:path');
const api = 'https://generativelanguage.googleapis.com/v1beta/';
const STUDIO_CAPABILITIES = {
  image:{gemini:{provider:'gemini',model:'gemini-nano-banana-3',aspectRatios:['1:1','16:9','9:16','4:3','3:4'],sizes:['1K','2K','4K'],imageToImage:true}},
  video:{gemini:{provider:'gemini',model:'gemini-omni-1.2-flash',aspectRatios:['16:9','9:16'],resolutions:['720p','1080p'],firstLastFrame:true,durations:[3,4,5,6,8,10,15]}}
};
function meshObj(text) {
  const obj=JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/g,''));
  const {vertices:v,faces:f}=obj;
  if (!Array.isArray(v) || v.length<3 || v.length>4096 || !Array.isArray(f) || !f.length || f.length>8192 ||
    !v.every(p=>Array.isArray(p) && p.length===3 && p.every(n=>Number.isFinite(n) && Math.abs(n)<10000)) ||
    !f.every(t=>Array.isArray(t) && t.length===3 && new Set(t).size===3 && t.every(n=>Number.isInteger(n) && n>=0 && n<v.length)))
    throw new Error('Gemini returned invalid mesh geometry. Try a simpler object.');
  return [...v.map(p=>'v '+p.join(' ')),...f.map(t=>'f '+t.map(n=>n+1).join(' '))].join('\n');
}
function createStudioService(wsDb,models,desktop) {
  const {db,wsDir,uid,safeJsonParse,audit,redactSecrets}=wsDb;
  const mediaDir=path.join(wsDir,'media');
  fs.mkdirSync(mediaDir,{recursive:true});
  const polling=new Map();
  const getKey=()=>models.getSecret('provider:gemini');
  function getCapabilities(){
    const configured=!!getKey();
    return {ok:true,image:[{...STUDIO_CAPABILITIES.image.gemini,configured}],video:[{...STUDIO_CAPABILITIES.video.gemini,configured}],
      '3d':[{provider:'gemini',displayName:'Gemini low-poly mesh',formats:['obj'],configured}]};
  }
  function job(r) {
    if (!r) return null;
    return {id:r.id,kind:r.kind,providerId:r.provider_id,modelId:r.model_id,projectId:r.project_id,prompt:r.prompt,
      params:safeJsonParse(r.params_json,{}),status:r.status,outputUrl:r.output_url,error:redactSecrets(r.error),
      createdAt:r.created_at,updatedAt:r.updated_at};
  }
  function getJob(id){return job(db.prepare('SELECT * FROM ws_media_jobs WHERE id=?').get(id));}
  function listJobs(kind='',limit=40){
    return db.prepare("SELECT * FROM ws_media_jobs WHERE (?='' OR kind=?) ORDER BY created_at DESC LIMIT ?")
      .all(kind,kind,Math.max(1,Math.min(200,Number(limit)||40))).map(job);
  }
  function update(id,status,{file='',error='',params}={}){
    const url=file?'/api/workspace/media/'+file:'';
    db.prepare('UPDATE ws_media_jobs SET status=?, output_path=?, output_url=?, error=?, params_json=COALESCE(?,params_json),updated_at=? WHERE id=?')
      .run(status,file?path.join(mediaDir,file):'',url,error,params?JSON.stringify(params):null,Date.now(),id);
    return {ok:status!=='failed',jobId:id,job:getJob(id),status,outputUrl:url,error,message:status==='done'?'Saved to your workspace.':'Job submitted to Gemini.'};
  }
  function save(id,ext,bytes){
    if (!bytes.length || bytes.length>80*1024*1024) throw new Error('Empty or oversized media output.');
    const file=uid('gen')+'.'+ext;
    fs.writeFileSync(path.join(mediaDir,file),bytes,{flag:'wx'});
    audit({actor:'studio',action:'studio.generate',target:id,outcome:'ok'});
    return update(id,'done',{file});
  }
  async function request(resource,body,signal){
    const response=await fetch(api+resource,{method:body?'POST':'GET',headers:{'x-goog-api-key':getKey(),'Content-Type':'application/json'},
      redirect:'error',body:body?JSON.stringify(body):undefined,signal});
    if (!response.ok) throw Object.assign(new Error('Gemini HTTP '+response.status),{status:response.status});
    return response.json();
  }
  function receive(j,data) {
    if (['cancelled','failed','incomplete'].includes(data.status) || data.error)
      return update(j.id,'failed',{error:'Gemini did not complete this job. Check your prompt, quota and access.'});
    const output=(data.steps||[]).filter(step=>step.type==='model_output').flatMap(step=>step.content||[])
      .find(p=>p.type===j.kind && p.data);
    if (output) {
      const ext={'video/mp4':'mp4','image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[output.mime_type];
      if (!ext || (ext==='mp4') !== (j.kind==='video')) throw new Error('Unexpected media format.');
      return save(j.id,ext,Buffer.from(output.data,'base64'));
    }
    if (['in_progress','queued'].includes(data.status) && /^[a-zA-Z0-9_-]{1,512}$/.test(data.id))
      return update(j.id,'queued',{params:{...j.params,interactionId:data.id}});
    return update(j.id,'failed',{error:'Gemini returned no usable media.'});
  }
  async function generate(kind,input={}) {
    const {providerId='gemini',modelId,projectId='',references=[],cameraMove='',durationSec=5,resolution}=input;
    const prompt=String(input.prompt||'').trim();
    const cap=STUDIO_CAPABILITIES[kind]?.gemini;
    if (providerId!=='gemini' || (modelId && modelId!==cap?.model)) return {ok:false,error:'Only the configured Gemini model is allowed.'};
    if (!getKey()) return {ok:false,error:'No API key configured for Gemini. Add it in Settings.'};
    if (!prompt || prompt.length>8000) return {ok:false,error:'Enter a prompt of up to 8,000 characters.'};
    if (desktop?.getStatus().emergencyStopped) return {ok:false,error:'Control is stopped.'};
    if (!Array.isArray(references) || references.length>(kind==='video'?2:1) ||
      references.some(r=>!/^image\/(png|jpeg|webp)$/.test(r?.mime_type) || typeof r.data!=='string' || !r.data || r.data.length>3800000))
      return {ok:false,error:'Choose a smaller JPG, PNG or WebP reference.'};
    const ratio=input.aspectRatio || cap?.aspectRatios[0];
    if (cap && !cap.aspectRatios.includes(ratio)) return {ok:false,error:'Unsupported aspect ratio.'};
    const params={aspectRatio:ratio,resolution,durationSec,cameraMove,referenceCount:references.length};
    const id=uid('job'), now=Date.now();
    db.prepare("INSERT INTO ws_media_jobs(id,kind,provider_id,model_id,project_id,prompt,params_json,status,output_path,output_url,error,created_at,updated_at) VALUES (?,?,?,?,?,?,?,'running','','','',?,?)")
      .run(id,kind,'gemini',cap?.model || 'gemini-mesh',projectId,prompt,JSON.stringify(params),now,now);
    const ctrl=new AbortController(), release=desktop?.track(ctrl);
    const signal=AbortSignal.any([ctrl.signal,AbortSignal.timeout(180000)]);
    try {
      if (kind==='3d') {
        const src=references[0];
        const out=await models.generate({task:'coding',temperature:.2,maxTokens:8192,signal,
          system:'Design a small original low-poly mesh. Output only strict JSON {"vertices":[[x,y,z]],"faces":[[a,b,c]]}. Y is up, centered, height 2. Integers in faces are zero-based vertex indices. Complete triangles only. No code.',
          messages:[{role:'user',content:prompt,imageBase64:src?.data,imageMime:src?.mime_type}]});
        if (!out.ok) throw new Error(out.error.message);
        signal.throwIfAborted();
        return save(id,'obj',Buffer.from(meshObj(out.text)));
      }
      const video=kind==='video';
      const format={type:kind,aspect_ratio:ratio};
      if (video) {
        if (!Number.isInteger(durationSec) || durationSec<3 || durationSec>(references.length===2?10:15)) throw new Error('Invalid duration for the selected frames.');
        format.duration=durationSec+'s';
        format.resolution=cap.resolutions.includes(resolution)?resolution:'720p';
      } else format.image_size=cap.sizes.includes(resolution)?resolution:'1K';
      const text=prompt+(video && cameraMove?'. Camera movement: '+cameraMove:'');
      const content=references.length?[...references.map(r=>({type:'image',data:r.data,mime_type:r.mime_type})),{type:'text',text}]:text;
      const data=await request('interactions',{model:cap.model,input:content,response_format:format,...(video?{background:true}:{})},signal);
      signal.throwIfAborted();
      return receive(getJob(id),data);
    } catch(e) {
      const error=signal.aborted?'Request stopped or timed out.':redactSecrets(models.normalizeApiError('gemini',cap?.model||'mesh',e).message);
      return update(id,'failed',{error});
    } finally {release?.();}
  }
  async function check(id){
    const j=getJob(id);
    if (!j || j.providerId!=='gemini') return {ok:false,error:'Missing Gemini job.'};
    if (j.status!=='queued') return {ok:true,job:j,status:j.status};
    if (!getKey() || desktop?.getStatus().emergencyStopped) return {ok:false,error:'Gemini unavailable or paused.'};
    const {interactionId,operationName}=j.params;
    const signal=AbortSignal.timeout(60000);
    try {
      if (/^[A-Za-z0-9_-]{1,512}$/.test(interactionId||'')) return receive(j,await request('interactions/'+interactionId,null,signal));
      // Existing Veo operations may still have a downloadable result. Never forward the key to redirects.
      if (!/^(?:models\/veo-[\w.-]+\/)?operations\/[\w-]+$/.test(operationName||'')) throw new Error('Missing operation ID.');
      const op=await request(operationName,null,signal);
      if (!op.done) return {ok:true,job:j,status:'queued'};
      const video=op.response?.generateVideoResponse?.generatedSamples?.[0]?.video;
      if (!video?.uri) return update(id,'failed',{error:'No downloadable video returned.'});
      const uri=new URL(video.uri);
      if (uri.origin!=='https://generativelanguage.googleapis.com' || !/^\/v1(?:beta)?\/files\/[\w-]+:download$/.test(uri.pathname))
        throw new Error('Invalid video source.');
      let r=await fetch(uri,{headers:{'x-goog-api-key':getKey()},redirect:'manual',signal});
      if ([301,302,303,307,308].includes(r.status)) {
        const dest=new URL(r.headers.get('location'));
        if (dest.protocol!=='https:' || !/(^|\.)google(?:apis|usercontent)\.com$/.test(dest.hostname)) throw new Error('Invalid download redirect.');
        r=await fetch(dest,{redirect:'error',signal});
      }
      if (!r.ok || !r.headers.get('content-type')?.startsWith('video/mp4')) throw new Error('Video download failed.');
      return save(id,'mp4',Buffer.from(await r.arrayBuffer()));
    } catch(e){
      if (e.status===404 || e.status===410) return update(id,'failed',{error:'Gemini job expired or unavailable.'});
      return {ok:false,error:'Could not check Gemini yet. Retry later.'};
    }
  }
  function pollJob(id) {
    if (!polling.has(id)) polling.set(id,check(id).finally(()=>polling.delete(id)));
    return polling.get(id);
  }
  function resolveMediaFile(name) {
    if (!/^[\w.-]+\.(?:png|jpe?g|webp|mp4|obj)$/i.test(name)) return null;
    const full=path.join(mediaDir,name);
    return fs.existsSync(full) && fs.lstatSync(full).isFile()?full:null;
  }
  return {getCapabilities,listJobs,getJob,pollJob,generateImage:x=>generate('image',x),generateVideo:x=>generate('video',x),
    generate3D:x=>generate('3d',x),resolveMediaFile,mediaDir};
}
module.exports={createStudioService,STUDIO_CAPABILITIES,meshObj};
