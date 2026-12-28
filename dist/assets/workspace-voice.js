// Voice requests are data from the local companion, never scripts or CSS selectors.
export function installWorkspaceVoice({state,openTab,toast,refreshDesktopBadge}) {
  const invoke=window.__TAURI__?.core?.invoke;
  const $=id=>document.getElementById(id);
  const overlay=document.querySelector('a[href="/overlay.html"]');
  if (invoke) {
    overlay.onclick=e=>{e.preventDefault();void invoke('set_overlay',{visible:true});};
    const close=overlay.cloneNode(false);close.textContent='Hide overlay';close.href='#';
    close.onclick=e=>{e.preventDefault(); void invoke('set_overlay',{visible:false});};
    overlay.after(close);
  }
  const events=new EventSource('/api/workspace/overlay/stream');
  events.onmessage=e=>{
    const {event}=JSON.parse(e.data);
    if (event.stopped || event.currentTask==='Interrupted') {
      state.streamAbort?.abort(); window.speechSynthesis?.cancel();
      clearTimeout(state.liveScreenTimer);state.liveScreenTimer=null;
      if ($('cp-live')) $('cp-live').textContent='Start Adaptive Live';
      toast(event.stopped?'Stopped.':'Interrupted.');
    }
    if (event.stopped || event.type==='status') void refreshDesktopBadge();
  };
  const controls={
    chat:{new:'ch-new',ask:['ch-input','ch-send']},agents:{run:['ag-obj','ag-run']},
    computer:{windows:'cp-wins-btn',capture:'cp-cap',share:'cp-live',plan:'cp-org-plan'},
    canvas:{save:'cv-save',undo:'cv-undo',redo:'cv-redo',connect:'cv-connect',export:'cv-export'},
    image:{generate:['im-prompt','im-go']},video:{generate:['vd-prompt','vd-go'],refresh:'vd-refresh'},
    studio3d:{generate:['s3d-prompt','s3d-gen'],wire:'s3d-wire',reset:'s3d-reset',export:'s3d-export-obj'},
    models:{discover:'mp-discover'},memory:{remember:['mm-text','mm-add'],search:['mm-q','mm-search']},
    browser:{browse:['br-url','br-go'],summarize:['br-url','br-sum'],screenshot:['br-url','br-shot']}
  };
  async function handle({tab,action,value=''}) {
    if (!Object.hasOwn(controls,tab)) return;
    if (['light','dark'].includes(action)) {
      if ((document.documentElement.dataset.theme==='dark')!==(action==='dark')) $('ws-theme-btn').click();
      return;
    }
    if (state.tab!==tab || !action) await openTab(tab);
    if (!action) return;
    if (action==='sheet') {
      const button=document.querySelector('[data-sheet]');
      if(button)button.click();else toast('No spreadsheet available.');
      return;
    }
    if (action==='note') return state.canvas?.note(value);
    if (['cube','sphere'].includes(action) && tab==='studio3d') {
      $('s3d-prim').value=action;$('s3d-prim').dispatchEvent(new Event('change'));return;
    }
    if (action==='model') {
      const normalize=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
      const matches=state.models.filter(m=>normalize(m.displayName).includes(normalize(value)));
      if (matches.length!==1) return toast('Name one Gemini model from the list.');
      $('ws-global-model').value=matches[0].id;
      $('ws-global-model').dispatchEvent(new Event('change'));return;
    }
    if (['play','download'].includes(action)) {
      const video=document.querySelector('#vd-jobs video');
      if(!video)return toast('No completed video available.');
      if(action==='play')await video.play();else video.parentNode.querySelector('a[download]').click();
      return;
    }
    const control=controls[tab][action];
    if (!control) return;
    if(Array.isArray(control)){
      $(control[0]).value=value;
      $(control[1]).click();
    } else if(action!=='share'||!state.liveScreenTimer) $(control).click();
  }
  let queue=Promise.resolve();
  window.chibiReadRequest=async()=>{
    if(!invoke)return;
    const request=await invoke('take_workspace_request');
    if(request) queue=queue.then(()=>handle(request)).catch(()=>toast('Could not complete the workspace request.'));
    return queue;
  };
  return window.chibiReadRequest();
}
