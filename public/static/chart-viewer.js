/* Read-only snapshot viewer. Only the calling chart supplies observations. */
(()=>{
'use strict';
const names={priceChart:'Trade Signals', 'day-chart':'Day Desk',rfSpotChart:'NIFTY spot',
 sbCurve:'Simulated equity',sbPriceChart:'Backtest price',sbLiveChart:'Completed candles'};
const clamp=(a,l,h)=>Math.min(h,Math.max(a,l));
const finite=v=>v!==null&&v!==''&&Number.isFinite(Number(v));
function el(tag,cls,txt){
 const node=document.createElement(tag);
 node.className=cls;
 if(txt!==undefined)node.textContent=txt;
 return node;
}
function button(name,fn){
 const b=el('button','rf-cmd',name); b.type='button'; b.onclick=fn;return b;
}
function viewer(target,trigger){
 const source=target.rfSeries;
 const equity=target.id==='sbCurve';
 const bars=(source?.rows||[]).filter(b=>finite(equity?b.equity:b.close))
   .map(b=>({...b,close:Number(equity?b.equity:b.close)}));
 if(bars.length<2)return;
 const total=bars.length, candle=!equity&&bars.every(b=>[b.open,b.high,b.low].every(finite));
 const ema=bars.some(b=>finite(b.fast)||finite(b.slow));
 const volume=!equity&&bars.some(b=>finite(b.volume)&&b.volume>0);
 const root=el('dialog','rf-viewer');
 root.setAttribute('aria-label','Full screen chart');
 const head=el('div','rf-vhead'),title=el('strong','',source.title||names[target.id]);
 const close=button('Close',()=>root.close());
 const icon=(node,path)=>{
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const shape=document.createElementNS(svg.namespaceURI,'path');shape.setAttribute('d',path);
  svg.append(shape);node.prepend(svg);
 };
 icon(close,'M6 6L18 18M6 18L18 6');
 head.append(title,close);
 const quote=el('div','rf-quote'),value=el('strong',''),time=el('span','rf-asof'),detail=el('div','rf-details');
 const change=el('span','rf-change'),summary=el('div','rf-summary');
 quote.append(value,change);summary.append(quote,time);
 const area=el('div','rf-plot'),canvas=el('canvas','');
 canvas.tabIndex=0;canvas.setAttribute('aria-label','Chart. Arrow keys inspect points, plus and minus zoom, Home resets.');
 area.append(canvas);
 const controls=el('div','rf-commands'),guide=el('div','rf-guide'),ranges=el('div','rf-ranges');
 let count=total,start=0,selected=total-1,style='Line',showEMA=ema,showVol=false;
 let priceZoom=1,axisDrag=null,axisTap=null;
 let left=0,right=1,step=1,expanded=false,inspectActive=false,tool='',anchor=null,pointAt;
 const drawings=[],tools=el('div','rf-tools'),hint=el('output','rf-hint');
 const toggle=button('Expand chart',()=>{
  expanded=!expanded;
  root.classList.toggle('rf-focus',expanded);
  toggle.setAttribute('aria-label',expanded?'Return to overview':'Expand chart');
  toggle.title=toggle.getAttribute('aria-label');
  toggle.querySelector('path').setAttribute('d',expanded?'M3 9H9V3M15 3V9H21M21 15H15V21M9 21V15H3':'M3 9V5Q3 3 5 3H9M15 3H19Q21 3 21 5V9M21 15V19Q21 21 19 21H15M9 21H5Q3 21 3 19V15');
  tool='';anchor=null;
  if(expanded){tools.prepend(toggle);toggle.focus()}
  else {strip.append(toggle);toggle.focus()}
  render();
 });
 const strip=el('div','rf-strip');strip.append(ranges,toggle);
 toggle.title='Expand chart';toggle.setAttribute('aria-label',toggle.title);
 icon(toggle,'M3 9V5Q3 3 5 3H9M15 3H19Q21 3 21 5V9M21 15V19Q21 21 19 21H15M9 21H5Q3 21 3 19V15');
 const options=['Trend','Level','Measure'].map(name=>{
  const b=button(name,()=>{tool=tool===name?'':name;anchor=null;render()});
  tools.append(b);return b;
 });
 const undo=button('Undo',()=>{if(anchor)anchor=null;else drawings.pop();render()});
 tools.append(undo);area.append(hint);
 root.addEventListener('cancel',e=>{if(expanded){e.preventDefault();toggle.click()}});
 function mark(e){
  const p=pointAt(local(e),e.clientY-canvas.getBoundingClientRect().top);
  if(tool==='Measure')p.price=bars[p.i].close;
  if(!anchor&&tool!=='Level'){anchor=p;render();return}
  drawings.push({tool,a:anchor||p,b:p});tool='';anchor=null;render();
 }
 const last=()=>start+count-1;
 const stamps=bars.map(b=>{
  const t=b.time??b.timestamp??b.date??b.exit_time;
  if(t===undefined||t===null||t==='')return null;
  const d=new Date(typeof t==='number'&&t<1e11?t*1000:t);
  return Number.isFinite(+d)?d:null;
 });
 const day=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
 const clock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'UTC',hourCycle:'h23'});
 function date(i,short=false){
  const d=stamps[i];
  if(!d)return '#'+(i+1);
  if(short)return stamps[start]?.toISOString().slice(0,10)===stamps[last()]?.toISOString().slice(0,10)?clock.format(d):day.format(d);
  return day.format(d)+', '+d.getUTCFullYear()+'  ·  '+clock.format(d)+' UTC';
 }
 const signed=(v,fmt)=>(v>0?'+':v<0?'−':'')+fmt(Math.abs(v));
 const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:2});
 let precision=2;
 for(const b of bars){
  const v=Math.abs(b.close);
  if(v>0)precision=Math.max(precision,Math.min(10,Math.max(2,3-Math.floor(Math.log10(v)))));
  if(v>=1&&Math.abs(v*100-Math.round(v*100))>1e-6)precision=Math.max(precision,4);
 }
 const formatter=new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:precision});
 const price=v=>finite(v)?formatter.format(Number(v)):'—';
 function zoom(next,anchor=.5,position=anchor){
  const index=start+anchor*count;
  count=clamp(Math.round(next),Math.min(5,total),total);
  start=clamp(Math.round(index-position*count),0,total-count);
  selected=clamp(selected,start,last());render();
 }
 const minus=button('−',()=>zoom(count*1.5)),plus=button('+',()=>zoom(count/1.5));
 minus.setAttribute('aria-label','Zoom out');plus.setAttribute('aria-label','Zoom in');
 const lineMode=button('Line',()=>{style='Line';render()});
 const candles=button('Candles',()=>{style='Candles';render()});
 lineMode.title="Line";candles.title="Candles";
 lineMode.setAttribute('aria-label','Line');candles.setAttribute('aria-label','Candles');close.setAttribute('aria-label','Close');
 icon(lineMode,'M2 18L8 11L12 15L22 5');
 icon(candles,'M6 3V7M4 7H8V15H4ZM6 15V21M17 4V10M15 10H19V18H15ZM17 18V21');
 const overlay=button('EMA',()=>{showEMA=!showEMA;render()});
 const vol=button('Vol',()=>{showVol=!showVol;render()});
 const reset=button('Reset',()=>{priceZoom=1;start=0;count=total;selected=total-1;inspectActive=false;render()});
 const modes=el('div','rf-modes');
 if(candle)modes.append(lineMode,candles);
 if(ema)modes.append(overlay);
 if(volume)modes.append(vol);
 controls.append(minus,plus,reset);
 const presets=[];
 const pick=(label,n)=>{
  const b=button(label,()=>{count=n;start=total-n;selected=total-1;inspectActive=false;render()});
  b.title='Most recent '+n+' observations';presets.push([b,n]);ranges.append(b);
 };
 const duration=stamps.every((d,i)=>d&&(!i||d>stamps[i-1]))?stamps.at(-1)-stamps[0]:0;
 const spans=[['15m',15],['1h',60],['4h',240],['1D',1440],['1W',10080],['1M',43200],['3M',129600],['1Y',525600]];
 for(const [text,min] of spans){
  if(duration<=min*60000)continue;
  const n=total-stamps.findIndex(d=>+d>=+stamps.at(-1)-min*60000);
  if(n>=5&&n<total&&!presets.some(pair=>pair[1]===n))pick(text,n);
 }
 if(!presets.length)for(const n of [10,25,50,100])if(n<total)pick(n+' pts',n);
 pick('All',total);
 const dock=el('div','rf-dock');dock.append(modes,controls);
 root.append(head,summary,detail,area,strip,tools,dock,guide);
 document.body.append(root);
 const oldOverflow=document.documentElement.style.overflow;
 document.documentElement.style.overflow='hidden';
 root.showModal();
 const ctx=canvas.getContext('2d');
 function render(){
  const w=area.clientWidth,h=area.clientHeight;
  if(!w||!h)return;
  const dpi=Math.min(devicePixelRatio||1,3);
  if(canvas.width!==Math.round(w*dpi)||canvas.height!==Math.round(h*dpi)){
   canvas.width=Math.round(w*dpi);canvas.height=Math.round(h*dpi);
  }
  ctx.setTransform(dpi,0,0,dpi,0,0);ctx.clearRect(0,0,w,h);
  const css=getComputedStyle(root),color=k=>css.getPropertyValue('--rf38-'+k).trim();
  const ink=color('ink'),muted=color('muted'),blue=color('primary');
  const row=bars[selected];
  const first=bars[start].close,diff=row.close-first;
  const green=css.getPropertyValue('--chart-up').trim(),red=css.getPropertyValue('--chart-down').trim();
  value.textContent=price(row.close);
  change.textContent=signed(diff,price)+(first>0?'  ('+signed(100*diff/first,v=>v.toFixed(2))+'%)':'');
  change.style.color=diff===0?muted:diff>0?green:red;
  time.textContent=date(selected)+'  ·  vs. first visible '+(equity?'balance':'close');
  detail.replaceChildren();
  function metric(label,v,cls=''){
   const item=el('span',cls,label+' ');item.append(el('b','',v));detail.append(item);
  }
  if(candle)for(const key of ['open','high','low','close'])metric(key[0].toUpperCase(),price(row[key]));
  if(volume&&showVol)metric('Vol',finite(row.volume)?compact.format(row.volume):'—');
  if(showEMA){metric('Fast',price(row.fast),'rf-fast');metric('Slow',price(row.slow),'rf-slow')}
  if(row.entry_marker||row.exit_marker)metric('Trade',row.entry_marker?'Entry':'Exit');
  minus.disabled=count===total;plus.disabled=count<=5;
  for(const [btn,on] of [[overlay,showEMA],[vol,showVol],[lineMode,style==='Line'],[candles,style==='Candles']])btn.setAttribute('aria-pressed',String(on));
  for(const [btn,n] of presets)btn.setAttribute('aria-pressed',String(count===n&&last()===total-1));
  guide.textContent=(start+1)+'–'+(last()+1)+' of '+total+'  ·  Pinch to zoom · Hold to inspect';
  canvas.setAttribute('aria-label',time.textContent+' · '+value.textContent+' · '+detail.textContent+' · Arrow keys inspect, plus and minus zoom.');
  options.forEach(b=>b.setAttribute('aria-pressed',String(tool===b.textContent)));
  undo.disabled=!anchor&&!drawings.length;
  const latest=drawings.at(-1);
  hint.textContent=tool==='Level'?'Tap a price level':tool?(anchor?'Tap the second ':'Tap the first ')+(tool==='Measure'?'close':'point'):
   latest?.tool==='Measure'?signed(latest.b.price-latest.a.price,price)+(latest.a.price>0?' ('+signed(100*(latest.b.price-latest.a.price)/latest.a.price,n=>n.toFixed(2))+'%)':'')+' · '+Math.abs(latest.b.i-latest.a.i)+' intervals':'';
  if(expanded&&!tool&&(axisDrag||!hint.textContent)){
   hint.textContent=priceZoom===1?'Drag prices ↕ to zoom':priceZoom.toFixed(2)+'× price · Double-tap scale to fit';
  }
  const slice=bars.slice(start,start+count);
  let lo=Infinity,hi=-Infinity,maxV=0;
  for(const b of slice){
   for(const k of ['close',...(style==='Candles'?['high','low']:[]),...(showEMA?['fast','slow']:[])]){
    if(finite(b[k])){lo=Math.min(lo,+b[k]);hi=Math.max(hi,+b[k])}
   }
   if(finite(b.volume))maxV=Math.max(maxV,+b.volume);
  }
  const pad=(hi-lo||Math.abs(hi)*.01||1)*.1;hi+=pad;lo-=pad;
  // Keep time coordinates and the scale hit area fixed during vertical zoom.
  const autoHi=hi;
  if(expanded&&priceZoom!==1){
   const mid=(hi+lo)/2,half=(hi-lo)/(2*priceZoom);
   hi=mid+half;lo=mid-half;
  }
  const top=expanded?30:16,bottom=h-34,base=bottom-(showVol?Math.min(h*.15,72):0);
  ctx.font='500 11px system-ui';ctx.textBaseline='middle';ctx.lineJoin='round';
  const gap=(hi-lo)/clamp(Math.floor((base-top)/60),2,8);
  const exp=10**Math.floor(Math.log10(gap));
  const tick=([1,2,2.5,5,10].find(v=>v*exp>=gap)||10)*exp;
  const decimals=clamp(Math.max(0,Math.ceil(-Math.log10(tick)))+(tick===exp*2.5?1:0),0,10);
  const axis=p=>p.toLocaleString('en-US',{minimumFractionDigits:decimals,maximumFractionDigits:decimals});
  const gutter=Math.min(w*.32,Math.max(48,Math.ceil(ctx.measureText(price(autoHi)).width)+13));
  right=expanded?w-gutter:w;
  const inset=style==='Line'?Math.min(6,w*.02):0;
  const ticks=[];
  step=(right-left-inset)/(style==='Line'?count-1:count);
  const offset=style==='Line'?0:.5;
  const indexAt=px=>clamp(start+Math.round((px-left)/step-offset),start,last());
  pointAt=(px,py)=>({i:indexAt(px),price:hi-clamp((py-top)/(base-top),0,1)*(hi-lo)});
  const x=i=>left+(i+offset)*step,y=p=>top+(hi-p)/(hi-lo)*(base-top);
  const active=inspectActive||expanded;
  const cx=x(selected-start),cy=y(row.close);
  function line(a,b,c,d,col,width=1){
   ctx.strokeStyle=col;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke();
  }
  ctx.textAlign='right';
  for(let i=0;i<14;i++){
   const p=(Math.ceil(lo/tick)+i)*tick;if(p>hi)break;
   ticks.push([axis(p),y(p)]);if(!expanded)continue;
   ctx.setLineDash([2,3]);ctx.globalAlpha=.8;line(left,y(p),right,y(p),color('border'));ctx.setLineDash([]);ctx.globalAlpha=1;ctx.fillStyle=muted;
   if(Math.abs(y(p)-cy)>19)ctx.fillText(axis(p),w-6,y(p),w-right-10);
  }
  const labels=clamp(Math.floor((right-left)/78),2,7);
  const tag=date(selected,true),tw=Math.min(right-left,Math.ceil(ctx.measureText(tag).width)+20);
  const tx=clamp(cx,left+tw/2,right-tw/2);
  for(let i=0;i<labels;i++){
   const k=Math.round((count-1)*i/(labels-1)),px=clamp(x(k),left+23,right-23);
   if(active&&Math.abs(px-tx)<tw/2+25)continue;
   ctx.fillStyle=muted;ctx.textAlign='center';ctx.fillText(date(start+k,true),px,h-14,48);
  }
  function clipPrice(){
   ctx.save();ctx.beginPath();ctx.rect(left,top,right-left,base-top);ctx.clip();
  }
  slice.forEach((b,i)=>{
   const col=b.close>=(candle?+b.open:(slice[i-1]?.close??b.close))?green:red,px=x(i),bw=Math.min(24,Math.max(1,step*.67));
   ctx.fillStyle=col;
   if(style==='Candles'){
    clipPrice();
    line(px,y(b.high),px,y(b.low),col);
    ctx.fillRect(px-bw/2,Math.min(y(b.open),y(b.close)),bw,Math.max(1,Math.abs(y(b.close)-y(b.open))));ctx.restore();
   }
   if(showVol&&maxV&&b.volume>0){
    ctx.globalAlpha=i===selected-start ? .95 : .40;ctx.fillRect(px-bw/2,bottom,bw,-(bottom-base-4)*b.volume/maxV);ctx.globalAlpha=1;
   }
   if(b.entry_marker||b.exit_marker){
    ctx.fillStyle=ink;ctx.textAlign='center';ctx.fillText(b.entry_marker?'E':'X',px,9);
   }
  });
  function path(key,col,width){
   ctx.beginPath();let active=false;
   slice.forEach((b,i)=>{
    if(!finite(b[key])){active=false;return}
    if(active)ctx.lineTo(x(i),y(b[key]));else ctx.moveTo(x(i),y(b[key]));
    active=true;
   });
   ctx.lineWidth=width;ctx.strokeStyle=col;ctx.stroke();
  }
  clipPrice();
  if(style==='Line'){
   const trend=slice.at(-1).close>=first?green:red;
   const fill=ctx.createLinearGradient(0,top,0,base);
   fill.addColorStop(0,trend+'47');fill.addColorStop(1,trend+'00');
   ctx.beginPath();ctx.moveTo(x(0),base);
   slice.forEach((b,i)=>ctx.lineTo(x(i),y(b.close)));
   ctx.lineTo(x(count-1),base);ctx.closePath();ctx.fillStyle=fill;ctx.fill();
   path('close',trend,2);
  }
  if(showEMA){path('fast','#ca8725',1.7);path('slow','#9571e6',1.7)}
  ctx.restore();
  if(!expanded){
   ctx.textAlign='left';
   for(const [label,py] of ticks){
    if(active&&Math.abs(py-cy)<21)continue;
    ctx.globalAlpha=.8;ctx.fillStyle=color('surface');
    ctx.beginPath();ctx.roundRect(9,py-9,ctx.measureText(label).width+8,18,4);ctx.fill();
    ctx.globalAlpha=1;ctx.fillStyle=muted;ctx.fillText(label,13,py);
   }
  }else{
   ctx.save();ctx.beginPath();ctx.rect(0,top,right,base-top);ctx.clip();
   function dot(p){
    ctx.fillStyle=blue;ctx.beginPath();ctx.arc(x(p.i-start),y(p.price),4,0,Math.PI*2);ctx.fill();
   }
   for(const {tool:kind,a,b} of drawings){
    const ax=x(a.i-start),bx=x(b.i-start),ay=y(a.price),by=y(b.price);
    if(kind==='Level'){
     line(0,ay,right,ay,blue,1.5);ctx.fillStyle=blue;ctx.textAlign='right';ctx.fillText(price(a.price),right-5,ay-9);
    }else{
     if(kind==='Measure'){
      ctx.globalAlpha=.13;ctx.fillStyle=blue;ctx.fillRect(ax,ay,bx-ax,by-ay);ctx.globalAlpha=1;
      ctx.setLineDash([5,3]);
     }
     line(ax,ay,bx,by,blue,2);ctx.setLineDash([]);dot(a);dot(b);
    }
   }
   if(anchor)dot(anchor);
   ctx.restore();
  }
  ctx.setLineDash([3,4]);if(active)line(cx,top,cx,bottom,muted);if(cy>=top&&cy<=base)line(left,cy,right,cy,muted);ctx.setLineDash([]);
  if(active){
  if(cy>=top&&cy<=base){
  ctx.fillStyle=blue;ctx.globalAlpha=.19;ctx.beginPath();ctx.arc(cx,cy,9,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
  ctx.strokeStyle=color('surface');ctx.lineWidth=2;ctx.beginPath();ctx.arc(cx,cy,4.5,0,Math.PI*2);ctx.fill();ctx.stroke();
  }
  }else{
   ctx.fillStyle=row.close>=first?green:red;ctx.beginPath();ctx.arc(cx,cy,3.5,0,Math.PI*2);ctx.fill();
   return;
  }
  function pill(label,x,y,width){
   ctx.fillStyle=ink;ctx.beginPath();ctx.roundRect(x,y-11,width,22,6);ctx.fill();
   ctx.fillStyle=color('surface');ctx.textAlign='center';ctx.font='600 11px system-ui';
   ctx.fillText(label,x+width/2,y,width-8);
  }
  if(cy>=top&&cy<=base)pill(price(row.close),expanded?right+1:cx>w/2?6:w-gutter-6,cy,gutter-2);
  pill(tag,tx-tw/2,h-14,tw);
 }
 const pts=new Map();
 let hold,drag=null,pinch=null;
 const frac=px=>clamp((px-left)/(right-left),0,1);
 function inspect(px){inspectActive=true;selected=pointAt(px,0).i;render()}
 const local=e=>e.clientX-canvas.getBoundingClientRect().left;
 canvas.onpointerdown=e=>{
  if(axisDrag)return;
  const p=local(e);canvas.setPointerCapture(e.pointerId);
  if(expanded&&p>=right&&!pts.size){
   axisDrag={id:e.pointerId,y:e.clientY,zoom:priceZoom,moved:false};
   e.preventDefault();return;
  }
  axisTap=null;
  pts.set(e.pointerId,p);
  clearTimeout(hold);
  if(tool&&pts.size===1)return;
  if(pts.size===1){
   drag={p,start,inspect:count===total,moved:false};
   if(drag.inspect)inspect(p);
   else hold=setTimeout(()=>{if(drag&&!drag.moved){drag.inspect=true;inspect(p)}},300);
  }else{
   const [a,b]=pts.values();drag=null;
   pinch={span:Math.max(1,Math.abs(a-b)),anchor:frac((a+b)/2),start,count};
  }
 };
 canvas.onpointermove=e=>{
  const p=local(e);
  canvas.style.cursor=axisDrag||expanded&&p>=right?'ns-resize':'crosshair';
  if(axisDrag){
   if(e.pointerId!==axisDrag.id)return;
   const dy=axisDrag.y-e.clientY;
   if(!axisDrag.moved&&Math.abs(dy)<3)return;
   axisDrag.moved=true;
   priceZoom=clamp(axisDrag.zoom*2**(dy/clamp(area.clientHeight*.25,75,180)),.125,16);
   render();return;
  }
  if(expanded&&p>=right&&!pts.size)return;
  if(tool&&!pts.has(e.pointerId))return;
  if(!pts.has(e.pointerId)){if(e.pointerType==='mouse'&&!pts.size)inspect(p);return}
  pts.set(e.pointerId,p);
  if(pinch&&pts.size===2){
   const [a,b]=pts.values();start=pinch.start;count=pinch.count;
   zoom(count*pinch.span/Math.max(1,Math.abs(a-b)),pinch.anchor,frac((a+b)/2));return;
  }
  if(!drag)return;
  if(Math.abs(p-drag.p)>4){drag.moved=true;clearTimeout(hold)}
  if(drag.inspect)inspect(p);
  else if(drag.moved){start=clamp(drag.start-Math.round((p-drag.p)/step),0,total-count);selected=clamp(selected,start,last());render()}
 };
 function end(e){
  if(axisDrag){
   if(e.pointerId!==axisDrag.id)return;
   const tap=e.type==='pointerup'&&!axisDrag.moved;
   if(tap&&axisTap&&e.timeStamp-axisTap.time<350&&Math.abs(e.clientY-axisTap.y)<28){
    priceZoom=1;axisTap=null;
   }else axisTap=tap?{time:e.timeStamp,y:e.clientY}:null;
   axisDrag=null;render();return;
  }
  clearTimeout(hold);
  if(tool&&e.type==='pointerup'&&pts.size===1&&!pinch&&pts.has(e.pointerId)&&Math.abs(local(e)-pts.get(e.pointerId))<6)mark(e);
  if(e.type==='pointerup'&&drag&&!drag.moved)inspect(local(e));
  pts.delete(e.pointerId);drag=null;pinch=null;
 }
 canvas.onpointerup=canvas.onpointercancel=end;
 canvas.addEventListener('wheel',e=>{e.preventDefault();
  if(expanded&&local(e)>=right){
   priceZoom=clamp(priceZoom*2**(-clamp(e.deltaY,-200,200)/400),.125,16);render();return;
  }
  zoom(count*(e.deltaY>0?1.25:.8),frac(local(e)))},{passive:false});
 canvas.onkeydown=e=>{
  if(['ArrowRight','ArrowLeft'].includes(e.key)){
   inspectActive=true;selected=clamp(selected+(e.key==='ArrowRight'?1:-1),0,total-1);
   start=clamp(start,selected-count+1,selected);render();
  }else if(e.key==='+'||e.key==='=')plus.click();
  else if(e.key==='-')minus.click();
  else if(e.key==='Home')reset.click();
  else return;
  e.preventDefault();
 };
 const resize=new ResizeObserver(render);resize.observe(area);
 root.addEventListener('close',()=>{
  resize.disconnect();clearTimeout(hold);document.documentElement.style.overflow=oldOverflow;
  root.remove();trigger.focus({preventScroll:true});
 },{once:true});
 render();
}
for(const id of Object.keys(names)){
 const chart=document.getElementById(id);
 if(!chart)continue;
 const frame=id==='day-chart'?chart:chart.parentElement;
 const open=button('⛶  Full screen',()=>viewer(chart,open));
 open.classList.add('rf-expand');open.setAttribute('aria-label','Full screen · '+names[id]);
 frame.before(open);
 function update(){
  const ready=chart.rfSeries?.rows?.length>=2&&(id==='priceChart'||chart.childElementCount>0);
  open.disabled=!ready;
  open.title=ready?'Open interactive chart':'Load chart data first';
 }
 chart.addEventListener('rf-series',update);
 if(id!=='priceChart')new MutationObserver(update).observe(chart,{childList:true});
 update();
}
})();
