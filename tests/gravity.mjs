// From the repository root after npm run build. The film and live checks share
// the same nine additional peels, then use two different input clocks.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';

const live=process.argv.includes('--live');
const viewport=live?{width:1920,height:1080}:{width:1280,height:840};
const browser=await chromium.launch({channel:'chrome'});

async function prepare(page){
  await page.addInitScript(()=>{
    Object.defineProperty(window,'__art',{configurable:true,set(a){
      a.pause();
      Object.defineProperty(window,'__art',{value:a,configurable:true});
    }});
  });
  const url=new URL('../dist/index.html?apple=green&candy=ruby&look=optics&belt=1',import.meta.url);
  await page.goto(url.href,{waitUntil:'domcontentloaded',timeout:90000});
  await page.waitForFunction(()=>window.__art?.ready&&!document.body.classList.contains('preparing'),null,{timeout:90000});
  const start=await page.evaluate(async()=>{
    const a=__art;
    for(let n=0;n<83;n++){
      if(n>=2&&n<74&&(n-2)%8===0)document.getElementById('peel').click();
      await a.renderAt(a.ctx.clock+.08);
    }
    const {total,renderedChips,hits,orbiting,light,backend}=a.state();
    return [total,renderedChips,hits,orbiting,light,backend];
  });
  assert.deepEqual(start,[118,118,19,true,'day','webgpu']);
}

async function fixedSwitches(page){
  // Six 3-second trips. In the fourth, reverse just nine frames into
  // the fall. In the fifth, reverse before the plane has even faded.
  const trips=[
    [[40,'float'],[89,'earth'],[132,'attract'],[157,'earth']],
    [[89,'float'],[113,'attract'],[135,'earth'],[156,'attract']],
    [[66,'float'],[89,'attract'],[103,'earth'],[121,'float']],
    [[40,'attract'],[89,'earth'],[98,'float'],[110,'earth']],
    [[87,'attract'],[98,'earth'],[114,'float'],[125,'attract']],
    [[50,'float'],[74,'earth'],[90,'attract'],[129,'float']]
  ];
  const events=Object.fromEntries(trips.flatMap((trip,i)=>
    [[0,'lightButton'],...trip].map(([k,action])=>[18+198*i+k,action])));
  const trace=await page.evaluate(async events=>{
    const a=__art,t=a.ctx.clock,w=320,h=210,out=[];
    const g=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
    let previous;
    for(let n=0;n<1200;n++){
      if(events[n])document.getElementById(events[n]).click();
      await a.renderAt(t+(n+1)/60,()=>g.drawImage(a.ctx.canvas,0,0,w,h));
      const rgba=g.getImageData(0,0,w,h).data;
      let high=0;
      if(previous)for(let i=0;i<rgba.length;i+=4){
        const delta=Math.max(Math.abs(rgba[i]-previous[i]),Math.abs(rgba[i+1]-previous[i+1]),Math.abs(rgba[i+2]-previous[i+2]));
        if(delta>=24)high++;
      }
      previous=rgba;
      const s=a.state();
      out.push({n,high:100*high/(w*h),field:s.gravity?'earth':s.orbiting?'attract':'float',
        phase:s.lightPhase,open:s.stage.open,light:s.lightOpening,total:s.total,rendered:s.renderedChips});
    }
    return out;
  },events);
  const changes=[];
  for(const f of trace){
    assert(f.total===118&&f.rendered===118&&f.open===f.light,JSON.stringify(f));
    if((f.n-18)%198===179)assert.equal(f.phase,1-Math.floor((f.n-18)/198)%2);
    if(!events[f.n]||events[f.n]==='lightButton')continue;
    assert.equal(f.field,events[f.n]);
    assert(f.phase>0&&f.phase<1&&trace[f.n-1].field!==f.field);
    // Allow the falling apple and fast glass, catch whole-scene cuts.
    assert(f.high<25,'large colour jump '+JSON.stringify(f));
    changes.push(f.high);
  }
  assert.equal(changes.length,24);
  console.log('1200 frames, 24 switches, largest switch change',Math.max(...changes).toFixed(2)+'%');
}

async function liveSwitches(page){
  const trips=[
    [[.25,'float'],[.48,'earth'],[.59,'attract'],[.72,'earth']],
    [[.46,'float'],[.57,'attract'],[.66,'earth'],[.76,'float']],
    [[.36,'attract'],[.45,'earth'],[.51,'float'],[.58,'earth'],[.67,'attract']],
    [[.36,'earth'],[.46,'attract'],[.52,'float'],[.60,'earth']]
  ];
  let count=0;
  async function click(id){
    // Landing after a belt enters the still-life view. Escape restores the controls.
    if(await page.locator('body[data-ending]').count())await page.keyboard.press('Escape');
    await page.mouse.move(27+count,140);
    await page.click('#'+id,{timeout:3000});
  }
  await page.evaluate(()=>__art.play());
  await page.waitForFunction(()=>__art.ctx.clock>6.65,null,{timeout:12000});
  for(const [i,trip] of trips.entries()){
    await click('lightButton');
    for(const [fraction,id] of trip){
      await page.waitForFunction(([at,dawn])=>{
        const t=__art.state().lightPhase;
        return (dawn?1-t:t)>=at;
      },[fraction,i%2],{timeout:4500});
      await click(id);
      const valid=await page.evaluate(id=>{
        const s=__art.state();
        return (s.gravity?'earth':s.orbiting?'attract':'float')===id&&s.lightChanging&&s.total===118&&
          s.lightOpening===s.stage.open&&s.errors.length===0;
      },id);
      assert(valid,'trip '+i+' field '+id+' at '+fraction);
      count++;
    }
    await page.waitForFunction(()=>!__art.state().lightChanging,null,{timeout:4000});
  }
  assert.equal(count,17);
  try {
    await page.waitForFunction(()=>{
      const s=__art.state();
      return s.total===118&&s.gravity===1&&s.lightPhase===0&&s.lightOpening===0&&s.airborne===0;
    },null,{timeout:10000});
  } catch (error) {
    // Collect tracks only on failure. A missing direct table contact can
    // also mean a piece is resting on another one. Preserve the failure.
    const report=await page.evaluate(()=>{
      const {total,gravity,lightPhase,lightOpening,airborne,shownTick,stage,paused}=__art.state();
      const pieces=__art.art.inspection().pieces;
      const pending=pieces.filter(p=>p.start<=shownTick&&(p.landing==null||p.landing>shownTick));
      return {total,gravity,lightPhase,lightOpening,airborne,shownTick,paused,floor:stage.level,
        samples:pending.slice(0,8).map(({hit,id,kind,start,path})=>{
          const k=Math.floor(shownTick)-start;
          return {hit,id,kind,position:path[k],earlier:path[k-120]};
        })};
    }).catch(e=>({unavailable:e.message}));
    console.error('Final landing check',JSON.stringify(report));
    throw error;
  }
  console.log('Full HD, 17 live switches, 118 pieces back on the table');
}

try{
  const page=await browser.newPage({viewport,locale:'ja-JP',deviceScaleFactor:1});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,220))});
  await prepare(page);
  if(live)await liveSwitches(page);
  else await fixedSwitches(page);
  assert.deepEqual(errors,[]);
}finally{await browser.close();}
