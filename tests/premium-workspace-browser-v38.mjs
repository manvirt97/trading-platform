import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {chromium} from 'playwright';

const version=JSON.parse(readFileSync(new URL('../public/release.json',import.meta.url),'utf8')).version;
const base=process.env.RANGEFORM_VISUAL_BASE||'http://127.0.0.1:8999';
const routes=['/v9.html#overview','/algo.html','/bot.html','/agent-team.html',
  '/account.html','/forecast-ledger.html','/strategy-builder.html'];
mkdirSync('artifacts/mobile',{recursive:true});
const browser=await chromium.launch({headless:true});
try {
 for(const width of [320,390,1280]){
  const context=await browser.newContext({
   viewport:{width,height:860},deviceScaleFactor:2,
   isMobile:width<600,hasTouch:width<600
  });
  await context.addInitScript(phone=>{
   if(phone)
    Object.defineProperty(navigator,'standalone',{configurable:true,value:true});
  },width<600);
  for(const route of routes){
   const page=await context.newPage();
   // Avoid external paid integrations and provider requests in a visual-only CI test.
   await page.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(base+route,{waitUntil:'domcontentloaded'});
   await page.locator('#rfSuiteBar').waitFor({timeout:8000});
   // The same context intentionally preserves the previous page's theme.
   // Establish a light baseline before comparing it to a dark-mode toggle.
   await page.evaluate(()=>window.RangeformTheme?.apply('light'));
   assert.equal(await page.locator('html').getAttribute('data-rf-theme'),'light');
   const state=await page.evaluate(()=>{
    const bar=document.getElementById('rfSuiteBar');
    const styles=getComputedStyle(bar);
    return {
     page:location.pathname,viewport:document.documentElement.clientWidth,
     scroll:document.documentElement.scrollWidth,
     navCount:bar.querySelectorAll('.rf-suite-link').length,
     title:document.getElementById('rfSuiteTitle').textContent,
     surface:styles.backgroundColor,navHeight:bar.getBoundingClientRect().height,
     mainLeft:bar.getBoundingClientRect().left,
     visible:bar.getBoundingClientRect().width>0
    };
   });
   assert.equal(await page.locator('#rfSuiteBar .rf-release').innerText(),'v'+version);
   if(route.endsWith('#overview')){
    const fill=await page.locator('.overview-intro').evaluate(el=>getComputedStyle(el).backgroundImage);
    assert.ok(fill.includes('gradient'), 'Overview design stylesheet missing');
    await page.screenshot({path:'artifacts/mobile/overview-light-'+width+'.png'});
   }
   for(const node of await page.locator('header.topbar,header.account-topbar,header.sb-header,header.top,#rfSuiteBar,.sidebar,.rail,.account-rail').all()){
    const navStyle=await node.evaluate(el=>{
     const css=getComputedStyle(el);
     return [css.backdropFilter,css.filter,css.backgroundColor];
    });
    assert.deepEqual(navStyle.slice(0,2),['none','none'],route);
    assert.ok(navStyle[2].startsWith('rgb('),route+' navigation must be opaque');
   }
   if(width===390 && route.endsWith('#overview')){
    assert.ok(await page.locator('html.rf-home-screen').count(),'Simulated standalone app was not set');
    const menu=page.locator('#mobileMenu');
    assert.ok((await menu.boundingBox()).y>=100,'Menu should clear the iOS status area');
    await menu.click();
    await page.locator('#sidebar.open').waitFor();
    await page.waitForFunction(()=>Math.abs(document.querySelector('#sidebar').getBoundingClientRect().left)<1);
    const brand=await page.locator('#sidebar .brand img').boundingBox();
    assert.ok(brand.y>=100,'Logo should clear the iOS status area');
    await page.screenshot({path:'artifacts/mobile/iphone-drawer.png'});
    await page.mouse.click(350,320);
    await page.locator('#sidebar.open').waitFor({state:'detached'});
   }
   assert.ok(state.visible,JSON.stringify(state));
   assert.equal(state.navCount,9,JSON.stringify(state));
   assert.ok(state.title.length>2,JSON.stringify(state));
   assert.equal(await page.locator('body').getAttribute('data-rf-ui'),'v38');
   assert.ok(state.scroll<=width+3,'Horizontal overflow '+JSON.stringify({width,route,...state}));
   assert.ok(state.navHeight<115,'Nav too tall '+JSON.stringify({width,route,...state}));
   const active=await page.locator('.rf-suite-link[aria-current="page"]').count();
   assert.equal(active,1,'Need one active route for '+route);
   if(route.startsWith('/strategy-builder')){
    assert.equal(await page.locator('.rf-kpi').count(),6);
    assert.equal(await page.locator('.rf-compare').count(),3);
    assert.equal(await page.locator('#rfTotal').textContent(),'—');
   }
   if(route.startsWith('/agent-team'))assert.equal(await page.locator('#teamForm').count(),1);
   // Verify theme toggle consistency without deleting saved preferences.
   await page.evaluate(()=>window.RangeformTheme?.apply('dark'));
   assert.equal(await page.locator('html').getAttribute('data-rf-theme'),'dark');
   const dark=await page.locator('#rfSuiteBar').evaluate(el=>getComputedStyle(el).backgroundColor);
   assert.notEqual(dark,state.surface,'Dark mode should change suite background');
   if(width===390) {
    const shot=route.split('/').at(-1).replace('.html','').split('#')[0];
    await page.screenshot({path:'artifacts/mobile/unified-v38-'+shot+'.png',fullPage:true});
   }
   if(width<=390 && route.endsWith('#overview')){
    // Expose the real renderer only in this browser fixture.
    await page.route('**/static/v9.js*',async route=>{
     const response=await route.fetch();
     await route.fulfill({response,body:(await response.text()).replace('function drawChart(x){','window.testPriceChart=x=>{state.analysis=x;drawChart(x)};function drawChart(x){')});
    });
    await page.goto(base+'/v9.html?chart-test=1#signals',{waitUntil:'domcontentloaded'});
    const expand=page.locator('.chart-card .rf-expand');
    await expand.waitFor({state:'visible'});
    assert.ok(await expand.isDisabled());
    // Local test fixture, never served in the app.
    await page.evaluate(()=>{
     const chart=document.getElementById('priceChart');
     chart.rfSeries={title:'TEST · 5 min',rows:Array.from({length:60},(_,i)=>{const val=t=>+(137+t*.041+Math.sin(t*.3)*.66+Math.cos(t*.72)*.36+Math.sin(t*2.8)*.24).toFixed(2);const open=val(i), close=val(i+1);return {time:new Date(Date.UTC(2020,0,1,14,i*5)).toISOString(),open,close,high:Math.max(open,close)+.21,low:Math.min(open,close)-.18,volume:Math.round(12000+7500*Math.sin(i/3)+5900*Math.cos(i*2)**2)}})};
     const ctx=chart.getContext('2d'),text=ctx.fillText.bind(ctx),labels=[];
     ctx.fillText=(s,...rest)=>{labels.push(s);text(s,...rest)};
     window.testPriceChart({symbol:'TEST',interval:'5 min',bar_history:chart.rfSeries.rows,
      indicators:{resistance20:138.99,support20:138.97,atr14:.01}});
     ctx.fillText=text;
     document.getElementById('chartPlaceholder').hidden=true;
     chart.dataset.labels=JSON.stringify(labels);
    });
    const card=page.locator('.chart-card:has(#priceChart)');
    const labels=JSON.parse(await card.locator('canvas').getAttribute('data-labels'));
    assert.ok(labels.filter(t=>t.includes(':')).length>=2);
    assert.equal(new Set(labels).size,labels.length);
    assert.ok(labels.every(t=>/^[0-9.:]+$/.test(t)));
    assert.ok(await card.evaluate(c=>c.scrollWidth<=c.clientWidth+1));
    assert.match(await card.locator('#priceKey').innerText(),/Prior high/);
    await page.evaluate(()=>window.RangeformTheme.apply('light'));
    await card.screenshot({path:'artifacts/mobile/inline-'+width+'.png'});
    await card.locator('summary').click();
    await page.evaluate(()=>window.RangeformTheme.apply('dark'));
    await card.screenshot({path:'artifacts/mobile/inline-dark-'+width+'.png'});
    await expand.click();
    const dialog=page.locator('dialog.rf-viewer');
    await dialog.waitFor();
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    const cmd=name=>dialog.getByRole('button',{name,exact:true}).click();
    assert.ok((await dialog.locator('canvas').boundingBox()).width>=width-1);
    await cmd('Candles');await cmd('Vol');
    await page.screenshot({path:'artifacts/mobile/candles-'+width+'.png'});
    await dialog.getByRole('button',{name:'1h',exact:true}).click();
    assert.match(await dialog.locator('.rf-guide').innerText(),/48–60 of 60/);
    await dialog.getByText('Reset',{exact:true}).click();
    await dialog.getByRole('button',{name:'Zoom in'}).click();
    assert.match(await dialog.locator('.rf-guide').innerText(),/11–50 of 60/);
    const box=await dialog.locator('canvas').boundingBox();
    assert.ok(box.height>200 && box.width>width-32);
    await page.mouse.move(box.x+150,box.y+50);
    await page.mouse.down();await page.mouse.move(box.x+200,box.y+50);await page.mouse.up();
    assert.doesNotMatch(await dialog.locator('.rf-guide').innerText(),/11–50 of 60/);
    await dialog.getByRole('button',{name:'Line',exact:true}).click();
    await dialog.getByText('Reset',{exact:true}).click();
    assert.match(await dialog.locator('.rf-guide').innerText(),/1–60 of 60/);
    await dialog.locator('canvas').evaluate(canvas=>{
     const x=canvas.getBoundingClientRect().left;
     const fire=(type,pointerId,offset)=>canvas.dispatchEvent(new PointerEvent(type,{pointerId,clientX:x+offset,pointerType:'touch'}));
     const capture=canvas.setPointerCapture;
     canvas.setPointerCapture=()=>{};
     fire('pointerdown',1,95);fire('pointerdown',2,155);fire('pointermove',2,215);
     fire('pointerup',1,95);fire('pointerup',2,215);
     canvas.setPointerCapture=capture;
    });
    const range=(await dialog.locator('.rf-guide').innerText()).match(/(\d+)–(\d+)/);
    assert.equal(+range[2]-range[1]+1,30);
    await page.screenshot({path:'artifacts/mobile/chart-test.png'});
    await page.evaluate(()=>window.RangeformTheme.apply('light'));
    await dialog.getByRole('button',{name:'Vol',exact:true}).click();
    await page.screenshot({path:'artifacts/mobile/line-'+width+'.png'});
    const prev=await dialog.locator('.rf-guide').textContent();
    await cmd('Expand chart');
    const plot=await dialog.locator('canvas').boundingBox();
    assert.ok(plot.height>box.height);
    const tap=(x,y)=>page.mouse.click(plot.x+x*plot.width,plot.y+y*plot.height);
    const ax=plot.x+plot.width-20,ay=plot.y+plot.height*.5;
    const axisHint=()=>dialog.locator('.rf-hint').textContent();
    const touch=await context.newCDPSession(page);
    const sendTouch=(type,y)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:y==null?[]:[{x:ax,y}]});
    await sendTouch('touchStart',ay);
    await sendTouch('touchMove',ay-85);
    await sendTouch('touchEnd');
    await page.waitForFunction(()=>document.querySelector('.rf-hint').textContent.includes('× price'),null,{timeout:3000});
    assert.ok(parseFloat(await axisHint())>1);
    assert.equal(await dialog.locator('.rf-guide').textContent(),prev);
    await page.screenshot({path:'artifacts/mobile/scale-'+width+'.png'});
    await page.mouse.move(ax,ay);await page.mouse.down();await page.mouse.move(ax,ay+130);await page.mouse.up();
    assert.ok(parseFloat(await axisHint())<1);
    await page.touchscreen.tap(ax,ay);await page.touchscreen.tap(ax,ay);
    assert.match(await axisHint(),/Drag prices/);
    assert.equal(await dialog.locator('.rf-guide').textContent(),prev);
    await touch.detach();
    await cmd('Measure');await tap(.2,.4);await tap(.6,.3);
    assert.match(await dialog.locator('.rf-hint').textContent(),/intervals/);
    await page.screenshot({path:'artifacts/mobile/measure-'+width+'.png'});
    await cmd('Undo');await cmd('Trend');await tap(.13,.65);await tap(.64,.35);
    await cmd('Level');await tap(.3,.57);await cmd('Candles');await cmd('Vol');
    await page.screenshot({path:'artifacts/mobile/tools-'+width+'.png'});
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await page.setViewportSize({width:844,height:390});
    await page.screenshot({path:'artifacts/mobile/focus-wide-'+width+'.png'});
    await cmd('Undo');await cmd('Undo');
    assert.ok(await dialog.getByRole('button',{name:'Undo'}).isDisabled());
    await cmd('Return to overview');
    assert.equal(await dialog.locator('.rf-guide').textContent(),prev);
    await cmd('Line');await cmd('Vol');
    await page.screenshot({path:'artifacts/mobile/wide-'+width+'.png'});
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await dialog.waitFor({state:'detached'});
    assert.equal(new URL(page.url()).hash,'#signals');
   }
   const relevant=errors.filter(s=>/rangeform-premium-v38|Cannot read properties of null/i.test(s));
   assert.deepEqual(relevant,[],'Common shell JavaScript broke '+route+': '+relevant.join('; '));
   await page.close();
  }
  await context.close();
 }
 console.log('PASS: seven Rangeform workspaces share one v38 premium nav/layout, dark theme and no overflow at 320/390/1280');
}finally{await browser.close()}
