/* Rangeform V9: real-source research UI. No synthetic prices, promises or trade execution. */
(()=>{'use strict';
/* Home Screen Safari sometimes exposes a zero top inset even while the
   native iOS status bar overlays the viewport. Mark the installed app so
   the mobile stylesheet reserves a physical status-bar zone. */
try {
 const installed=window.navigator.standalone===true||
  window.matchMedia('(display-mode: standalone)').matches;
 if(installed)document.documentElement.classList.add('rangeform-ios-standalone');
}catch{}

const $=id=>document.getElementById(id);
const $$=sel=>Array.from(document.querySelectorAll(sel));
const money=(v,d=2)=>Number.isFinite(Number(v))?'$'+Number(v).toLocaleString('en-CA',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const number=(v,d=1)=>Number.isFinite(Number(v))?Number(v).toFixed(d):'—';
const pct=v=>Number.isFinite(Number(v))?(Number(v)>0?'+':'')+number(v,2)+'%':'—';
const stamp=v=>{const date=new Date(v);return Number.isFinite(+date)?date.toLocaleString('en-CA',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZone:'America/New_York'})+' ET':'Time unavailable'};
const ageLabel=v=>{let t=Date.parse(v);if(!Number.isFinite(t))return 'Unknown';let m=Math.max(0,Math.floor((Date.now()-t)/60000));return m<60?m+' min old':m<1440?Math.floor(m/60)+'h old':Math.floor(m/1440)+'d old'};
const symbolOK=s=>/^[A-Z][A-Z0-9.-]{0,9}$/.test(s);
const state={view:'overview',symbol:'NVDA',watch:[],configured:false,newsCategory:'all',newsCache:new Map(),market:new Map(),analysis:null,opportunity:null,agentRoom:null,agentFilter:'all',discovery:null,discoveryLoading:false,discoveryUniverse:'leaders',scanning:false,newsLoading:false,provider:'Not configured'};
let toastTimeout=0;
let providerRetryAt=0;let feedPollBusy=false;
let newsController=null,discoveryQueued=false;
const monitor={enabled:false,timer:null,lastAlertKey:'',busy:false};
const toast=(message)=>{const el=$('toast');el.textContent=String(message).slice(0,250);el.hidden=false;clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>{el.hidden=true},4800)};
function readWatch(){let a;try{a=JSON.parse(localStorage.getItem('rf_v9_watch')||'null')}catch{}const clean=Array.isArray(a)?a.filter(x=>typeof x==='string').map(x=>x.toUpperCase()).filter(symbolOK):[];return [...new Set(clean.length?clean:['NVDA','TSLA','SHOP','AAPL','SPY'])].slice(0,6)}
function saveWatch(){try{localStorage.setItem('rf_v9_watch',JSON.stringify(state.watch))}catch{}}
function setTheme(v){
 // Keep the shared dark/light design tokens in sync across all Rangeform pages.
 window.RangeformTheme?.paint(v);
 document.body.dataset.theme=v==='dark'?'dark':'light';
 const themeMeta=document.querySelector('meta[name="theme-color"]');
 if(themeMeta)themeMeta.setAttribute('content',document.body.dataset.theme==='dark'?'#0e1116':'#f3f4f2');
 try{localStorage.setItem('rf_v9_theme',document.body.dataset.theme);localStorage.setItem('rangeform_theme',document.body.dataset.theme)}catch{}
 if($('settingsTheme'))$('settingsTheme').value=document.body.dataset.theme;
}
const create=(tag,className,text)=>{let el=document.createElement(tag);if(className)el.className=className;if(text!=null)el.textContent=String(text);return el};
async function request(url){
 const res=await fetch(url,{cache:'no-store',headers:{Accept:'application/json'}});
 let d;try{d=await res.json()}catch{throw Error('Received an invalid response.')}
 if(!res.ok||d.error){
  const e=new Error(d.error||d.note||'Request unavailable ('+res.status+')');
  e.code=d.code||'';e.retryAfterSeconds=Number(d.retry_after_seconds||res.headers.get('retry-after'))||65;
  if((e.code==='PROVIDER_RATE_LIMIT'||res.status===429)&&/api\/(analyze|opportunity|market-discovery)/.test(url)){
   providerRetryAt=Date.now()+e.retryAfterSeconds*1000;
   if(typeof setMonitor==='function')setMonitor(false);
   renderFeedHealth({state:'rate-limited',retry_after_seconds:e.retryAfterSeconds,note:'Twelve Data API credits exhausted. Paused automatic checks; wait before retrying.'});
  }
  throw e;
 }
 if(/api\/(analyze|opportunity|market-discovery)/.test(url))refreshFeedHealth();
 return d;
}
const oldRoutes={
  copilot:{page:'ai'},ai:{page:'ai'},
  radar:{page:'scanner'},market:{page:'overview'},
  risk:{page:'signals',focus:'riskAccount'},journal:{page:'signals',focus:'paperTitle'},
  backtest:{page:'signals',focus:'agentRoomTitle'}
};
const validPages=['overview','scanner','ai','daydesk','signals','news','settings','studio'];
const pageTitles={overview:'Overview',ai:'Research AI',signals:'Trade signals',scanner:'Opportunity scanner',news:'News & catalysts',settings:'Settings',studio:'Research Studio',daydesk:'Day Trading Desk'};
const focusTitles={assistantTitle:'Research AI',riskAccount:'Risk planner',paperTitle:'Paper journal',agentRoomTitle:'Specialist research'};
function routeToken(page,focus){
 if(page==='signals'&&focus==='riskAccount')return 'risk';
 if(page==='signals'&&focus==='paperTitle')return 'journal';
 if(page==='signals'&&focus==='agentRoomTitle')return 'backtest';
 return page;
}
let scannerMode='watchlist';
function setScannerMode(mode){
 const next=mode==='sample'?'sample':'watchlist';
 scannerMode=next;
 for(const button of $$('[data-scanner-mode]')){
  const active=button.dataset.scannerMode===next;
  button.classList.toggle('selected',active);
  button.setAttribute('aria-selected',String(active));
  button.tabIndex=active?0:-1;
 }
 const watch=$('scannerWatchlist'),sample=$('scannerSample');
 if(watch)watch.hidden=next!=='watchlist';
 if(sample)sample.hidden=next!=='sample';
}
function setPage(page,focus=null){
 if(!validPages.includes(page))return;
 state.view=page;state.focus=focus;
 if(page==='scanner'&&state.view!==undefined)setScannerMode('watchlist');
 document.body.dataset.view=page;
 $$('[data-section]').forEach(el=>el.classList.toggle('visible',el.dataset.section===page));
 $$('.nav-link[data-page]').forEach(el=>{
  const active=el.dataset.page===page&&(el.dataset.focus||null)===focus;
  el.classList.toggle('active',active);
  if(active)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
 });
 const label=focusTitles[focus]||pageTitles[page];
 document.title='Rangeform · '+label;
 if($('workspaceLocation'))$('workspaceLocation').textContent=label;
 if($('workspaceOverview'))$('workspaceOverview').hidden=(page==='overview'&&!focus);
 const token=routeToken(page,focus);
 if(location.hash!=='#'+token)history.pushState({rangeformRoute:token},'',location.pathname+location.search+'#'+token);
 closeNav();
 if(page==='news'&&!state.newsCache.has(state.newsCategory+'|'+$('newsQuery').value.trim()))loadNews();
 if(page==='signals'&&state.analysis)renderAnalysis(state.analysis);
 if(page==='settings')syncSettingsControls();
 // Every new workspace page opens at the top instead of jumping into an old
 // section far down the previous page. Subtools scroll only when requested.
 if(focus){
  requestAnimationFrame(()=>{
   const el=$(focus);if(el)el.closest('.card,.assistant-card,.paper-card')?.scrollIntoView({behavior:'instant',block:'start'});
  });
 }else{
  window.scrollTo({top:0,behavior:'instant'});
  document.scrollingElement?.scrollTo({top:0,behavior:'instant'});
 }
}
function routeFromHash(){
 const raw=location.hash.slice(1).toLowerCase();
 const legacy=oldRoutes[raw];
 if(legacy){setPage(legacy.page,legacy.focus||null);return}
 setPage(validPages.includes(raw)?raw:'overview');
}
function closeNav(){$('sidebar').classList.remove('open');$('navShade').hidden=true}
function initTheme(){let theme;try{theme=localStorage.getItem('rf_v9_theme')||localStorage.getItem('rangeform_theme')||'light'}catch{}setTheme(theme)}
const newsCategoryOptions=['all','earnings','rates','energy','canada','technology'];
function getLocalSetting(key,fallback){
 try{return localStorage.getItem(key)||fallback}catch{return fallback}
}
function putLocalSetting(key,value){
 try{localStorage.setItem(key,value)}catch{toast('This browser could not save your preference.')}
}
function initWorkspacePrefs(){
 const density=getLocalSetting('rf_news_density','comfortable');
 const category=getLocalSetting('rf_news_category','all');
 document.body.dataset.newsDensity=density==='compact'?'compact':'comfortable';
 state.newsCategory=newsCategoryOptions.includes(category)?category:'all';
 $$('[data-category]').forEach(el=>el.classList.toggle('selected',el.dataset.category===state.newsCategory));
 syncSettingsControls();
}
function syncSettingsControls(){
 if($('settingsTheme'))$('settingsTheme').value=document.body.dataset.theme;
 if($('settingsNewsDensity'))$('settingsNewsDensity').value=document.body.dataset.newsDensity||'comfortable';
 if($('settingsNewsCategory'))$('settingsNewsCategory').value=state.newsCategory;
}
function syncProviderSettings(message,configured){
 const dot=$('settingsProviderDot'),status=$('settingsProviderState'),description=$('settingsProviderDescription');
 if(!dot||!status||!description)return;
 dot.className='status-dot '+(configured?'green':'amber');
 status.textContent=configured?'Provider configured · historical bars': 'Feed unavailable or not enabled';
 description.textContent=message;
}
function localClock(){try{$('localTime').textContent=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Edmonton',hour:'numeric',minute:'2-digit'}).format(new Date())}catch{$('localTime').textContent='—'}}
function renderFeedHealth(status){
 const stateName=status?.state||'configured-unverified',configured=state.configured;
 const rate=stateName==='rate-limited',okay=stateName==='responding';
 if(rate&&status.retry_after_seconds)providerRetryAt=Math.max(providerRetryAt,Date.now()+status.retry_after_seconds*1000);
 const kind=okay?'green':rate?'red':'amber';
 const label=okay?'Historical bars checked':rate?'API quota exhausted':configured?'Feed not verified':'Feed not configured';
 for(const id of ['feedDot','sideStatusDot'])if($(id))$(id).className='status-dot '+kind;
 $('feedLabel').textContent=label;
 $('sideStatus').textContent=label;
 const details=rate?'Twelve Data HTTP 429 · '+Math.max(1,Math.ceil((providerRetryAt-Date.now())/60000))+' min until next retry.':okay?'Historical bars retrieved · not a live streaming quote.':configured?'API configured; response not yet verified.':'Add authorized provider credentials in Cloudflare.';
 $('sideStatusDetail').textContent=details;
 $('settingsProviderState').textContent=label;
 $('settingsProviderDot').className='status-dot '+kind;
 $('settingsProviderDescription').textContent=details+(status?.credits_left!=null?' · Provider credits remaining (last response): '+status.credits_left:'');
 $('signalFeedNotice').lastElementChild.textContent=rate?'Market-history quota reached. Do not treat a provider-enabled flag as live trading data.':okay?'Verified historical bars available. Confirm timestamp, exchange delay and spread.':'No successful verified market-data response. Research remains unavailable until checked.';
 $('providerBadge').title=label+' — '+details;
 if(rate){discoveryReset('Price-history provider temporarily limited. Check again after quota reset.');setMonitor(false)}
}
async function refreshFeedHealth(){
 if(feedPollBusy)return;
 feedPollBusy=true;
 try{
  const r=await fetch('/api/feed-state',{cache:'no-store'});
  const x=await r.json();
  if(r.ok)renderFeedHealth(x);
 }catch{if(state.configured)renderFeedHealth({state:'configured-unverified'})}
 finally{feedPollBusy=false}
}
async function loadProvider(){
 try{const p=await request('/api/status');state.configured=Boolean(p.twelvedata_enabled||p.finnhub_fallback_enabled);state.provider=p.twelvedata_enabled?'Twelve Data enabled':p.finnhub_fallback_enabled?'Finnhub authorized backup enabled':'No authorized bars';
  // Configuration is not verified live market access. Start amber, then inspect
  // the passive health endpoint without spending any more provider API credits.
  renderFeedHealth({state:state.configured?'configured-unverified':'not-configured'});
  $('sideStatusDetail').textContent=state.configured?'Bars may be delayed. Check timestamps.':'Connect a private provider in settings.';
  const detail=$('connectionDetails');detail.replaceChildren();
  detail.append(create('p','',state.configured?state.provider+' in Cloudflare. Completed historical bars are fetched on demand. Exchange permissions, delay and broker execution must be independently checked.':'Twelve Data is not enabled for chart analysis. You can still read public financial news. To unlock technical signals, connect an authorized API in Data & settings.'));
  $('signalFeedNotice').lastElementChild.textContent=state.configured?'Provider configured. Always check the completed bar timestamp, market status and execution spread.':'No verified market-data feed. Historical analysis and trades are unavailable until connected.';
  syncProviderSettings(state.configured?state.provider+' is enabled. Confirm recent bars and entitlements; this does not prove live quotes.':'No authorized historical price feed is enabled. Cloudflare server secrets are configured outside the browser.',state.configured);
  if(!state.configured)discoveryReset('No authorized price-data feed. Connect Twelve Data to enable discovery.');
  else discoveryReset('On-demand scanning is ready. Select Scan sample to avoid exhausting API credits automatically.');
  await refreshFeedHealth();
 }catch(e){syncProviderSettings('Could not check the server-side data connection: '+e.message,false);discoveryReset('Could not verify market-data configuration: '+e.message);$('feedLabel').textContent='Data status unavailable';$('sideStatus').textContent='Status unavailable';$('connectionDetails').textContent='Could not check provider settings: '+e.message}
}
// Fixed-universe discovery: never present research alignment as guaranteed profit.
function discoveryReset(note){
 state.discovery=null;const root=$('discoveryResults');root.replaceChildren();
 const row=create('tr'),cell=create('td','empty-inline',note);cell.colSpan=6;row.append(cell);root.append(row);
 $('discoveryStatus').textContent=note;$('discoveryTimestamp').textContent='No verified candidates';
 window.dispatchEvent(new CustomEvent('rangeform:discovery',{detail:{state:'unavailable',reason:note,items:[]}}));
}
function discoveryRender(result){
 state.discovery=result;
 $('discoveryStatus').textContent=result.scanned+' of '+result.universe_size+' symbols checked · '+(result.actionable||0)+' conditional watches.'+(result.rate_limited?' Provider credit limit reached; remaining symbols were not scanned.':' Not a whole-market scan.');
 if(result.rate_limited){providerRetryAt=Date.now()+Math.max(65,result.retry_after_seconds||65)*1000;refreshFeedHealth()}
 $('discoveryTimestamp').textContent='Checked '+stamp(result.checked_at)+' · '+(result.cache==='edge-cache'?'cached up to 10 min':'new analysis');
 const root=$('discoveryResults');root.replaceChildren();
 if(!result.items?.length){discoveryReset('No verified results. '+(result.errors?.[0]?.reason||'Check exchange coverage.'));return}
 for(const item of result.items){
  const tr=create('tr');tr.append(create('td','',item.symbol));
  const st=create('td'),label=item.status==='BUY_WATCH'?'Buy watch':item.status==='SELL_WATCH'?'Bearish watch':item.status==='WAIT_STALE'?'Historical only':'Wait';
  st.append(create('span','signal-tag '+(item.status==='BUY_WATCH'?'bull':item.status==='SELL_WATCH'?'bear':''),label));tr.append(st);
  tr.append(create('td','',item.quality_score==null?'—':item.quality_score+'/100'));
  tr.append(create('td','',item.bar_time?ageLabel(item.bar_time):'No timestamp'));
  const why=create('td','',item.supporting_patterns?.[0]?.name||item.reason||'No confirmed pattern');why.title=item.reason||'';tr.append(why);
  const cell=create('td'),button=create('button','cell-btn','Inspect ↗');button.type='button';button.onclick=()=>inspect(item.symbol);cell.append(button);tr.append(cell);root.append(tr);
 }
 window.dispatchEvent(new CustomEvent('rangeform:discovery',{detail:result}));
}
async function discoverMarket(){
 if(providerRetryAt>Date.now()){toast('Twelve Data quota cooldown active. Check again later; no market prices were invented.');return}
 if(state.discoveryLoading){discoveryQueued=true;return;}
 if(!state.configured){discoveryReset('No authorized price-data provider. Manual discovery is unavailable.');return}
 const target=state.discoveryUniverse;state.discoveryLoading=true;$('discoveryRefresh').disabled=true;$('discoveryRefresh').textContent='Checking sample…';
 try{
  const result=await request('/api/market-discovery?'+new URLSearchParams({universe:target}));
  if(target!==state.discoveryUniverse)return;
  discoveryRender(result);
 }catch(e){if(target===state.discoveryUniverse)discoveryReset('Market scan unavailable: '+e.message)}
 finally{state.discoveryLoading=false;$('discoveryRefresh').disabled=false;$('discoveryRefresh').textContent='Scan sample ↻';if(discoveryQueued){discoveryQueued=false;discoverMarket()}}
}
function scheduleDiscovery(){
 // Intentional: automatic six-ticker polling is disabled on small credit plans.
 // Keep manual scanning, server caching and truthful timestamps.
}

function renderWatch(){let root=$('watchList');root.replaceChildren();for(const symbol of state.watch){const row=create('div','watch-item'),open=create('button',''),rm=create('button','delete-symbol','×');open.type='button';open.append(create('strong','',symbol),create('small','',state.market.has(symbol)?money(state.market.get(symbol).last)+' · '+pct(state.market.get(symbol).change_pct):'Price not requested'));open.addEventListener('click',()=>inspect(symbol));rm.title='Remove '+symbol;rm.setAttribute('aria-label','Remove '+symbol);rm.addEventListener('click',()=>{state.watch=state.watch.filter(x=>x!==symbol);saveWatch();renderWatch()});row.append(open,rm);root.append(row)}}
function addWatch(){if($('watchNew'))return;const el=create('div','watch-item');el.id='watchNew';const input=create('input');input.maxLength=10;input.placeholder='Enter ticker';input.setAttribute('aria-label','New watchlist symbol');input.style.cssText='width:100%;border:1px solid var(--line);border-radius:8px;padding:9px;background:var(--card);color:var(--ink)';const done=create('button','cell-btn','Add');done.onclick=()=>{let sym=input.value.trim().toUpperCase();if(!symbolOK(sym)){toast('Please enter a valid ticker symbol.');return}if(!state.watch.includes(sym)&&state.watch.length>=6){toast('A watchlist scan supports up to six symbols.');return}state.watch=[...new Set([...state.watch,sym])];saveWatch();renderWatch()};input.addEventListener('keydown',e=>{if(e.key==='Enter')done.click();if(e.key==='Escape')el.remove()});el.append(input,done);$('watchList').append(el);input.focus()}
function assessment(x){const daily=x.interval==='1day',ms=Date.now()-Date.parse(x.last_bar_utc),fresh=Number.isFinite(ms)&&ms>=0&&ms<(daily?4.5*86400000:22*60000);const complete=x.data_quality==='complete-ohlcv'&&Array.isArray(x.bar_history)&&x.bar_history.length>=35;const score=Number(x.score);
let kind=!complete||!fresh?'wait':score>=65?'bull':score<=35?'bear':'wait';
return {kind,score:Number.isFinite(score)?score:null,fresh,complete,reason:!complete?'Validated OHLCV candles are missing.':!fresh?'Last completed bar is too old for a current setup.':kind==='bull'?'Bullish technical factors outweigh bearish factors.':kind==='bear'?'Bearish conditions dominate.':'Technical indicators disagree or lack strong alignment.'}}
function cacheKey(symbol,interval){return symbol+'|'+interval}
async function analyzeSymbol(symbol,interval='1day',force=false){if(!state.configured)throw Error('Private market-data provider is not enabled. Open Data & settings to connect it.');if(!symbolOK(symbol))throw Error('Please use a valid ticker symbol.');const key=cacheKey(symbol,interval);if(!force&&state.market.has(key))return state.market.get(key);const data=await request('/api/analyze?'+new URLSearchParams({symbol,source:'twelvedata',interval}));if(data.symbol!==symbol||!['twelvedata','finnhub-backup'].includes(data.source)||!Array.isArray(data.bar_history)||!Number.isFinite(Number(data.last))||!Number.isFinite(Date.parse(data.last_bar_utc)))throw Error('Provider analysis was incomplete or unverified.');state.market.set(key,data);if(interval==='1day')state.market.set(symbol,data);return data}
function setRow(root,symbol,x){const tr=create('tr');const result=x&&!x.error?assessment(x):null;const label=!x?'Not scanned':x.error?'Unavailable':result.kind==='bull'?'Bullish watch':result.kind==='bear'?'Bearish watch':result.fresh?'Wait':'Historical only';const td=(value,tag='td')=>{const el=create(tag,'',value);tr.append(el);return el};let asset=td(symbol);asset.append(create('small','',x?.error||'Completed bars'));if(root.id==='overviewResults'){const dir=td('');dir.append(create('span','signal-tag '+(result?.kind||''),label));td(result?.score!=null?result.score+'/100':'—');td(x?.last_bar_utc?ageLabel(x.last_bar_utc):'—');const last=td('');const b=create('button','cell-btn','Inspect ↗');b.onclick=()=>inspect(symbol);b.disabled=!x||Boolean(x.error);last.append(b)}else{td(x&&!x.error?money(x.last):'—');const dir=td('');dir.append(create('span','signal-tag '+(result?.kind||''),label));td(result?.score!=null?result.score+'/100':'—');td(x?.last_bar_utc?stamp(x.last_bar_utc):'—');const last=td('');const b=create('button','cell-btn','View chart ↗');b.onclick=()=>inspect(symbol);b.disabled=!x||Boolean(x.error);last.append(b)}root.append(tr)}
function renderScan(rows){
 const summary=$('overviewLatestStatus');
 if(summary){
  const success=rows.filter(([,result])=>result&&!result.error).length;
  summary.textContent=rows.length?success+' of '+rows.length+' symbols returned dated evidence. Review the scan details.':'No verified scan yet. Open Opportunity Scanner to begin.';
 }
 for(const id of ['scannerResults','overviewResults']){let el=$(id);el.replaceChildren();if(!rows.length){let row=create('tr'),cell=create('td','empty-inline','No real provider results available.');cell.colSpan=id==='scannerResults'?6:5;row.append(cell);el.append(row)}else for(const [sym,x] of rows)setRow(el,sym,x)}renderWatch();let loaded=rows.filter(([,x])=>x&&!x.error).length;$('scanSummary').textContent=loaded+' of '+rows.length+' symbols returned dated historical evidence. Technical scores are NOT win probabilities.'}
async function scan(){if(state.scanning)return;if(!state.configured){toast('Connect a permitted Twelve Data feed before scanning.');setPage('signals');return}state.scanning=true;for(const id of ['scanButton']){$(id).disabled=true;$(id).textContent='Analyzing verified bars…'}
const results=[];for(let i=0;i<state.watch.length;i++){
 const sym=state.watch[i];
 try{const x=await analyzeSymbol(sym,'1day');results.push([sym,x])}
 catch(e){
  results.push([sym,{error:e.message}]);
  if(e.code==='PROVIDER_RATE_LIMIT'){
   for(const rest of state.watch.slice(i+1))results.push([rest,{error:'Not checked · provider cooldown'}]);
   renderScan(results);break;
  }
 }
 renderScan(results)
}
results.sort((a,b)=>{const sa=a[1]?.score, sb=b[1]?.score;return (Number.isFinite(sb)?sb:-1)-(Number.isFinite(sa)?sa:-1)});renderScan(results);
for(const sym of ['SPY','NVDA','TSLA','SHOP']){const x=state.market.get(sym);const q=document.querySelector('[data-quote="'+sym+'"]'),delta=document.querySelector('[data-change="'+sym+'"]');if(x){q.textContent=money(x.last);delta.textContent=pct(x.change_pct)+' · '+ageLabel(x.last_bar_utc);delta.className=Number(x.change_pct)>=0?'positive':'negative'}}
state.scanning=false;for(const id of ['scanButton']){$(id).disabled=false;$(id).innerHTML=id==='scanButton'?'Run watchlist scan ↗':'Open Opportunity Scanner <span>↗</span>'}
toast(results.filter(x=>!x[1]?.error).length+' of '+results.length+' symbols analyzed. Review data age before acting.')}
async function inspect(sym){setMonitor(false);state.symbol=sym;$('symbolInput').value=sym;setPage('signals');await runAnalysis()}
function clearAnalysis(message){$('priceKey').hidden=$('pricePeriod').hidden=true;$('priceChart').rfSeries=null;$('priceChart').dispatchEvent(new Event('rf-series'));state.analysis=null;state.opportunity=null;state.agentRoom=null;resetAgentRoom(message);resetOpportunity(message);
 window.dispatchEvent(new CustomEvent('rangeform:agent-report',{detail:{analysis:null,opportunity:null,agent_room:null}}));$('selectedPrice').textContent='—';$('selectedChange').textContent='Awaiting completed price bars';$('lastBarTime').textContent='—';$('indicatorScore').textContent='—';$('verdictCard').className='card verdict-card';$('verdictText').textContent=/429|quota|rate.limit|credit limit/i.test(message)?'DATA TEMPORARILY LIMITED':'MARKET DATA UNAVAILABLE';$('verdictDetail').textContent=message;$('verdictFactors').textContent='No verified technical evidence. No trade levels will be invented.';$('evidenceText').textContent='The model requires real completed candles and a valid provider response.';$('longCondition').textContent='Connect validated candles to determine a buy-watch trigger.';$('shortCondition').textContent='Connect validated candles to determine a bearish invalidation.';$('waitCondition').textContent='Avoid trading without fresh, verified market data.';$('chartPlaceholder').hidden=false;$('riskResults').textContent='Entry, stop and position size require valid completed bars.'}
async function runAnalysis(options={}){if(monitor.busy)return;
 if(providerRetryAt>Date.now()){if(!options?.silent)toast('Provider quota paused. Retry after the cooldown shown in Settings.');return}const silent=options?.silent===true;
 const symbol=$('symbolInput').value.trim().toUpperCase(),interval=$('barInterval').value;
 if(!symbolOK(symbol)){if(!silent)toast('Enter a valid ticker such as NVDA or SHOP.');return}
 if(!state.configured){if(!silent)toast('Connect authorized market data before running an opportunity check.');clearAnalysis('No authorized data connection.');return}
 state.symbol=symbol;monitor.busy=true;$('selectedSymbol').textContent=symbol;
 $('analyzeBtn').disabled=true;$('analyzeBtn').textContent='Checking evidence…';
 try{
  const payload=await request('/api/opportunity?'+new URLSearchParams({symbol,interval,news:'1'}));
  if(payload.analysis?.symbol!==symbol||!['twelvedata','finnhub-backup'].includes(payload.analysis?.source)||!payload.opportunity)
   throw Error('Provider response missing verified market evidence.');
  // Ignore late results after a symbol or interval change.
  if($('symbolInput').value.trim().toUpperCase()!==symbol||$('barInterval').value!==interval)return;
  const previous=state.opportunity;state.analysis=payload.analysis;state.opportunity=payload.opportunity;state.agentRoom=payload.agent_room||null;
  state.market.set(cacheKey(symbol,interval),payload.analysis);
  renderAnalysis(payload.analysis);renderOpportunity(payload.opportunity,payload.agent_room);renderAgentRoom(payload.agent_room);
  window.dispatchEvent(new CustomEvent('rangeform:agent-report',{detail:{analysis:payload.analysis,opportunity:payload.opportunity,agent_room:payload.agent_room}}));
  const signal=payload.opportunity;
  const key=[signal.symbol,signal.status,signal.last_completed_bar_utc].join('|');
  const actionableWatch=['BUY_WATCH','SELL_WATCH'].includes(payload.agent_room?.verdict);
  if(monitor.enabled&&actionableWatch&&key!==monitor.lastAlertKey&&(!previous||previous.status!==signal.status||previous.last_completed_bar_utc!==signal.last_completed_bar_utc)){
   monitor.lastAlertKey=key;toast(signal.symbol+': '+(signal.status==='BUY_WATCH'?'bullish':'bearish')+' pattern watch. Confirm with your broker before acting.');
  }
 }catch(e){clearAnalysis(e.message);if(!silent)toast(e.message)}
 finally{monitor.busy=false;$('analyzeBtn').disabled=false;$('analyzeBtn').textContent='Analyze ↗'}
}
function resetOpportunity(message){
 $('monitorChecked').textContent='Not checked';
 $('monitorStatus').textContent=message||'No confirmed opportunity. Verify market data before trading.';
 $('patternStatus').textContent='No verified setup';
 $('patternStatus').className='signal-tag';
 $('openingHigh').textContent='—';$('openingLow').textContent='—';$('confirmedVolume').textContent='—';
 $('patternExplanation').textContent='Only 9:30–10:00 ET completed intraday candles can establish an opening range.';
 $('catalystStatus').textContent='News is independently sourced and may be delayed.';
 $('catalystList').replaceChildren();$('catalystList').append(create('p','', 'No verified news context loaded.'));
 $('volumeProfile').replaceChildren();$('volumeProfile').append(create('p','', 'No historical candle volume loaded.'));
}
// All agent votes are computed on the server from independently retrieved bars.
// UI filters never change the supervisor, safety blocks or trade eligibility.
function resetAgentRoom(reason){
 const grid=$('agentRoomGrid');if(!grid)return;
 grid.replaceChildren();
 grid.append(create('p','subtle-note',reason||'No specialist report loaded.'));
 $('agentRoomVerdict').textContent='Awaiting data';$('agentRoomVerdict').className='signal-tag';
 $('agentRoomSummary').textContent='No verified specialist evidence.';
 $('agentRoomVeto').hidden=true;$('agentRoomVeto').textContent='';headlineSupervisor(null);
}
function headlineSupervisor(report){
 const h=$('supervisorHeadline'),p=$('supervisorOneLine');if(!h||!p)return;
 const status=report?.verdict||'WAIT';
 h.textContent=status==='BUY_WATCH'?'SUPERVISOR · BUY WATCH':status==='SELL_WATCH'?'SUPERVISOR · BEARISH WATCH':'SUPERVISOR · WAIT';
 h.className='supervisor-status '+(status==='BUY_WATCH'?'bull':status==='SELL_WATCH'?'bear':'');
 p.textContent=report?.next_step||'Missing or stale market evidence. No executable signal.';
}
function renderAgentRoom(report){
 if(!report?.agents){resetAgentRoom('Agent report unavailable. No multi-agent confirmation is claimed.');return}
 const result=report.verdict||'WAIT';headlineSupervisor(report);
 $('agentRoomVerdict').textContent=result==='BUY_WATCH'?'BUY WATCH':result==='SELL_WATCH'?'BEARISH WATCH':'WAIT';
 $('agentRoomVerdict').className='signal-tag '+(result==='BUY_WATCH'?'bull':result==='SELL_WATCH'?'bear':'');
 $('agentRoomSummary').textContent=report.specialist_count+' specialist checks · '+report.available_votes+' evidenced votes · '+report.abstentions+' unavailable · '+report.agreement_pct+'% directional agreement · consensus '+(report.score>0?'+':'')+report.score+'. Agreement is not profit probability.';
 const warnings=$('agentRoomVeto');warnings.replaceChildren();warnings.hidden=!(report.vetoes?.length);
 for(const v of report.vetoes||[])warnings.append(create('p','',v.agent+': '+v.reason));
 const root=$('agentRoomGrid');root.replaceChildren();
 const selected=state.agentFilter||'all';
 const visible=report.agents.filter(a=>selected==='all'||(selected==='unavailable'?a.state==='unavailable':a.group===selected));
 if(!visible.length)root.append(create('p','subtle-note','No specialists match this filter.'));
 for(const a of visible){
  const item=create('div','agent-tile'),top=create('div','agent-tile-head');
  top.append(create('strong','',a.name),create('span','agent-pill '+a.state,String(a.state).toUpperCase()));
  item.append(top,create('p','',a.note||'No evidence available'));
  if(typeof a.vote==='number')item.append(create('small','', 'Directional vote '+(a.vote>0?'+':'')+a.vote+' / 100 · rule weight '+a.weight));
  if(a.veto)item.append(create('strong','agent-block','BLOCKS ENTRY: '+a.veto));
  root.append(item);
 }
}
function bindAgentFilters(){
 document.querySelectorAll('[data-agent-filter]').forEach(button=>button.onclick=()=>{
  state.agentFilter=button.dataset.agentFilter;
  document.querySelectorAll('[data-agent-filter]').forEach(b=>{
   const selected=b===button;b.classList.toggle('selected',selected);
   b.setAttribute('aria-pressed',String(selected));
  });
  if(state.agentRoom)renderAgentRoom(state.agentRoom);
 });
}
function renderOpportunity(op,room){
 const status=room?.verdict==='WAIT'?'WAIT':op.status;
 const condition=status==='BUY_WATCH'?'Bullish watch':status==='SELL_WATCH'?'Bearish watch':status==='WAIT'?'No pattern confirmed':status==='WAIT_STALE'?'Not current':'Data unavailable';
 $('monitorStatus').textContent=condition+' · '+op.explanation;
 $('monitorChecked').textContent='Checked '+stamp(op.as_of)+' · '+(op.market_session==='regular-us-equity-session'?'US session':'outside US session');
 $('patternStatus').className='signal-tag '+(status==='BUY_WATCH'?'bull':status==='SELL_WATCH'?'bear':'');
 $('patternStatus').textContent=condition;
 $('openingHigh').textContent=op.opening_range?.state==='ready'?money(op.opening_range.high):'—';
 $('openingLow').textContent=op.opening_range?.state==='ready'?money(op.opening_range.low):'—';
 const v=(op.observations||[]).find(o=>o.name==='Volume');
 $('confirmedVolume').textContent=v?.description?.split(';')[0]||'Unverified';
 $('patternExplanation').textContent=op.opening_range?.note||('Opening range: '+(op.opening_range?.window||'needs intraday bars')+'. '+op.explanation);
 const news=op.news||{},items=Array.isArray(news.stories)?news.stories:[],root=$('catalystList');
 $('catalystStatus').textContent=news.state==='unverified'?'Publisher feed unavailable or unverified; do not infer a news catalyst.':'Publisher news: '+items.length+' relevant headlines. '+(news.recent_headlines_24h||0)+' dated within 24h. Sentiment and market reaction are NOT verified.';
 root.replaceChildren();
 if(!items.length)root.append(create('p','',news.state==='unverified'?'Could not verify news. No article or sentiment was invented.':'No matching dated headlines were returned.'));
 for(const item of items){
  const card=create('div','catalyst-item'),name=create('strong','',item.title),meta=create('small','',item.source+' · '+stamp(item.date));
  if(item.url){const link=create('a');link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';link.append(name);card.append(link)}else card.append(name);
  card.append(meta);root.append(card);
 }
 const volume=$('volumeProfile');volume.replaceChildren();
 if(op.volume_profile?.state!=='historical-proxy')volume.append(create('p','','Historical candle volume is unavailable.'));
 else for(const bin of (op.volume_profile.bins||[]).slice().reverse()){
  const bar=create('div','volume-row'),price=create('span','',money(bin.price)),track=create('div','volume-track'),fill=create('div','volume-fill');
  fill.style.width=Math.max(0,Math.min(100,Number(bin.relative_intensity)||0))+'%';
  track.append(fill);bar.append(price,track);volume.append(bar);
 }
 // Historical indicators and breakout confirmation are not a broker-executable signal.
 const color=status==='BUY_WATCH'?'bull':status==='SELL_WATCH'?'bear':'';
 $('verdictCard').className='card verdict-card '+color;
 $('verdictText').textContent=status==='BUY_WATCH'?'BUY WATCH · CHECK BROKER':status==='SELL_WATCH'?'SELL WATCH · CHECK BROKER':'WAIT · NO CURRENT TRADE';
 $('verdictDetail').textContent=room?.verdict==='WAIT'&&['BUY_WATCH','SELL_WATCH'].includes(op.status)?'Underlying pattern was rejected by the specialist supervisor. '+room.next_step:op.explanation;
 $('waitCondition').textContent=op.market_session!=='regular-us-equity-session'?'US regular market session is closed. This is historical research, not a current entry.':op.explanation;
 if(op.plan&&status!=='WAIT'){$('longCondition').textContent=op.plan.direction==='long'?'Conditional bullish reference entry '+money(op.plan.reference_entry)+'; invalidation '+money(op.plan.invalidation)+'. Confirm broker spread and news.':'Bullish entry not confirmed.';
 $('shortCondition').textContent=op.plan.direction!=='long'?'Bearish watch around '+money(op.plan.reference_entry)+' with invalidation '+money(op.plan.invalidation)+'. Not an automatic short.':'Bearish entry not confirmed.'}
 renderRisk();
}
function setMonitor(enabled){
 monitor.enabled=Boolean(enabled)&&state.configured;
 if(monitor.timer){clearInterval(monitor.timer);monitor.timer=null}
 if(monitor.enabled&&providerRetryAt>Date.now()){monitor.enabled=false;toast('Automatic checks paused until the provider quota resets.')}
 if(monitor.enabled)monitor.timer=setInterval(()=>{
  if(!document.hidden&&state.view==='signals'&&!monitor.busy&&providerRetryAt<=Date.now())runAnalysis({silent:true});
 },60000);
 $('monitorToggle').setAttribute('aria-pressed',String(monitor.enabled));
 $('monitorToggle').textContent=monitor.enabled?'Auto-check: every 60s':'Auto-check: off';
 if(monitor.enabled)toast('Checks every 60 seconds only while this page is open and visible. Not a live streaming feed or background alert.');
}
function renderAnalysis(x){if(!x||x.symbol!==state.symbol)return;const r=assessment(x),ind=x.indicators||{},hi=Number(ind.resistance20),lo=Number(ind.support20),rv=Number(ind.rel_volume);const positive=r.kind==='bull',negative=r.kind==='bear';
$('selectedSymbol').textContent=x.symbol;$('selectedPrice').textContent=money(x.last);$('selectedChange').textContent=pct(x.change_pct)+' vs previous completed bar';$('selectedChange').className=Number(x.change_pct)>=0?'positive':'negative';$('lastBarTime').textContent=stamp(x.last_bar_utc);$('indicatorScore').textContent=(r.score??'—')+'/100';$('verdictCard').className='card verdict-card '+r.kind;$('verdictText').textContent=!r.complete?'INSUFFICIENT DATA':!r.fresh?'WAIT · STALE DATA':positive?'BUY WATCH · NOT AN ORDER':negative?'BEARISH WATCH':'WAIT · NO CONFIRMED SETUP';$('verdictDetail').textContent=r.reason+' A trade requires confirmation using a current broker quote, spread and catalyst check.';
const list=$('verdictFactors');list.replaceChildren();let components=(x.components||[]).slice().sort((a,b)=>Math.abs(b.impact)-Math.abs(a.impact)).slice(0,3);if(!components.length)list.append(create('div','','No valid indicator breakdown.'));for(const c of components)list.append(create('div','',c.name+': '+(Number(c.impact)>0?'+':'')+c.impact+' alignment points.'));
$('longCondition').textContent=Number.isFinite(hi)?'Consider a bullish watch after a completed candle closes ABOVE '+money(hi)+' with relative volume ≥ 1.15× and a current spread/quote check.':'Historical resistance unavailable.';
$('shortCondition').textContent=Number.isFinite(lo)?'Review bearish/exit risk after a completed candle closes BELOW '+money(lo)+' on increased volume. Shorting has additional risks.':'Historical support unavailable.';
$('waitCondition').textContent=!r.fresh?'Last bar '+ageLabel(x.last_bar_utc)+'. No current entry based on stale information.':Number.isFinite(hi)&&Number.isFinite(lo)?'Wait while price remains inside '+money(lo)+' – '+money(hi)+' or volume and trend disagree.':'Wait for complete market data.';
const expl=$('evidenceText');expl.replaceChildren();expl.append(create('p','',x.symbol+' on '+x.interval+': alignment '+x.score+'/100 based on historical bars from Twelve Data. Last completed bar '+stamp(x.last_bar_utc)+'. This is not a calibrated chance of success.'));
for(const c of (x.components||[]).slice(0,6)){expl.append(create('div','evidence-row',(Number(c.impact)>0?'+':'')+c.impact+' · '+c.name+' — '+(c.reason||'Historical technical factor')))}
if(rv!=null&&Number.isFinite(rv))expl.append(create('p','','Relative volume: '+number(rv,2)+'× average. Breakout participation should be checked independently.'));
$('chartPlaceholder').hidden=false;try{drawChart(x);$('chartPlaceholder').hidden=true}catch{$('priceKey').hidden=$('pricePeriod').hidden=true;$('priceChart').rfSeries=null;$('priceChart').dispatchEvent(new Event('rf-series'));$('chartPlaceholder').hidden=false}
renderRisk()}
function renderRisk(){const x=state.analysis,root=$('riskResults');root.replaceChildren();if(!x||x.data_quality!=='complete-ohlcv'){root.append(create('p','','Validated OHLCV and a scenario are needed for a hypothetical plan.'));return}
if(state.opportunity?.status!=='BUY_WATCH'||state.agentRoom?.verdict!=='BUY_WATCH'||state.opportunity?.plan?.direction!=='long'){
 root.append(create('p','','No confirmed bullish watch. The calculator does not present stale price levels as a current trade plan. Use the separate Risk Planner for hypothetical examples.'));
 return;
}
const equity=Number($('riskAccount').value),risk=Number($('riskPercent').value),price=Number(x.last),ind=x.indicators||{},support=Number(ind.support20),atr=Number(ind.atr14);
if(!Number.isFinite(equity)||equity<=0||equity>1000000000||!Number.isFinite(risk)||risk<=0||risk>1){root.append(create('p','','Enter a positive account value and trade risk from 0.1% to 1%.'));return}
const stop=Number(state.opportunity.plan.invalidation);if(!Number.isFinite(stop)||stop<=0||stop>=price){root.append(create('p','','Unable to derive a valid hypothetical long stop from historical support.'));return}
const shares=Math.floor(Math.min((equity*risk/100)/(price-stop),equity/price)),target=price+2*(price-stop);
const grid=create('div','risk-summary-grid');for(const [name,value] of [['Reference entry',money(price)],['Example stop',money(stop)],['Hypothetical target (2R)',money(target)],['Max shares (cash only)',String(Math.max(0,shares))],['Planned risk',money(shares*(price-stop))],['Reward : risk','2 : 1 before costs']]){const cell=create('div');cell.append(create('small','',name),create('strong','',value));grid.append(cell)}root.append(grid,create('p','', 'These are hypothetical levels based on the last completed bar. Stop gaps, commissions, currency and slippage can change losses.'))}
function drawChart(x){const canvas=$('priceChart'),parent=canvas.parentElement;const bars=(x.bar_history||[]).slice(-74).filter(b=>[b.open,b.high,b.low,b.close].every(v=>Number.isFinite(Number(v))));if(bars.length<10)throw Error('No candlestick history');canvas.rfSeries={rows:x.bar_history,title:x.symbol+' · '+x.interval};canvas.dispatchEvent(new Event('rf-series'));const cssW=parent.clientWidth,cssH=parent.clientHeight;if(cssW<30)return;const dpr=Math.min(3,window.devicePixelRatio||1);
 canvas.width=Math.round(cssW*dpr);canvas.height=Math.round(cssH*dpr);
 const ctx=canvas.getContext('2d');ctx.scale(dpr,dpr);
 const w=cssW,h=cssH,left=8,top=17,volumeHeight=38,priceBottom=h-46-volumeHeight;
 const min=Math.min(...bars.map(b=>Number(b.low))),max=Math.max(...bars.map(b=>Number(b.high)));
 const span=max-min||Math.abs(max)*.01||.01,pad=span*.12;
 const maximumVolume=Math.max(1,...bars.map(b=>Number(b.volume)||0));
 const digits=Math.min(10,Math.max(2,Math.ceil(-Math.log10(span/8))));
 const fmt=v=>number(v,digits);
 const colors={up:css('--green'),down:css('--red'),grid:css('--line'),label:css('--secondary'),res:'#5286c4'};
 ctx.font='500 12px system-ui, sans-serif';ctx.textBaseline='middle';
 const scaleWidth=Math.min(w*.38,Math.max(...[max+pad,min-pad].map(v=>ctx.measureText(fmt(v)).width))+18);
 const plotRight=w-scaleWidth,width=(plotRight-left)/bars.length;
 const y=v=>top+(max+pad-v)/(span+pad*2)*(priceBottom-top);
 function horizontal(Y,color){
  ctx.strokeStyle=color;ctx.beginPath();ctx.moveTo(left,Y);ctx.lineTo(plotRight,Y);ctx.stroke();
 }
 ctx.textAlign='right';ctx.fillStyle=colors.label;
 for(let i=0;i<5;i++){
  const Y=top+i*(priceBottom-top)/4;
  horizontal(Y,colors.grid);
  ctx.fillText(fmt(max+pad-i*(span+2*pad)/4),w-7,Y,scaleWidth-12);
 }
 bars.forEach((b,i)=>{
  const cx=left+(i+.5)*width,o=y(b.open),c=y(b.close),bw=Math.max(1,Math.min(width*.68,10));
  ctx.strokeStyle=ctx.fillStyle=Number(b.close)>=Number(b.open)?colors.up:colors.down;
  ctx.beginPath();ctx.moveTo(cx,y(b.high));ctx.lineTo(cx,y(b.low));ctx.stroke();
  ctx.fillRect(cx-bw/2,Math.min(o,c),bw,Math.max(1,Math.abs(c-o)));
  const v=Math.max(0,Number(b.volume)||0);
  ctx.globalAlpha=.38;
  ctx.fillRect(cx-bw/2,priceBottom+volumeHeight+12,bw,-v/maximumVolume*volumeHeight);
  ctx.globalAlpha=1;
 });
 const key=$('priceKey'),period=$('pricePeriod'),wasOpen=!!key.querySelector('details[open]');
 key.replaceChildren();
 for(const [raw,color,name] of [[x.indicators?.resistance20,colors.res,'Prior high'],[x.indicators?.support20,colors.down,'Prior low']]){
  if(raw==null||raw===''||!Number.isFinite(+raw))continue;
  const item=create('div'),dash=create('i');
  if(+raw>=min-pad&&+raw<=max+pad){
   ctx.setLineDash([5,4]);horizontal(y(+raw),color);ctx.setLineDash([]);
   dash.style.borderColor=color;item.append(dash);
  }
  item.append(name,create('strong','',fmt(+raw)));key.append(item);
 }
 const last=Number(bars.at(-1).close),atr=Number(x.indicators?.atr14);
 if(Number.isFinite(atr)&&atr>0){
  const example=create('details');
  example.append(create('summary','','Example price moves'),
   create('p','','The last close was '+fmt(last)+'. A move of '+fmt(atr)+' would take the price up to '+fmt(last+atr)+' or down to '+fmt(last-atr)+'.'),
   create('p','','The example uses the average true range over 14 candles, a measure of price movement. It is not a forecast.'));
  example.open=wasOpen;
  key.append(example);
 }
 key.hidden=!key.childElementCount;
 const dates=bars.map(b=>{
  const t=b.time??b.timestamp;
  const d=new Date(typeof t==='number'&&t<1e11?t*1000:t);
  return t!=null&&Number.isFinite(+d)?d:null;
 });
 const day=d=>d.toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
 const clock=d=>d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'});
 const first=dates[0],end=dates.at(-1),same=first&&end&&first.toISOString().slice(0,10)===end.toISOString().slice(0,10);
 const when=first&&end?(same?day(first):day(first)+' – '+day(end))+' · UTC':'';
 period.textContent=[x.symbol,when,'Completed candles only'].filter(Boolean).join(' · ');
 period.hidden=false;
 const slots=Math.max(2,Math.min(6,Math.floor((plotRight-left)/58)));
 ctx.textAlign='center';ctx.fillStyle=colors.label;
 const seen=new Set();let edge=0;
 for(let i=0;i<slots;i++){
  const idx=Math.round(i*(dates.length-1)/(slots-1)),d=dates[idx];if(!d)continue;
  const label=same?clock(d):day(d),half=ctx.measureText(label).width/2;
  const px=Math.max(left+half,Math.min(plotRight-half,left+(idx+.5)*width));
  if(seen.has(label)||px-half<edge)continue;
  ctx.fillText(label,px,h-15);seen.add(label);edge=px+half+7;
 }
}
const css=name=>getComputedStyle(document.body).getPropertyValue(name).trim();
function dateString(t){try{return new Date(t).toLocaleDateString('en-CA',{month:'short',day:'numeric'})}catch{return 'Unknown date'}}
async function loadNews(force=false){
 const category=state.newsCategory,q=$('newsQuery').value.trim(),key=category+'|'+q;
 // Cancel stale requests immediately when the user selects another category.
 if(newsController){newsController.abort();newsController=null}
 if(!force&&state.newsCache.has(key)){renderNews(state.newsCache.get(key));return}
 const controller=new AbortController();newsController=controller;state.newsLoading=true;
 $('newsItems').replaceChildren();$('newsItems').append(create('p','empty-inline','Checking '+category+' publisher feeds…'));
 $('newsHeading').textContent=(category==='all'?'All markets':category.charAt(0).toUpperCase()+category.slice(1))+' headlines';
 try{
  const response=await fetch('/api/news?'+new URLSearchParams({category,q,region:'CA'}),{signal:controller.signal,cache:'no-store',headers:{Accept:'application/json'}});
  let data;try{data=await response.json()}catch{throw Error('Invalid publisher-feed response.')}
  if(!response.ok||data.error)throw Error(data.error||'Publisher feeds unavailable');
  state.newsCache.set(key,data);
  if(newsController===controller&&state.newsCategory===category&&$('newsQuery').value.trim()===q)renderNews(data);
 }catch(e){
  if(e.name==='AbortError'||newsController!==controller)return;
  $('newsItems').replaceChildren();$('newsItems').append(create('p','empty-inline','News unavailable: '+e.message+' Try another filter or search.'));
  $('newsChecked').textContent='Source unavailable';
 }finally{if(newsController===controller){newsController=null;state.newsLoading=false}}
}
function renderNews(data){
 $('newsChecked').textContent='Checked '+dateString(data.as_of)+' · '+(data.sources_ok||0)+'/'+(data.sources_total||0)+' feeds';
 const root=$('newsItems');root.replaceChildren();
 if(!data.items?.length){root.append(create('p','empty-inline',data.note||'No recent articles matched this search.'));return}
 for(const item of data.items){
  // Publisher URLs only; never put untrusted RSS text into innerHTML.
  if(!/^https:\/\//.test(item.url||''))continue;
  const card=create('article','news-item');
  const content=create('div','news-item-content');
  const meta=create('div','story-meta');
  meta.append(create('span','',item.topic||'MARKETS'),create('span','',ageLabel(item.date)),create('span','',item.source||'Publisher'));
  const heading=create('h3');
  const titleLink=create('a','story-link',item.title);
  titleLink.href=item.url;titleLink.target='_blank';titleLink.rel='noopener noreferrer';
  heading.append(titleLink);
  const actions=create('div','story-actions');
  const original=create('a','story-original','Read article ↗');
  original.href=item.url;original.target='_blank';original.rel='noopener noreferrer';
  const details=create('button','story-context-toggle','Source & timing');
  details.type='button';details.setAttribute('aria-expanded','false');
  details.setAttribute('aria-label','Show publisher and timing for '+item.title);
  const info=create('div','story-context-panel');
  info.hidden=true;
  info.append(create('strong','',item.source||'Original publisher'));
  info.append(create('p','', 'Published '+stamp(item.date)+'. Check the original article for context. This headline alone is not a trade signal.'));
  const originalInline=create('a','story-original','Open original source ↗');
  originalInline.href=item.url;originalInline.target='_blank';originalInline.rel='noopener noreferrer';
  info.append(originalInline);
  details.onclick=()=>{
   const open=details.getAttribute('aria-expanded')==='true';
   document.querySelectorAll('.story-context-toggle[aria-expanded="true"]').forEach(b=>{
    b.setAttribute('aria-expanded','false');b.textContent='Source & timing';
   });
   document.querySelectorAll('.story-context-panel').forEach(p=>p.hidden=true);
   info.hidden=open;
   details.setAttribute('aria-expanded',String(!open));
   details.textContent=open?'Source & timing':'Hide source info';
   if(!open)selectArticle(item);
  };
  actions.append(original,details);
  content.append(meta,heading,actions,info);
  card.append(content);
  root.append(card);
 }
}
function selectArticle(item){
 $('articleContextTitle').textContent=item.title;
 $('articleContext').textContent=(item.source||'Publisher')+' · published '+stamp(item.date)+'. Check the publisher and price reaction before drawing a conclusion; the headline alone is not a trading signal.';
 const link=$('articleOriginal');link.href=item.url;link.hidden=false;
}
function bind(){initTheme();initWorkspacePrefs();state.watch=readWatch();renderWatch();bindAgentFilters();$('showAgentRoom')?.addEventListener('click',()=>$('agentRoomTitle')?.scrollIntoView({behavior:'smooth',block:'start'}));scheduleDiscovery();localClock();setInterval(localClock,60000);
$$('[data-page]').forEach(el=>el.addEventListener('click',()=>setPage(el.dataset.page,el.dataset.focus||null)));
$$('[data-scanner-mode]').forEach(el=>{
 el.addEventListener('click',()=>setScannerMode(el.dataset.scannerMode));
 el.addEventListener('keydown',event=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
  event.preventDefault();
  const next=event.key==='ArrowLeft'||event.key==='Home'?'watchlist':'sample';
  setScannerMode(next);
  $(next==='watchlist'?'scannerTabWatchlist':'scannerTabSample')?.focus();
 });
});
$('workspaceOverview')?.addEventListener('click',()=>setPage('overview'));
$('mobileMenu').onclick=()=>{$('sidebar').classList.toggle('open');$('navShade').hidden=!$('sidebar').classList.contains('open')};$('navShade').onclick=closeNav;
$('themeToggle').onclick=()=>setTheme(document.body.dataset.theme==='dark'?'light':'dark');
$('providerBadge').onclick=()=>setPage('settings');
$('globalSearch').addEventListener('keydown',e=>{if(e.key==='Enter'){let sym=e.target.value.trim().toUpperCase();if(!symbolOK(sym)){toast('Enter a symbol like NVDA or SHOP');return}inspect(sym)}});
$('symbolInput').addEventListener('keydown',e=>{if(e.key==='Enter')runAnalysis()});
$('analyzeBtn').onclick=runAnalysis;$('monitorRefresh').onclick=()=>runAnalysis();
 $('monitorToggle').onclick=()=>setMonitor(!monitor.enabled);
$('barInterval').onchange=()=>{setMonitor(false);clearAnalysis('Interval changed. Analyze again to load valid bars.')};
$('overviewScan').onclick=()=>setPage('scanner');$('scanButton').onclick=scan;$('watchAdd').onclick=addWatch;
$('discoveryRefresh').onclick=discoverMarket;$('discoveryUniverse').onchange=()=>{state.discoveryUniverse=$('discoveryUniverse').value;state.discovery=null;discoverMarket()};
$('riskAccount').addEventListener('input',renderRisk);$('riskPercent').addEventListener('input',renderRisk);
$('newsSearchBtn').onclick=()=>loadNews(true);$('newsQuery').addEventListener('keydown',e=>{if(e.key==='Enter')loadNews(true)});
$$('[data-category]').forEach(el=>el.onclick=()=>{
 state.newsCategory=el.dataset.category;
 putLocalSetting('rf_news_category',state.newsCategory);
 $$('[data-category]').forEach(x=>x.classList.toggle('selected',x===el));
 syncSettingsControls();loadNews();
});
$('settingsTheme').onchange=e=>setTheme(e.target.value);
$('settingsNewsDensity').onchange=e=>{
 const density=e.target.value==='compact'?'compact':'comfortable';
 document.body.dataset.newsDensity=density;
 putLocalSetting('rf_news_density',density);
};
$('settingsNewsCategory').onchange=e=>{
 const category=e.target.value;
 if(!newsCategoryOptions.includes(category))return;
 state.newsCategory=category;putLocalSetting('rf_news_category',category);
 $$('[data-category]').forEach(x=>x.classList.toggle('selected',x.dataset.category===category));
 loadNews(true);
};
$('settingsCheckProvider').onclick=async()=>{
 const button=$('settingsCheckProvider');button.disabled=true;button.textContent='Checking…';
 try{await loadProvider();toast('Provider configuration checked. Market quotes and exchange permissions are separate.')}
 finally{button.disabled=false;button.textContent='Check connection ↻'}
};
function redrawPriceChart(){
 if(state.analysis&&$('priceChart').rfSeries)drawChart(state.analysis);
}
window.addEventListener('resize',redrawPriceChart);
if(typeof MutationObserver==='function')new MutationObserver(redrawPriceChart).observe(document.documentElement,{attributes:true,attributeFilter:['data-rf-theme']});
loadProvider();window.addEventListener('hashchange',routeFromHash);window.addEventListener('popstate',routeFromHash);
// Account's shared symbol search links here with ?symbol=...#signals.
// Preselect the ticker without an implicit paid provider request.
const linkedSymbol=new URLSearchParams(location.search).get('symbol')?.trim().toUpperCase();
routeFromHash();
if(linkedSymbol&&symbolOK(linkedSymbol)){
 $('globalSearch').value=linkedSymbol;
 $('symbolInput').value=linkedSymbol;
 $('selectedSymbol').textContent=linkedSymbol;
 state.symbol=linkedSymbol;
}
}
document.addEventListener('DOMContentLoaded',bind);
})();
