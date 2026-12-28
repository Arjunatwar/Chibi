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
  'start gemini live','end gemini live','voice on','voice off','speak','be quiet','stop talking','stop listening','start conversation','end conversation',
  'dance to this music','dance to any music','stop dancing','describe my screen','what is on my screen','check the weather','what is the weather','where am I','disable location',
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
  if (/^(?:emergency stop|stop(?: everything| now)?|halt)$/.test(key)) return { type:'stop' };
  if (/^(?:cancel|never mind|nevermind|no|interrupt)$/.test(key)) return { type:'cancel' };
  if (/^resume (?:control|computer control|automation)$/.test(key)) return { type:'resume' };
  if (/^(?:confirm action|confirm send)$/.test(key)) return { type:'confirm', key };
  if (/^(?:help|what can you do|voice commands)$/.test(key)) return {type:'help'};
  if (/^(?:show|start|open|enable|hide|close|disable) (?:the )?(?:overlay|hud)$/.test(key)) return {type:'overlay', visible:/^(show|start|open|enable)/.test(key)};
  if (/^(?:open |show )?(?:chibi )?settings$/.test(key)) return {type:'settings'};
  if (/^(?:turn on voice|voice on|speak|unmute|talk to me|voice off|turn off voice|be quiet|mute|stop talking|text only)$/.test(key))
    return {type:'voice', enabled:/^(turn on voice|voice on|speak|unmute|talk to me)$/.test(key)};
  if (/^(start|end|stop) gemini live$/.test(key)) return {type:'live',enabled:key.startsWith('start'),confirm:key.startsWith('start')};
  if (/^(start|end|stop) (?:a |the )?(?:continuous )?conversation$/.test(key)) return {type:'conversation', enabled:key.startsWith('start')};
  if (key === 'stop listening') return {type:'microphone', confirm:true};
  if (/^(?:switch to|use) (?:mochi|classic|original)(?: model)?$/.test(key)) return {type:'character', id:key.includes('mochi')?'mochi':'cutegirl_chibi'};
  if (/^(pause|stop|resume) screen sharing$|^(allow|disable) screen capture$/.test(key))
    return {type:'screen', mode:key.split(' ')[0], confirm:/^(allow|resume)/.test(key)};
  if (/^(?:dance (?:with|to) (?:this|the|any|my)(?: music| song| beat)?|stop dancing)$/.test(key)) return {type:'music',enabled:key!=='stop dancing'};
  if (Object.hasOwn(poses,key)) return { type:'pose', animation:poses[key] };
  if (Object.hasOwn(ui,key)) return workspace(...ui[key]);
  let m;
  for (const [pattern,tab,action] of [
    [/^(?:ask (?:gemini|workspace)|workspace chat|chat with gemini)[:, ]+(.+)/i,'chat','ask'],
    [/^(?:create|run|start|plan) (?:a )?(?:task|agent)[: ,]+(.+)/i,'agents','run'],
    [/^(?:generate|create|make|draw) (?:a |an )?(?:image|picture|illustration)(?: of)? (.+)/i,'image','generate'],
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
  if ((m=text.match(/^(?:describe my screen|what(?: is|'s) on my screen|ask about my screen[: ,]+(.+))$/i)))
    return {type:'screenQuestion',question:m[1]};
  if ((m=text.match(/^(?:open|launch) (?:windows )?notepad and (?:write|type|put)(?: down)? (.+)$/i))) {
    const summary=/^(?:a |the )?summary of (?:this|our|the) (?:conversation|chat)$/i.test(m[1]);
    return {type:'note',summary,text:summary?'':m[1],confirm:true};
  }
  if (/^(?:research|search the web and compare) .+/i.test(text)) return {...workspace('agents','run',text),confirm:true};
  if (/^(?:open (?:my )?downloads(?: folder)? and )?(?:organize|sort|clean up) (?:(?:my |the )?downloads(?: folder)?|(?:the )?files|them)(?: into folders)?(?: by (?:file )?type| based on their types)?$/.test(key)) return {type:'organize',confirm:true};
  if ((m=text.match(/^(?:find|highlight|point to|show me where) (?:the )?(.+?)(?: button| option)?(?: in this application(?: and show me where it is)?| on (?:my |the )?screen| is)?$/i)) && !/^find (?:a |me )/i.test(text))
    return {type:'highlight', label:m[1]};
  if ((m=text.match(/^(?:open (?:google )?chrome and )?search (youtube |the web |google )?(?:for )?(.+)/i)))
    return tool(/youtube/i.test(m[1])?'searchYouTube':'searchWeb',{query:m[2], ...(/^open/i.test(text)?{browser:'chrome'}:{})},'Opening the search results.');
  if ((m=text.match(/^(?:open|launch|show|go to|start|bring up|switch to) (?:the |my )?(.+)$/i))) {
    const dest = m[1].toLowerCase().replace(/^(?:chibi |workspace )/,'');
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
