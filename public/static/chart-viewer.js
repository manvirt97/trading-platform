/* Read-only snapshot viewer. Only the calling chart supplies observations. */
(()=>{
'use strict';
const names={priceChart:'Trade Signals', 'day-chart':'Day Desk',rfSpotChart:'NIFTY spot',
 sbCurve:'Simulated equity',sbPriceChart:'Backtest price',sbLiveChart:'Completed candles'};
const clamp=(a,l,h)=>Math.min(h,Math.max(a,l));
const finite=v=>v!==null&&v!==''&&Number.isFinite(Number(v));
const num=v=>finite(v)?Number(v).toLocaleString('en-US',{maximumFractionDigits:Math.abs(v)<1?8:4}):'—';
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
 head.append(title,button('Close',()=>root.close()));
 const quote=el('div','rf-quote'),value=el('strong',''),time=el('span',''),detail=el('div','rf-details');
 quote.append(value,time);
 const area=el('div','rf-plot'),canvas=el('canvas','');
 canvas.tabIndex=0;canvas.setAttribute('aria-label','Chart. Arrow keys inspect points, plus and minus zoom, Home resets.');
 area.append(canvas);
 const controls=el('div','rf-commands'),guide=el('div','rf-guide');
 let count=total,start=0,selected=total-1,style=candle&&total<=170?'Candles':'Line',showEMA=ema;
 let left=10,right=1,step=1;
 const last=()=>start+count-1;
 const date=(idx,short=false)=>{
  const b=bars[idx],t=b.time??b.timestamp??b.date??b.exit_time;
  if(t===undefined||t===null||t==='')return '#'+(idx+1);
  const date=new Date(typeof t==='number'&&t<1e11?t*1000:t);
  if(!Number.isFinite(+date))return String(t).slice(0,28);
  const text=date.toISOString();
  return short?(stamp(start)===stamp(last())?text.slice(11,16):text.slice(0,10)):
    text.slice(0,10)+' · '+text.slice(11,16)+' UTC';
 };
 function stamp(i){return String(bars[i].time??bars[i].timestamp??bars[i].date??i).slice(0,10)}
 function zoom(next,anchor=.5,position=anchor){
  const index=start+anchor*count;
  count=clamp(Math.round(next),Math.min(5,total),total);
  start=clamp(Math.round(index-position*count),0,total-count);
  selected=clamp(selected,start,last());render();
 }
 const minus=button('−',()=>zoom(count*1.5)),plus=button('+',()=>zoom(count/1.5));
 minus.setAttribute('aria-label','Zoom out');plus.setAttribute('aria-label','Zoom in');
 const mode=button('',()=>{style=style==='Line'?'Candles':'Line';render()});
 const overlay=button('EMA',()=>{showEMA=!showEMA;render()});
 controls.append(minus,plus);
 if(candle)controls.append(mode);
 if(ema)controls.append(overlay);
 controls.append(button('Reset',()=>{start=0;count=total;selected=total-1;render()}));
 root.append(head,quote,detail,area,controls,guide);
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
  const ink=color('ink'),muted=color('muted'),blue=color('primary'),up=color('positive'),down=color('negative');
  const row=bars[selected];
  value.textContent=num(row.close);
  time.textContent=date(selected);
  detail.textContent=(candle?'O '+num(row.open)+'   H '+num(row.high)+'   L '+num(row.low)+'   C '+num(row.close):equity?'Simulated balance':'Close '+num(row.close))+
   (volume?'   Vol '+num(row.volume):'')+(showEMA?'   Fast '+num(row.fast)+'   Slow '+num(row.slow):'')+
   (row.entry_marker?'   Entry':'')+(row.exit_marker?'   Exit':'');
  minus.disabled=count===total;plus.disabled=count<=5;
  mode.textContent=style==='Line'?'Candles':'Line';overlay.setAttribute('aria-pressed',String(showEMA));
  guide.textContent=(start+1)+'–'+(last()+1)+' of '+total+'  ·  Pinch to zoom · Drag to pan · Hold to inspect';
  canvas.setAttribute('aria-valuetext',time.textContent+' '+detail.textContent);
  const slice=bars.slice(start,start+count);
  let lo=Infinity,hi=-Infinity,maxV=0;
  for(const b of slice){
   for(const k of ['close',...(style==='Candles'?['high','low']:[]),...(showEMA?['fast','slow']:[])]){
    if(finite(b[k])){lo=Math.min(lo,+b[k]);hi=Math.max(hi,+b[k])}
   }
   if(finite(b.volume))maxV=Math.max(maxV,+b.volume);
  }
  const pad=(hi-lo||Math.abs(hi)*.01||1)*.1;hi+=pad;lo-=pad;
  const top=12,bottom=h-26,base=bottom-(volume?Math.min(h*.14,64):0);
  ctx.font='11px system-ui';ctx.textBaseline='middle';
  right=w-Math.min(w*.32,Math.max(64,ctx.measureText(num(hi)).width+14));
  step=(right-left)/count;
  const x=i=>left+(i+.5)*step,y=p=>top+(hi-p)/(hi-lo)*(base-top);
  function line(a,b,c,d,col,width=1){
   ctx.strokeStyle=col;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke();
  }
  ctx.textAlign='left';
  const ticks=clamp(Math.floor((base-top)/50),2,7);
  for(let i=0;i<=ticks;i++){
   const p=hi-(hi-lo)*i/ticks;
   line(left,y(p),right,y(p),color('border'));ctx.fillStyle=muted;
   ctx.fillText(num(p),right+6,y(p),w-right-9);
  }
  const labels=clamp(Math.floor((right-left)/86),2,6);
  for(let i=0;i<labels;i++){
   const k=Math.round((count-1)*i/(labels-1));
   ctx.textAlign=i===0?'left':i===labels-1?'right':'center';
   ctx.fillText(date(start+k,true),x(k),h-10,(right-left)/labels);
  }
  slice.forEach((b,i)=>{
   const col=+b.close>=+b.open?up:down,px=x(i),bw=Math.min(24,Math.max(1,step*.67));
   ctx.fillStyle=col;
   if(style==='Candles'){
    line(px,y(b.high),px,y(b.low),col);
    ctx.fillRect(px-bw/2,Math.min(y(b.open),y(b.close)),bw,Math.max(1,Math.abs(y(b.close)-y(b.open))));
   }
   if(volume&&maxV&&b.volume>0){
    ctx.globalAlpha=.35;ctx.fillRect(px-bw/2,bottom,bw,-(bottom-base-4)*b.volume/maxV);ctx.globalAlpha=1;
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
  if(style==='Line')path('close',blue,2.25);
  if(showEMA){path('fast','#ca8725',1.7);path('slow','#9571e6',1.7)}
  const cx=x(selected-start),cy=y(row.close);
  ctx.setLineDash([4,4]);line(cx,top,cx,bottom,muted);line(left,cy,right,cy,muted);ctx.setLineDash([]);
  ctx.fillStyle=blue;ctx.beginPath();ctx.arc(cx,cy,4,0,Math.PI*2);ctx.fill();
 }
 const pts=new Map();
 let hold,drag=null,pinch=null;
 const frac=px=>clamp((px-left)/(right-left),0,1);
 function inspect(px){selected=clamp(start+Math.floor(frac(px)*count),start,last());render()}
 const local=e=>e.clientX-canvas.getBoundingClientRect().left;
 canvas.onpointerdown=e=>{
  const p=local(e);canvas.setPointerCapture(e.pointerId);pts.set(e.pointerId,p);
  clearTimeout(hold);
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
  clearTimeout(hold);
  if(e.type==='pointerup'&&drag&&!drag.moved)inspect(local(e));
  pts.delete(e.pointerId);drag=null;pinch=null;
 }
 canvas.onpointerup=canvas.onpointercancel=end;
 canvas.addEventListener('wheel',e=>{e.preventDefault();zoom(count*(e.deltaY>0?1.25:.8),frac(local(e)))},{passive:false});
 canvas.onkeydown=e=>{
  if(['ArrowRight','ArrowLeft'].includes(e.key)){
   selected=clamp(selected+(e.key==='ArrowRight'?1:-1),0,total-1);
   start=clamp(start,selected-count+1,selected);render();
  }else if(e.key==='+'||e.key==='=')plus.click();
  else if(e.key==='-')minus.click();
  else if(e.key==='Home'){start=0;count=total;selected=total-1;render()}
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
