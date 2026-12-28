export function encodeWav16k(samples, srcRate) {
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const targetRate = 16000, ratio = srcRate / targetRate;
  const outLen = Math.max(1, Math.floor(samples.length / ratio));
  let peak = 0;
  for (let i = 0; i < samples.length; i += 2) { const a = Math.abs(samples[i] || 0); if (a > peak) peak = a; }
  const gain = peak > 0.004 && peak < 0.7 ? Math.min(8.0, 0.78 / peak) : 1.0;
  const pcm = new Int16Array(outLen);
  for (let i = 0; i < outLen; i++) pcm[i] = Math.round(clamp((samples[Math.floor(i * ratio)] || 0) * gain, -1, 1) * 32767);
  const buf = new ArrayBuffer(44 + pcm.byteLength), v = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + pcm.byteLength, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, targetRate, true); v.setUint32(28, targetRate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  ws(36, 'data'); v.setUint32(40, pcm.byteLength, true);
  new Uint8Array(buf, 44).set(new Uint8Array(pcm.buffer));
  const bytes = new Uint8Array(buf); let bin = '';
  for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(bin);
}

// One microphone for wake detection, follow-up turns and optional Gemini Live.
export function createListener({encode, state, reply, report, live, pcm, warning}) {
  let transmitting=null;
  let ctx, stream, proc, starting = false, generation = 0, retryAfter = 0;
  const requests = new Set();
  const diag = {phase:'off',clipsSent:0,peakRms:0};
  const publish = phase => report({...diag,phase,ctxState:ctx?.state || 'off'});
  const wanted = () => state.listenEnabled && !state.paused;
  function stop() {
    generation++;
    if(transmitting){pcm(transmitting,'end');transmitting=null;}
    for (const ctrl of requests) ctrl.abort();
    requests.clear();
    if (proc) { proc.onaudioprocess=null; proc.disconnect(); }
    stream?.getTracks().forEach(t=>t.stop());
    ctx?.close().catch(()=>{});
    ctx=stream=proc=null;
    state.followUpUntil=0;
    publish('off');
  }
  async function start() {
    if (!wanted()) { if (stream || starting) stop(); return; }
    if (stream?.active) {
      if (ctx?.state==='suspended') void ctx.resume().catch(()=>{});
      return;
    }
    if (starting || Date.now()<retryAfter) return;
    starting=true;
    const session=++generation;
    try {
      publish('requesting_mic');
      const deviceId=localStorage.getItem('chibi_microphone');
      const input=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,
        channelCount:1,autoGainControl:true,...(deviceId?{deviceId:{ideal:deviceId}}:{})}});
      if (!wanted() || generation!==session) { input.getTracks().forEach(t=>t.stop()); return; }
      stream=input;
      stream.getAudioTracks()[0].onended=()=>{if (session===generation) { stop(); void start(); }};
      ctx=new AudioContext({sampleRate:16000});
      void ctx.resume().catch(()=>{});
      const src=ctx.createMediaStreamSource(input);
      proc=ctx.createScriptProcessor(1024,1,1);
      const mute=ctx.createGain();mute.gain.value=0;
      let floor=.002, frames=[], before=[], quiet=0, voiced=0, lastDiag=0, follow=false, speakerEcho=false;
      async function submit(parts) {
        if (requests.size>=2 || session!==generation) return;
        const audio=new Float32Array(parts.length*1024);
        parts.forEach((p,i)=>audio.set(p,i*1024));
        const ctrl=new AbortController();
        requests.add(ctrl);
        const timer=setTimeout(()=>ctrl.abort(),55000);
        diag.clipsSent++;
        publish('recognizing');
        try {
          const r=await fetch('/api/companion/hear',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({audio:encode(audio,ctx.sampleRate),offline:Boolean(state.alwaysLive && !live()),followUpActive:follow || performance.now()<state.followUpUntil,
              history:state.history.slice(-8),speakerEcho,speakerActive:Boolean(state.mediaAudio?.active || state.busySpeaking)}),signal:ctrl.signal});
          const data=await r.json();
          if (generation!==session || !wanted()) return;
          if (data.micError) {diag.err=data.micError;warning(data.micError);}
          else if (!data.empty) {diag.err=null; reply(data,data.transcript);}
        } catch (e) {
          if (!ctrl.signal.aborted) diag.err='Speech service unreachable.';
        } finally {
          clearTimeout(timer); requests.delete(ctrl);
          if (session===generation) publish('listening');
        }
      }
      proc.onaudioprocess=e=>{
        if (!wanted() || session!==generation) return;
        const samples=e.inputBuffer.getChannelData(0);

        let sum=0;
        for (const v of samples) sum+=v*v;
        const rms=Math.sqrt(sum/samples.length),now=performance.now();
        diag.lastRms=+rms.toFixed(5); diag.peakRms=Math.max(diag.peakRms,diag.lastRms);diag.noiseFloor=+floor.toFixed(5);
        if (now-lastDiag>3000) {publish('listening');lastDiag=now;}
        const copy=new Float32Array(samples);
        speakerEcho=Boolean(state.busySpeaking || window.speechSynthesis?.speaking || (frames.length && speakerEcho));
        if (!frames.length) {
          if (rms<Math.max(.012,floor*1.8)) floor+=.035*(Math.min(rms,.018)-floor);
          before.push(copy); if (before.length>5) before.shift();
          follow=now<state.followUpUntil;
          const loud=Boolean((state.mediaAudio?.active || state.busySpeaking) && !follow);
          if (rms<Math.max(loud?.030:.011,floor*(loud?4.5:3.1))) return;
          frames=before; before=[]; quiet=0;voiced=1;
          transmitting=live()||null;
        } else {
          frames.push(copy);
          if (rms<Math.max(.006,floor*1.9)) quiet++;
          else { quiet=0;voiced++; }
          if(transmitting && voiced>=2){
            if(!frames.sent){
              frames.sent=true;
              pcm(transmitting,'start');
              for(const part of frames)pcm(transmitting,'audio',part);
            }else pcm(transmitting,'audio',copy);
          }
          if (quiet>=9 || frames.length>=182) {
            if (transmitting){
              if(frames.sent)pcm(transmitting,'end');
              transmitting=null;
            }else if (voiced>=2) void submit(frames);
            frames=[];quiet=voiced=0;
          }
        }
      };
      src.connect(proc);proc.connect(mute);mute.connect(ctx.destination);
      diag.err=null;publish('listening');
    } catch (err) {
      stop();retryAfter=Date.now()+15000;diag.err=String(err.name);
      publish('mic_error');warning('Microphone unavailable. Check Windows microphone access and Chibi Settings.');
    } finally {starting=false;}
  }
  window.addEventListener('pointerdown',()=>{if (ctx?.state==='suspended') void ctx.resume();},{passive:true});
  window.addEventListener('pagehide',stop);
  navigator.mediaDevices?.addEventListener('devicechange',()=>{if (!stream?.active) void start();});
  window.addEventListener('storage',e=>{if (e.key==='chibi_microphone') {stop();void start();}});
  return {start,stop};
}
