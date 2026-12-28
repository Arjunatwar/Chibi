'use strict';

const tabs = {
  workspace: 'chat', 'ai workspace': 'chat', 'a i workspace': 'chat', chat: 'chat',
  agents: 'agents', tasks: 'agents', 'task manager': 'agents',
  'computer control': 'computer', computer: 'computer', 'screen sharing': 'computer',
  browser: 'browser', 'browser automation': 'browser', canvas: 'canvas', 'spatial canvas': 'canvas',
  'image studio': 'image', 'video studio': 'video', '3d studio': 'studio3d', 'three d studio': 'studio3d',
  models: 'models', 'model settings': 'models', memory: 'memory', memories: 'memory', files: 'memory', audit: 'memory'
};
const poses = { dance:'dance', 'do a dance':'dance', spin:'spin', wave:'wave', jump:'jump_happy',
  'sit down':'sit_chair', 'sit on the chair':'sit_chair', 'sit on the taskbar':'sit_taskbar',
  'stand up':'stand', 'read a book':'read_book', stretch:'stretch', bow:'bow', 'say hi':'wave' };
const sites = { youtube:'youtube.com', google:'google.com', gmail:'mail.google.com',
  github:'github.com', 'you tube':'youtube.com', 'git hub':'github.com' };
const ui = {
  'what is my task status':['agents','status'],'task status':['agents','status'],'check progress':['agents','status'],
  'what are you doing':['agents','status'],'open latest result':['agents','openResult'],'open my result':['agents','openResult'],
  'read my notes':['canvas','read'],'read my canvas':['canvas','read'],'download latest image':['image','download'],
  'download spreadsheet':['agents','sheet'], 'download latest spreadsheet':['agents','sheet'],
  'new chat':['chat','new'], 'start a new chat':['chat','new'],
  'save canvas':['canvas','save'], 'save board':['canvas','save'], 'undo canvas':['canvas','undo'],
  'redo canvas':['canvas','redo'], 'export canvas':['canvas','export'], 'connect nodes':['canvas','connect'],
  'add a note':['canvas','note'], 'add text node':['canvas','note'],
  'toggle wireframe':['studio3d','wire'], 'reset camera':['studio3d','reset'], 'export model':['studio3d','export'],
  'show cube':['studio3d','cube'], 'show sphere':['studio3d','sphere'],
  'check video status':['video','refresh'], 'play latest video':['video','play'], 'download latest video':['video','download'],
  'list windows':['computer','windows'], 'show windows':['computer','windows'],
  'capture screen':['computer','capture'], 'take a screenshot':['computer','capture'],
  'start screen sharing':['computer','share'], 'preview downloads':['computer','plan'],
  'refresh models':['models','discover'], 'light mode':['chat','light'], 'dark mode':['chat','dark']
};
const vocabulary = [...new Set([
  ...Object.keys(poses), ...Object.keys(ui),
  ...['open','launch','show'].flatMap(v => [...Object.keys(tabs), ...Object.keys(sites), 'settings','overlay','notepad',
    'calculator','chrome','firefox','edge','file explorer','downloads','paint','spotify','word','excel',
    'visual studio code','discord','whatsapp','steam'].map(k => v + ' ' + k)),
  'use monitor one','use monitor two','use default screen','open my results','show last result','stay here','stop roaming','start roaming','cancel task','climb down','always live','enable always live','turn off live','who are you','what is your name','turn on voice mode','turn off voice mode','go to sleep','stop live','move left','move right','move to the center','get bigger','get smaller',
  'start gemini live','end gemini live','voice on','voice off','speak','be quiet','stop talking','stop listening','start conversation','end conversation',
  'dance to this music','dance to any music','stop dancing','describe my screen','what is on my screen','what do you see','stop sharing my screen','share my screen','turn off computer control','check the weather','what is the weather','where am I','disable location',
  'yes','allow location','enable location','book movie tickets','use my location','book my show','district','p v r','amazon','flipkart','choose product one',
  'choose product two','choose product three','add to cart','pay now','confirm cart','confirm selection','confirm payment',
  'open notepad and write a summary of this conversation','open my downloads folder and organize the files into folders based on their types',
  'emergency stop','stop','cancel','resume control','confirm action','confirm send','hide overlay','close overlay',
  'what can you do','help','download status','minimize window','maximize window','restore window',
  'scroll up','scroll down','press enter','press tab','volume up','volume down','switch to mochi','switch to classic',
  'pause screen sharing','resume screen sharing','stop screen sharing','allow screen capture','disable screen capture'
])];

function parseCommand(raw) {
  const text = String(raw || '').trim().replace(/^(?:(?:please|can you|could you|would you|actually)\s+)+/i,'')
    .replace(/[.!?]+$/, '').replace(/\s+(?:please|instead)$/i,'').trim();
  const key = text.toLowerCase();
  const workspace = (tab, action = '', value = '') => ({ type:'workspace', tab, action, value });
  const desktop = (action, args, reply, confirm = false) => ({ type:'desktop', action, args, reply, confirm });
  const tool = (name, args, reply, confirm = false) => ({ type:'tool', name, args, reply, confirm });
  if (/^(?:(?:hey )?chibi[, ]+)?(?:who (?:are|r) (?:you|u)|who is this|what(?: is|'s|’s|s) your name|tell me your name|introduce yourself|tum kaun ho|aap kaun ho|tumhara naam kya hai)(?: chibi)?$/.test(key))return {type:'identity'};
  if (/^(?:turn (?:on|off) voice mode|voice mode (?:on|off)|(?:enable|disable|start|stop) voice(?: mode)?)$/.test(key))return {type:'voice',enabled:/\bon\b|^enable|^start/.test(key)};
  if (/^(?:stop sharing(?: (?:my |the )?screen)?|stop screen sharing|turn off screen sharing)$/.test(key))return {type:'screen',mode:'stop'};
  if (/^(?:share (?:my |the )?screen|start screen sharing|turn on screen sharing)$/.test(key))return {type:'screen',mode:'allow',confirm:true};
  if (/^(?:enable|disable|turn on|turn off|stop) computer control$/.test(key))return {type:'control',enabled:/^enable|^turn on/.test(key),confirm:/^enable|^turn on/.test(key)};
  const search=text.match(/^(?:use (?:my |the )?(?:computer|mouse and keyboard) to )?(?:open|launch|start) (?:google )?chrome,?\s+(?:(?:and )?then |and )?(?:use (?:the )?mouse and keyboard to )?search (?:google |the web )?(?:for )?(.+?)(?: (?:using|with) (?:the |your )?mouse and keyboard(?: by yourself)?)?$/i);
  if(search&&!/^youtube /i.test(text.replace(/^.*?search /i,'')))return tool('searchWeb',{query:search[1],browser:'chrome'},'Opening Chrome.');
  const task=text.match(/^(?:use (?:my |the )?(?:computer|mouse and keyboard) to|on (?:my |the |this )?(?:screen|window|page)|in (?:this|the current) (?:window|app)|take control and|do this for me)[:, ]+(.+)$/i);
  if(task)return {type:'computerTask',goal:task[1]};
  if(/^(?:scroll (?:up|down)|move (?:the )?(?:mouse|pointer) (?:over|onto)|hover (?:over|on)|click .+ (?:and |then )|type .+ (?:in|into) (?:the|this) )/i.test(text))return {type:'computerTask',goal:text};
  if (/^(?:emergency stop|stop(?: everything| now)?|halt)$/.test(key)) return { type:'stop' };
  if (/^(?:cancel|cancel (?:my |the )?(?:task|job|work)|never mind|nevermind|no|interrupt)$/.test(key)) return { type:'cancel' };
  if (/^resume (?:control|computer control|automation)$/.test(key)) return { type:'resume' };
  if (/^(?:confirm action|confirm send)$/.test(key)) return { type:'confirm', key };
  if (/^(?:help|what can you do|voice commands)$/.test(key)) return {type:'help'};
  if (/^(?:show|start|open|enable|hide|close|disable) (?:the )?(?:overlay|hud)$/.test(key)) return {type:'overlay', visible:/^(show|start|open|enable)/.test(key)};
  if (/^(?:open |show )?(?:chibi )?settings$/.test(key)) return {type:'settings'};
  if (/^(?:turn on voice|voice on|speak|unmute|talk to me|voice off|turn off voice|be quiet|mute|stop talking|text only)$/.test(key))
    return {type:'voice', enabled:/^(turn on voice|voice on|speak|unmute|talk to me)$/.test(key)};
  if (/^(?:start|activate|enable|resume|turn on) (?:gemini )?(?:always )?live(?: mode)?$|^(?:always live|go live)$/.test(key))
    return {type:'live',enabled:true,confirm:true};
  if (/^(?:(?:end|disable|stop|pause|turn off) (?:gemini )?(?:always )?live(?: mode)?|go to sleep)$/.test(key))
    return {type:'live',enabled:false};
  if (/^(?:stay (?:here|there|still)|stop roaming|start roaming|roam around|walk around)$/.test(key))
    return {type:'roam',enabled:/^(?:start|roam|walk)/.test(key)};
  if (/^climb (?:down|up|a window)$/.test(key))return {type:'move',where:key==='climb down'?'climb_down':'climb_tab'};
  const move=key.match(/^(?:move|walk|go|come)(?: to)?(?: the)? (left|right|center|centre|top left|top right|bottom left|bottom right|other monitor|next monitor|monitor [1-9]|across)(?: corner| side)?$/);
  if(move)return {type:'move',where:move[1].replace('centre','center').replace(' ','_')};
  if (/^(?:(?:be|get|grow|become) (?:a little )?(?:bigger|smaller|larger)|shrink|grow)$/.test(key))
    return {type:'scale',delta:/smaller|shrink/.test(key)?-.08:.08};
  if (/^(?:stop listening|microphone off|turn off the microphone)$/.test(key)) return {type:'microphone'};
  if (/^(start|end|stop) (?:a |the )?(?:continuous )?conversation$/.test(key)) return {type:'conversation', enabled:key.startsWith('start')};
  if (/^(?:switch to|use) (?:mochi|classic|original)(?: model)?$/.test(key)) return {type:'character', id:key.includes('mochi')?'mochi':'cutegirl_chibi'};
  if (/^(?:open|show) (?:my |the )?(?:last |latest )?results?$/.test(key))return workspace('agents','openResult');
  if (/^(?:switch to|use|select) (?:the )?default screen$/.test(key))return {type:'screenTarget',monitor:-1,confirm:true};
  const mon=key.match(/^(?:switch to|use|select|share) (?:screen|monitor) (one|two|three|four|[1-9])$/);
  if(mon)return {type:'screenTarget',monitor:(Number(mon[1])||['','one','two','three','four'].indexOf(mon[1]))-1,confirm:true};
  const win=key.match(/^(?:select|use|share) (?:the )?(.+?) window$/);
  if(win)return {type:'screenTarget',title:win[1],confirm:true};
  if (/^(pause|stop|resume) screen sharing$|^(allow|disable) screen capture$/.test(key))
    return {type:'screen', mode:key.split(' ')[0], confirm:/^(allow|resume)/.test(key)};
  if (/^(?:dance (?:with|to) (?:this|the|any|my)(?: music| song| beat)?|stop dancing)$/.test(key)) return {type:'music',enabled:key!=='stop dancing'};
  if (/^(?:open|launch|start) (?:my |the )?(?:web )?browser$/.test(key))
    return desktop('url.open',{url:'https://www.google.com/'},'Opening your browser.');
  if (Object.hasOwn(poses,key)) return { type:'pose', animation:poses[key] };
  if (Object.hasOwn(ui,key)) return {...workspace(...ui[key]),confirm:key==='undo canvas'};
  let m;
  for (const [pattern,tab,action] of [
    [/^(?:take|make) (?:a )?note(?: of| that)?[: ,]+(.+)/i,'canvas','note'],
    [/^(?:ask (?:gemini|workspace)|workspace chat|chat with gemini)[:, ]+(.+)/i,'chat','ask'],
    [/^(?:create|run|start|plan) (?:a )?(?:task|agent)[: ,]+(.+)/i,'agents','run'],
    [/^(?:generate|create|make|draw) (?:me )?(?:a |an )?(?:image|picture|illustration)(?: of)? (.+)/i,'image','generate'],
    [/^(?:generate|create|make) (?:a )?video(?: of)? (.+)/i,'video','generate'],
    [/^(?:generate|create|make) (?:a )?(?:3d|three d) (?:model|asset)(?: of)? (.+)/i,'studio3d','generate'],
    [/^(?:add (?:a )?(?:canvas |text )?note|add to (?:the )?canvas)[: ,]+(.+)/i,'canvas','note'],
    [/^(?:remember(?: that)?|save memory) (.+)/i,'memory','remember'],
    [/^(?:search (?:my )?memories(?: for)?|find memory) (.+)/i,'memory','search'],
    [/^summarize (?:website |page )?(.+\.[a-z]{2,}.*)$/i,'browser','summarize'],
    [/^screenshot (?:website |page )?(.+\.[a-z]{2,}.*)$/i,'browser','screenshot'],
    [/^(?:browse|extract|read website) (.+)/i,'browser','browse'],
    [/^(?:use model|switch model to) (.+)/i,'models','model']
  ]) {
    if ((m=text.match(pattern))) return { ...workspace(tab, action, m[1]), confirm:['generate','run'].includes(action) };
  }
  if ((m=text.match(/^(?:describe (?:my|this|the) (?:screen|window)|what (?:do|can) you see(?: on my screen)?|what am i doing(?: right now)?|what(?: is|'s) on my screen|ask about my screen[: ,]+(.+))$/i)))
    return {type:'screenQuestion',question:m[1]};
  if ((m=text.match(/^(?:open|launch) (?:windows )?notepad (?:and |then |and then )(?:write|type|put)(?: down)? (.+)$/i))) {
    const summary=/^(?:a |the )?summary of (?:this|our|the) (?:conversation|chat)$/i.test(m[1]);
    return {type:'note',summary,text:summary?'':m[1],confirm:true};
  }
  // A foreground task can follow a named application only after a window match.
  const chain=text.match(/^((?:open|launch|switch to) [\p{L}\d][\p{L}\d +.-]{0,65}?),?\s+(?:and\s+)?then\s+(.+)$/iu);
  if(chain){
    const first=/\bthen\b/i.test(chain[1])?null:parseCommand(chain[1]);
    const goal=chain[2].replace(/^use (?:my |the )?computer to /i,'');
    if(first?.type==='desktop'&&['app.launch','window.focus'].includes(first.action)&&!first.confirm&&
      /^(?:find .+ (?:on|in) (?:this|the) (?:page|document|window)|scroll (?:up|down)|hover over |click .+ (?:and |then )|search (?:this|the) (?:page|document) for )/i.test(goal))
      return {type:'sequence',steps:[first,{type:'computerTask',goal}]};
  }
  if(/^find .+ (?:on|in) (?:this|the) (?:page|document)$/i.test(text))return {type:'computerTask',goal:text};
  // Only explicitly ordered independent actions are eligible. Never split dictated data,
  // merchant flows, keypresses, model requests or an action requiring confirmation.
  if(/^(?:open|launch|show|switch to|move|wave|jump|spin|stand up)\b/i.test(text) && /\bthen\b/i.test(text)){
    const parts=text.split(/,?\s+(?:and\s+)?then\s+/i);
    if(parts.length>1 && parts.length<=4){
      const steps=parts.map(p=>parseCommand(p));
      const safe=a=>a&&!a.confirm&&(
        (a.type==='desktop'&&['app.launch','window.focus'].includes(a.action))||
        ['move','pose','scale'].includes(a.type)||
        (a.type==='workspace'&&['status','note','remember'].includes(a.action)));
      if(steps.every(safe))return {type:'sequence',steps};
    }
    return {type:'splitRequired'};
  }
  if (/^(?:research|(?:make|create|generate) (?:a )?(?:spreadsheet|csv)|search the web and compare) .+/i.test(text)) return {...workspace('agents','run',text),confirm:true};
  if (/^(?:open (?:my )?downloads(?: folder)? and )?(?:organize|sort|clean up) (?:(?:my |the )?downloads(?: folder)?|(?:the )?files|them)(?: into folders)?(?: by (?:file )?type| based on their types)?$/.test(key)) return {type:'organize',confirm:true};
  if ((m=text.match(/^(?:find|highlight|point to|show me where) (?:the )?(.+?)(?: button| option)?(?: in this application(?: and show me where it is)?| on (?:my |the )?screen| is)?$/i)) && !/^find (?:a |me )/i.test(text))
    return {type:'highlight', label:m[1]};
  if ((m=text.match(/^(?:open (?:google )?chrome and )?search (youtube |the web |google )?(?:for )?(.+)/i)))
    return tool(/youtube/i.test(m[1])?'searchYouTube':'searchWeb',{query:m[2], ...(/^open/i.test(text)?{browser:'chrome'}:{})},'Opening the search results.');
  if ((m=text.match(/^(?:open|launch|show|go to|start|bring up|switch to) (?:the |my )?(.+)$/i))) {
    const dest = m[1].toLowerCase().replace(/^(?:chibi |workspace )/,'');
    if (dest==='workshop')return workspace('chat');
    if (Object.hasOwn(tabs,dest)) return workspace(tabs[dest]);
    if (/^(?:downloads|documents|pictures|desktop)(?: folder)?$/.test(dest)) return tool('openFolder',{folder:dest.split(' ')[0]},'Opening '+dest+'.');
    const host = Object.hasOwn(sites,dest) ? sites[dest] : dest.replace(/ dot /g,'.');
    if (/^(?:[a-z0-9-]+\.)+[a-z]{2,20}$/.test(host) && !/\.exe$/.test(host)) return desktop('url.open',{url:'https://'+host+'/'},'Opening '+host+'.');
    if (/\b(?:and|then|delete|remove|buy|send|pay|shutdown|uninstall)\b/i.test(dest)) return null;
    if (/^[\p{L}\d][\p{L}\d +.-]{0,65}$/u.test(dest)) {
      if (/^switch to/i.test(text)) return desktop('window.focus',{title:dest},'Switched to '+dest+'.');
      return desktop('app.launch',{name:dest},'Opening '+dest+'.');
    }
  }
  if ((m=key.match(/^(minimize|maximize|restore|close)(?: the)?(?: (.+))?$/))) {
    const title = /^(?:current |active )?window$/.test(m[2]) ? '' : m[2] || '';
    return desktop('window.'+m[1],{title},'Window command completed.',m[1]==='close');
  }
  if (/^scroll (up|down)$/.test(key)) return desktop('mouse.scroll',{delta:key.endsWith('up')?360:-360},'Scrolled.');
  if (/^volume (up|down)$/.test(key)) return tool(key.endsWith('up')?'volumeUp':'volumeDown',{},'Volume adjusted.');
  if ((m=text.match(/^(?:type|write) (.+)$/i))) return tool('typeText',{text:m[1]},'Typed the text.',true);
  if ((m=key.match(/^press (enter|return|escape|tab|space|backspace|up|down|left|right|delete)$/))) return tool('pressKey',{key:m[1]},'Key pressed.',true);
  if ((m=key.match(/^press ((?:control|ctrl|alt|shift)(?: (?:shift|alt))? [a-z0-9]+)$/))) return tool('hotkey',{keys:m[1].replace('control','ctrl').split(' ')},'Shortcut sent.',true);
  if ((m=key.match(/^(move (?:the )?mouse to|double click|click)(?: at)? (\d{1,5})[ ,]+(\d{1,5})$/)))
    return desktop(m[1].startsWith('move')?'mouse.move':'mouse.click',{x:+m[2],y:+m[3],double:m[1]==='double click'},'Pointer command completed.',!m[1].startsWith('move'));
  if ((m=text.match(/^click (?:on )?(.+)$/i))) return desktop('screen.click_text',{text:m[1]},'Clicked the label.',true);
  return null;
}
module.exports = { parseCommand, vocabulary, tabs };
