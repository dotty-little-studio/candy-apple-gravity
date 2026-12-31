import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import {pathToFileURL} from 'node:url'
import fs from 'node:fs'
import {createHash} from 'node:crypto'

const built = pathToFileURL('dist/index.html')
assert(fs.readFileSync('index.html').equals(fs.readFileSync(built)), 'Rebuild the distribution with node build.mjs --stage')
const browser=await chromium.launch({channel:'chrome'})
const samples = [0,60,300,375,465,585,719]
async function sample(source){
  const url = new URL(source)
  url.searchParams.set('set',JSON.stringify({capture:true,warm:true,soundTest:true,soundMode:'ai'}))
  const page=await browser.newPage({viewport:{width:1200,height:1200},locale:'ja-JP',reducedMotion:'no-preference'})
  const problems=[]
  page.on('pageerror',e=>problems.push(e.message))
  await page.addInitScript(()=>Object.defineProperty(window,'__art',{configurable:true,set(api){
    api.pause();Object.defineProperty(window,'__art',{value:api,configurable:true})
  }}))
  await page.goto(url.href)
  await page.waitForFunction(()=>window.__art?.ready,null,{timeout:65000})
  const frames=[]
  for(let from=0;from<720;from+=24){
    if(from===24)await page.locator('#observe').click()
    const shots=await page.evaluate(async ({from,samples})=>{
      const out=[],a=window.__art
      for(let i=from;i<from+24;i++){
        if(i===331||i===541)document.querySelector('#lightButton').click()
        await a.renderAt(i/30,()=>{
          if(!samples.includes(i))return
          const c=document.createElement('canvas')
          c.width=c.height=1200
          c.getContext('2d').drawImage(a.ctx.canvas,0,0)
          const {total,lightPhase,lightMorning,orbiting}=a.state()
          out.push({i,total,lightPhase,lightMorning,orbiting,png:c.toDataURL()})
        })
      }
      return out
    },{from,samples})
    for(const {png,...s} of shots){
      const hash=createHash('sha256').update(png).digest('hex')
      console.log(s.i,s.total,s.lightPhase,s.lightMorning,hash.slice(0,10))
      frames.push({...s,hash})
    }
  }
  assert.deepEqual(problems,[])
  assert.deepEqual(await page.evaluate(()=>__art.errors),[])
  assert.equal(frames.length,samples.length)
  assert(frames[1].total>0 && frames[4].orbiting && frames[4].lightPhase===1)
  assert(frames[5].lightMorning && !frames[3].lightMorning && frames.at(-1).lightPhase===0)
  await page.close()
  return frames
}
try{
  const frames=await sample(built)
  if(process.argv[2])assert.deepEqual(frames,await sample(pathToFileURL(process.argv[2])))
  for(const width of [1200,390]){
    const page=await browser.newPage({viewport:{width,height:844},hasTouch:width===390,locale:'en-US'})
    await page.goto(built.href)
    await page.waitForFunction(()=>window.__art?.ready && !document.body.classList.contains('preparing'))
    assert.equal(await page.locator('#studio-source').getAttribute('href'),'https://github.com/dotty-little-studio/candy-apple-gravity')
    await page.locator('#studio-source').click({trial:true})
    assert.equal(await page.locator('#studio-film').count(),0)
    assert.equal(await page.locator('html').getAttribute('lang'),'en')
    await page.evaluate(()=>window.dispatchEvent(new Event('art-lost')))
    await page.waitForFunction(()=>document.querySelector('#studio-film video')?.currentTime>0)
    await page.close()
  }
  console.log('Verified motion, source and video fallback')
}finally{await browser.close()}
