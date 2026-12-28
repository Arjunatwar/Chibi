'use strict';
// Only explicit human commands may operate this browser. No DOM text is a command.
// Authentication stays in the visible merchant window, separate from the user's main browser.
const path=require('node:path');
const fs=require('node:fs');
const crypto=require('node:crypto');
const stores={
  amazon:{domain:'amazon.in',search:'https://www.amazon.in/s?k=',products:'[data-component-type="s-search-result"] h2 a, [data-component-type="s-search-result"] a:has(h2)'},
  'amazon.com':{domain:'amazon.com',search:'https://www.amazon.com/s?k=',products:'[data-component-type="s-search-result"] h2 a, [data-component-type="s-search-result"] a:has(h2)'},
  flipkart:{domain:'flipkart.com',search:'https://www.flipkart.com/search?q=',products:'a[href*="/p/"][title],a[href*="/p/"]:has(div)'},
  'book my show':{domain:'bookmyshow.com',home:'https://in.bookmyshow.com/'},
  district:{domain:'district.in',home:'https://www.district.in/'},
  'pvr':{domain:'pvrcinemas.com',home:'https://www.pvrcinemas.com/'}
};
function provider(text) {
  return text.toLowerCase().replace(/[.!?]+$/,'').replace(/^.*\b(?:on|using|from|use|through|via)\s+/,'')
    .replace(/book\s*my\s*show/,'book my show').replace(/flip kart/,'flipkart').replace(/p v r/,'pvr')
    .replace('amazon dot com','amazon.com').replace('amazon india','amazon').trim();
}
const hostOK=(url,domain)=>{
  try {const u=new URL(url);return u.protocol==='https:' && !u.port && (u.hostname===domain||u.hostname.endsWith('.'+domain));}
  catch{return false;}
};
const payLabel=/^(?:pay(?: now)?|place (?:your )?order|confirm (?:and pay|booking)|complete purchase|book now and pay)(?:\s+(?:₹|rs\.?|inr|\$|usd)\s*[\d,.]+)?$/i;
const cartLabel=/^add to (?:cart|basket|bag)$/i;
const sensitive=/\b(?:otp|passcode|pin code|card number|cvv|password|one.time password|upi pin)\b|\d{12,}/i;
const price=/(?:₹|INR|Rs\.?|USD|\$|£|€)\s*\d[\d,]*(?:\.\d{1,2})?/i;
function totalOnPage(lines){
  const totals=lines.match(/(?:^|\n)\s*(?:grand total|order total|total(?: payable| amount)?|amount payable|you pay)\s*[:\-]?\s*(?:₹|INR|Rs\.?|USD|\$|£|€)\s*\d[\d,]*(?:\.\d{1,2})?(?=\s*(?:\n|$))/ig)||[];
  const unique=new Set(totals.map(t=>t.match(price)[0].replace(/\s/g,'')));
  return unique.size===1?[...unique][0]:'';
}
function createCheckout({dataDir,openBrowser,cityLookup,audit}) {
  let context, page, flow, approval, busy=false;
  function cancel(){flow=null;approval=null;}
  async function open(url){
    if(!context){
      const create=openBrowser|| (async()=>{
        const {chromium}=require('playwright-core');
        const channel=fs.existsSync(path.join(process.env['ProgramFiles(x86)']||'','Microsoft/Edge/Application/msedge.exe'))?'msedge':'chrome';
        return chromium.launchPersistentContext(path.join(dataDir,'checkout-browser'),{
          channel,headless:false,viewport:null,acceptDownloads:false,args:['--no-first-run']});
      });
      context=await create();
      context.on('close',()=>{context=page=null;cancel();});
      context.on('page',p=>{p.on('domcontentloaded',()=>{
        if(flow && hostOK(p.url(),stores[flow.store]?.domain)) {page=p;approval=null;}
      });});
    }
    page=await context.newPage();
    page.setDefaultTimeout(4500);
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:22000});
    await page.bringToFront();
  }
  function check(f,signal){
    signal?.throwIfAborted();
    if(!f || f!==flow || !page || page.isClosed() || !hostOK(page.url(),stores[f.store]?.domain)) throw new Error('Merchant page unavailable or changed.');
  }
  async function uniqueLabel(label){
    const selectors=[page.getByRole('button',{name:label,exact:true}).or(page.getByRole('link',{name:label,exact:true}))];
    for (const selector of selectors){
      const visible=selector.filter({visible:true});
      const n=await visible.count();
      if(n===1)return visible.first().elementHandle({timeout:1500});
      if(n>1)return null;
    }
    return null;
  }
  async function snapshot(target){
    const label=await target.evaluate(el=>String(el.getAttribute('aria-label')||el.innerText||el.value||'').trim());
    const text=await page.locator('body').innerText();
    if (text.length>160000) throw new Error('Review the page directly.');
    const total=totalOnPage(text);
    const digest=crypto.createHash('sha256').update([page.url(),await page.title(),label,text].join('\n')).digest('hex');
    return {label,total,digest};
  }
  const say=(reply,more=true)=>({ok:true,reply,followUpSeconds:more?20:0,actions:[],privateTurn:true});
  async function handle(text,source,signal) {
    const q=text.trim().replace(/[!.?]+$/,'');
    if(flow && (flow.until<Date.now() || flow.source!==source)) cancel();
    if (/^(?:cancel|stop|emergency stop|interrupt|no|never mind)$/i.test(q)) {cancel();return null;}
    if (busy) return say('Waiting for the store. Please repeat your last request.');
    const tickets=q.match(/^(?:please )?(?:book|find|get|buy)(?: me)?(?: \w+)? (?:movie|cinema|film) tickets?(?: for (.+))?$/i);
    const shopping=q.match(/^(?:please )?(?:add (.+?) to (?:my |the )?(?:cart|card|basket|bag)|shop for (.+?)|search (amazon(?:\.com)?|flipkart) for (.+?))(?: (?:on|from) (.+))?$/i);
    if (tickets || shopping) {
      cancel();
      flow={source,until:Date.now()+300000,tickets:!!tickets,query:tickets?.[1]||shopping?.[1]||shopping?.[2]||shopping?.[4]||'',
        store:shopping?provider(shopping[3]||shopping[5]||''):'',step:tickets?'city':'store'};
      if(tickets)return say('Which city should I book in? Say a city or “use my location”.');
    }
    if (!flow) {
      if(/^(?:pay(?: now)?|place (?:the |my )?order|make payment|add to cart|confirm (?:payment|selection|cart))$/i.test(q))return say('Start a shopping or ticket request first.',false);
      return null;
    }
    if (sensitive.test(q)) return say('Keep payment and sign-in details in the secure checkout window.',false);
    const f=flow;
    f.until=Date.now()+300000;
    busy=true;
    try {
      if (/^confirm (?:payment|cart|selection)$/i.test(q)) {
        const p=approval;approval=null;
        if(!p || p.until<Date.now() || p.confirm!==q.toLowerCase())return say('No matching checkout confirmation. Review the page again.');
        check(f,signal);
        const now=await snapshot(p.target);
        if(p.page!==page || now.digest!==p.digest || !await p.target.isEnabled())return say('The page changed. Please review it and ask again.');
        check(f,signal);
        if(p.page!==page || !await p.target.isVisible())return say('The page changed. Review the order again.');
        check(f,signal);
        if(p.confirm==='confirm payment')cancel(); // one-use even when the browser times out
        await p.target.click({timeout:5000});
        audit?.({actor:'user',action:'checkout.click',target:f.store,risk:'high',outcome:'clicked'});
        if(p.confirm==='confirm payment')return say('Payment requested. Complete any bank verification on the site and check the receipt.',false);
        if(p.confirm==='confirm cart') {
          const notice=page.getByText(/added to (?:your )?(?:shopping )?(?:cart|bag|basket)/i).first();
          const seen=await notice.waitFor({state:'visible',timeout:4000}).then(()=>true,()=>false);
          return say(seen?'The site confirms it was added to your cart.':'I clicked Add to Cart. Check the cart to verify the result.');
        }
        return say('Selected. Check the next page and tell me which label to choose.');
      }
      approval=null;
      if (!tickets && !shopping && f.step==='city') {
        let city=q.replace(/^(?:in|from|city) /i,'');
        if (/^(?:use )?(?:my )?(?:location|current location|near me)$/i.test(q)) {
          city=await cityLookup();
          if (!city)return say('Location is off or unavailable. Name a city, or enable location in Settings.');
        }
        if (!/^[\p{L} .'-]{2,50}$/u.test(city))return say('Please name the city.');
        f.city=city;f.step='store';
        return say('For '+city+', where should I book? BookMyShow, District or PVR?');
      }
      if(f.step==='store'){
        const name=f.store||provider(q);
        if(!Object.hasOwn(stores,name) || !!stores[name].home!==f.tickets)
          return say(f.tickets?'Choose BookMyShow, District or PVR.':'Which store? Amazon India, Amazon dot com or Flipkart?');
        f.store=name;
        if(f.tickets&&!f.query){f.step='movie';return say('Which movie would you like to see?');}
        f.step=f.tickets?'time':'open';
        if(f.tickets)return say('Which date and showtime for '+f.query+', and how many seats?');
      } else if(f.step==='movie'){
        f.query=q;f.step='time';return say('Which date, showtime and how many seats?');
      } else if(f.step==='time'){f.time=q;f.step='open';}
      const store=stores[f.store];
      if(f.step==='open'){
        signal.throwIfAborted();
        await open(store.home || store.search+encodeURIComponent(f.query));
        check(f,signal);
        f.step='page';
        if(f.tickets) {
          const city=await uniqueLabel(f.city);
          if(city && await city.isVisible() && !/pay|order|purchase|buy|delete|send|submit|confirm|reserve|book now/i.test(f.city)){
            check(f,signal);await city.click({timeout:3000});check(f,signal);
          }
          const search=page.locator('input[type=search],input[placeholder*="search" i]').filter({visible:true});
          if(await search.count()===1){check(f,signal);await search.fill(f.query);}
          return say(f.city+', '+f.query+', '+f.time+'. Say “choose” and the exact movie, time or seat shown on the site.');
        }
        return say('Review '+f.store+' results for '+f.query+'. Say “choose product one” or open an item, then “add to cart”.');
      }
      const selection=q.match(/^(?:choose|select|click on|click) (.+)$/i);
      const cart=/^add(?: this| it)? to (?:my |the )?(?:cart|bag|basket)$/i.test(q);
      const pay=/^(?:pay|pay now|confirm booking|place (?:the |my )?order|make payment)$/i.test(q);
      if(!selection&&!cart&&!pay) return null;
      check(f,signal);
      const product=q.match(/^choose product (one|two|three|four|five|[1-5])$/i);
      if(product && store.products) {
        const index=Number(product[1])||['','one','two','three','four','five'].indexOf(product[1].toLowerCase());
        const target=page.locator(store.products).filter({visible:true}).nth(index-1);
        if(!await target.count())return say('I cannot identify that product. Open the product on the store page.');
        const url=new URL(await target.getAttribute('href'),page.url());
        if(!hostOK(url.href,store.domain) || !/\/(?:dp|p|gp\/product)\//i.test(url.pathname))return say('Please open this result directly on the site.');
        check(f,signal);await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:18000});
        return say('Check the product, size, seller and price. Say “add to cart” when ready.');
      }
      const label=selection?.[1];
      if (label && /(?:pay|place.*order|purchase|buy|delete|remove|subscribe|cart|basket|send|publish|submit|confirm|donate|transfer|order now|complete|reserve)/i.test(label))
        return say('For the cart or payment, say “add to cart” or “pay now”. Review other sensitive actions yourself.');
      const target=await uniqueLabel(cart?cartLabel:pay?payLabel:label);
      if (!target)return say('I cannot identify one matching control. Check the visible page or specify an exact label.');
      const snap=await snapshot(target);
      const buttonAmount=snap.label.match(price)?.[0].replace(/\s/g,'');
      if(pay && (!snap.total || !payLabel.test(snap.label) || (buttonAmount && buttonAmount!==snap.total)))return say('I cannot verify the final total. Please use the merchant checkout directly.',false);
      if(cart && !cartLabel.test(snap.label))return say('Check the cart button on the merchant page.');
      if(!pay && !cart && (payLabel.test(snap.label)||cartLabel.test(snap.label)||/pay|purchase|buy|delete|remove|subscribe|cart|basket|send|publish|submit|confirm|donate|transfer|order|complete|reserve/i.test(snap.label)))return say('Ask explicitly to add to cart or pay.');
      check(f,signal);
      const confirm=pay?'confirm payment':cart?'confirm cart':'confirm selection';
      approval={...snap,target,page,confirm,until:Date.now()+22000};
      const title=(await page.title()).replace(/[\r\n]/g,' ').slice(0,68);
      return say((pay?'Pay '+snap.total+' to '+store.domain:cart?'Add this item on '+store.domain+' to the cart':'Select '+snap.label.slice(0,60))+
        '? Review '+title+'. Say “'+confirm+'” or “cancel”.');
    } catch {
      approval=null;
      if(signal.aborted)return {ok:true,empty:true};
      return say('I could not verify that merchant page. Review it in the browser before retrying.',false);
    } finally {busy=false;}
  }
  return {handle,cancel,busy:()=>busy||!!flow && Date.now()<flow.until};
}
module.exports={createCheckout,totalOnPage,hostOK};
