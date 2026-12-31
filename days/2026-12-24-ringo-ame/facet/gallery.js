import {discovery} from './discovery.js';
import {galleryLanguage,languages} from './gallery-language.js';
import {orbitInvitation} from './orbit-invitation.js';
import {layerMark} from './layer-mark.js';
import {afterOrbit} from './after-orbit.js';

const $=id=>document.getElementById(id);
const root=document.documentElement;
const query=new URLSearchParams(location.search);
// Keep the material and audio A/B controls available for study links.
const comparison=query.get('compare')==='1'||query.get('look')==='tint';
export const isGallery=root.hasAttribute('data-gallery')&&!query.has('lab')&&!query.has('t')&&!JSON.parse(query.get('set')||'{}').demo;
const wordmark=document.querySelector('#entry .wordmark');
if(!isGallery){
  root.removeAttribute('data-gallery');
  document.querySelector('header').prepend(wordmark);
}
const language=isGallery?galleryLanguage():null;
export function caption(node,text,attribute){
  if(language)language.write(node,text,attribute);
  else if(attribute)node.setAttribute(attribute,text);
  else node.textContent=text;
}

const icon=(marks,box='0 0 24 24')=>'<svg aria-hidden="true" viewBox="'+box+'" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">'+marks+'</svg>';
const marks={
  seal:icon('<circle cx="22" cy="22" r="12.6" stroke-width="1"/><ellipse cx="22" cy="22" rx="21" ry="6.2" transform="rotate(-29 22 22)" stroke-width="1"/><path d="M21 22 25 5"/><circle cx="6.2" cy="28.2" r="2.4" fill="currentColor" stroke="none"/>','0 0 44 44'),
  view:icon('<path d="M2 12Q12-2.4 22 12Q12 26.4 2 12Z"/><circle cx="12" cy="12" r="3.4"/>'),
  reset:icon('<path d="M4.7 10a7.8 7.8 0 1 1 .8 6M4.7 4.8V10h5.1"/>'),
  close:icon('<path d="m6 6 12 12M6 18 18 6"/>'),
  menu:icon('<path d="M3 8h18M3 15h18"/><circle cx="9" cy="8" r="2" fill="#fffaf4"/><circle cx="15" cy="15" r="2" fill="#fffaf4"/>'),
  earth:icon('<path d="M3 20h18M12 7v8m-3.3-3.3L12 15l3.3-3.3"/><circle cx="12" cy="4.5" r="2" fill="currentColor" stroke="none"/>'),
  float:icon('<circle cx="12" cy="12" r="6.6"/><circle cx="3" cy="16" r="1.3" stroke="none" fill="currentColor"/><circle cx="19.8" cy="5.2" r="1.25" stroke="none" fill="currentColor"/>'),
  attract:icon('<circle cx="12" cy="12" r="5.8"/><ellipse cx="12" cy="12" rx="11" ry="3.1" transform="rotate(-27 12 12)"/>'),
  run:icon('<path d="m8 5 11 7-11 7Z" stroke-width="1.2" fill="currentColor"/>'),
  stop:icon('<path d="M8 6v12m8-12v12" stroke-width="2.4"/>')
};
const label=(el,id,title)=>{
  el.innerHTML=marks[id];
  caption(el,title,'title');caption(el,title,'aria-label');
};

const gestures={
  reset:marks.reset,earth:marks.earth,
  touch:icon('<circle cx="12" cy="12" r="8.5"/><circle fill="currentColor" stroke="none" cx="12" cy="12" r="2.5"/>'),
  tow:icon('<circle cx="5" cy="12" r="2.6"/><path d="M8 12h13m-6-6 6 6-6 6"/>'),
  arc:icon('<circle cx="12" cy="12" r="2.4"/><path d="M19 16a8.5 8.5 0 1 0-5 4.2M19 11v5h-5"/>'),
  peel:icon('<path d="M3 18Q7 8 18 6M14 3l5 3-3 5"/><circle cx="3" cy="18" r="1.6"/>'),
  stick:icon('<path d="M10 21l4-18M7 8l-4 3 3 4M18 8l3 4-4 3"/>'),
  flick:icon('<path d="M12 18V4m-4 4 4-4 4 4M4 15l-1 3 3 2m12-5 3 2-2 3"/>')
};

function lightSwitch(chrome,exposure,clock,reduced){
  const button=document.createElement('button');
  button.id='lightButton';
  button.innerHTML=icon('<circle cx="12" cy="12" r="5.4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2.2 2.2M18 18l2 2M20 4l-2.2 2.2M6 18l-2 2"/>')+
    icon('<path d="M1 15h22M6 15a6 6 0 1 1 12 0M4 18h16M8 21h8M12 3v3M3 6l2.4 2.4M21 6l-2.4 2.4M1 11l2 .6m20-.6-2 .6"/>')+
    icon('<path d="M14 2a10 10 0 1 0 8 12A9 9 0 0 1 14 2ZM18.5 3.5V9M16 6.2h5"/>');
  chrome.querySelector('.tools').prepend(button);
  const under=chrome.querySelector('.under');
  let labelFor,contrast,dim,wash;
  function sync(){
    // The glyph follows the sky. The accessible action changes immediately,
    // so a second press can always take the visitor back.
    const phase=exposure.phase;
    const visible=phase<.32?'day':phase<.71?'dusk':'moon';
    if(contrast!==visible)chrome.dataset.light=contrast=visible;
    // The lower part of the room stays bright much longer at sunrise.
    const shade=phase>=(exposure.morning ? .68 : .31);
    if(dim!==shade)chrome.toggleAttribute('data-dim',dim=shade);
    // The small white backing behind the controls must fade with daylight,
    // otherwise it looks like a second light source before sunset.
    const strength=Math.max(0,1-phase/.31);
    if(wash!==strength){
      wash=strength;
      under.style.setProperty('--day-wash',String(wash*wash*(3-2*wash)));
    }
    if(labelFor===exposure.choice)return;
    labelFor=exposure.choice;
    const action=labelFor==='moon'?'白昼に切り替える':'月夜に切り替える';
    caption(button,action,'title');caption(button,action,'aria-label');
  }
  button.onclick=()=>{
    exposure.toggle(reduced.matches?undefined:clock());
    sync();
    if(window.__art?.set.capture)return;
    const url=new URL(location.href);
    if(exposure.choice==='day')url.searchParams.delete('light');
    else url.searchParams.set('light',exposure.choice);
    try{history.replaceState(history.state,'',url)}catch{}
  };
  const initial=query.get('light');
  exposure.select(initial==='dusk'||initial==='moon'?initial:'day');
  sync();
  return sync;
}

export function gallery({canvas,tour,view,reset,exposure,clock,stop,hz,readOrbit,quiet}){
  const body=document.body;
  let lastFace,mark;
  const menu=document.createElement('dialog');
  menu.id='options';menu.setAttribute('aria-labelledby','menuTitle');
  menu.innerHTML='<div class="menu-title"><h2 id="menuTitle">触れ方と眺め方</h2>'+
    '<div class="language" role="group" aria-label="言語">'+
    '<label class="languages">'+icon('<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>')+
    '<span aria-hidden="true"></span><select id="language" aria-label="言語" title="言語"></select></label></div>'+
    '<button id="closeMenu" autofocus></button></div>'+
    '<div id="handling"><h3 id="strengthLabel">飴に触れる強さ</h3></div>'+
    '<div id="lens"><h3 id="cameraLabel">カメラ</h3><div role="group" aria-labelledby="cameraLabel"></div></div>'+
    '<div id="motion"><label>割れる瞬間をスローにする</label></div>'+
    (comparison?'<div id="timbre"><h3>音の種類</h3></div><div id="controls"></div>':'')+
    '<details class="ways"><summary>触れ方の手引き</summary>'+
    '<div id="assist"></div>'+
    '<p>ひびをもう一度押すか、縁をなぞって剥がします。串をつかむとリンゴが動きます。</p>'+
    '<p class="mouse">重なった一片は押したままホイールで選びます。Shift＋クリックでひとつ奥へ。</p>'+
    '<p class="touch">重なった一片は押さえたまま、別の指でタップして選びます。</p>'+
    '<p>「りんご重力」で弧を描くと、飴が輪に。上下に弾くとほどけ、逆向きに弾くと乱れます。</p>'+
    '<p>「重力」で卓上へ。余白に触れると、いつでも操作に戻れます。</p></details>';
  const chrome=document.createElement('div');
  chrome.id='gallery';
  chrome.innerHTML='<div class="signature">'+marks.seal+'</div>'+
    '<div class="tools"><button id="openMenu" aria-haspopup="dialog" aria-controls="options"></button></div>'+
    '<div class="under"><p id="instruction" role="status"><i aria-hidden="true"></i><span></span></p></div>'+
    '<button id="observe">'+marks.run+'公転を観る</button><button id="pause"></button>';
  chrome.querySelector('.signature').append(wordmark.cloneNode(true));
  const panels={get open(){return menu.open||!!$('colorPanel')?.matches(':popover-open');}};
  const ending=afterOrbit({canvas,chrome,menu:panels,readOrbit,quiet,hz,reveal:()=>reveal()});
  const invitation=orbitInvitation(chrome);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let lastMessage='';
  // Fade familiar invitations sooner, never the live grip or recovery cues.
  // The guided performance must not silently teach the controls for you.
  const practiced=new Set();
  let awakeInRing=false,wasQuiet=false;
  body.append(chrome,menu);
  const tools=chrome.querySelector('.tools');
  const clue=discovery(),instruction=$('instruction');
  tools.prepend($('view'),$('reset'));
  const syncLight=lightSwitch(chrome,exposure,clock,reduced);
  chrome.querySelector('.under').append($('field'));
  for(const key of ['earth','float','attract'])$(key).insertAdjacentHTML('afterbegin',marks[key]);
  label($('view'),'view','鑑賞する（H）');label($('reset'),'reset','最初から');
  label($('openMenu'),'menu','触れ方と眺め方');label($('closeMenu'),'close','閉じる');
  $('forces').setAttribute('aria-labelledby','strengthLabel');
  $('handling').append($('forces'));$('lens').lastElementChild.append($('follow'),$('fixed'));
  $('motion').querySelector('label').append($('autoSlow'));
  $('assist').append($('wiggle'),$('look'),$('peel'));
  if(comparison){
    $('slow').textContent='¼ 倍速';
    $('controls').append($('play'),$('slow'));
  }
  const restore=$('restore');
  label(restore,'view','操作に戻る（H）');
  canvas.setAttribute('aria-label',languages.ja.copy.canvas);
  let lastWake=performance.now(),changed=lastWake;
  let previous='',lastPhase='',playing=false,resetting=false;
  let crest=false;
  const reveal=()=>{
    lastWake=performance.now();
    body.classList.remove('still','hide-eye');
  };
  function wake(){reveal();if(body.classList.contains('viewing'))view(false);}
  function open(){reveal();menu.showModal();menu.scrollTop=0;}
  $('openMenu').onclick=open;
  $('closeMenu').onclick=()=>menu.close();
  menu.onclick=e=>{
    const r=menu.getBoundingClientRect();
    if(e.target===menu&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))menu.close();
    if(e.target.closest('#assist button'))menu.close();
  };
  menu.onclose=reveal;
  $('observe').onclick=()=>{if(!playing&&!resetting)tour.start();};
  $('pause').onclick=()=>$('play').click();
  $('reset').onclick=()=>{
    if(resetting)return;
    stop();tour.stop();resetting=true;
    body.classList.add('renew');
    setTimeout(()=>{
      reset();reveal();resetting=false;body.classList.remove('renew');
    },matchMedia('(prefers-reduced-motion: reduce)').matches?0:360);
  };
  document.addEventListener('pointerdown',e=>{
    if(resetting)return;
    // With the controls faded, a tap on empty space reveals them. Defer
    // handing over the tour until the canvas hits something or starts a drag.
    if(e.target===canvas&&tour.scene&&e.isPrimary&&e.pointerType==='touch'&&
       body.classList.contains('still')&&!body.classList.contains('viewing')){
      reveal();return;
    }
    if(e.target.closest('#view,#restore,#pause,#play,#sound,#soundMode,#openMenu,#closeMenu,.language,#lightButton,#colorButton,#colorPanel,#sugarColors,#sugarOptics,#appleColors,#floorStudy')===null)tour.stop();
    if(e.target===canvas&&body.classList.contains('viewing'))wake();
    reveal();
  },true);
  document.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&!e.buttons)reveal();});
  addEventListener('keydown',e=>{
    reveal();
    if(panels.open||e.repeat)return;
    if(e.code==='KeyG'||e.key==='Escape')tour.stop();
  },true);
  document.addEventListener('focusin',e=>{if(e.target.matches(':focus-visible'))reveal();});
  canvas.addEventListener('wheel',reveal);
  function update(s){
    const now=performance.now();
    syncLight();
    if(exposure.changing)lastWake=now;
    s.room=invitation.visible(s);
    const cue=clue(s,tour);
    const resting=cue[0]==='flick'&&!s.gesture&&s.band>.34;
    if(!resting||!crest)awakeInRing=false;
    else if(!body.classList.contains('still')&&(wasQuiet||lastWake>changed))awakeInRing=true;
    // Keep a hidden ring silent, including its live region. A deliberate
    // return gets a full reading interval even if the ring just matured.
    const [action,message]=ending.update(s,tour,cue,awakeInRing);
    lastMessage=message;
    const note=language.text(message);
    if(!tour.scene){
      if(s.gesture?.pulling)practiced.add('peel');
      if(s.gesture?.carry||s.gesture?.turn)practiced.add('stick');
      if(s.gesture?.arc?.claimed)practiced.add('arc');
      if(s.gesture?.finger&&s.gesture.moved>6&&!s.gesture.sweeping)practiced.add('flick');
    }
    invitation.update(s,action,menu.open||s.paused||body.classList.contains('viewing')||body.hasAttribute('data-ending'));
    chrome.toggleAttribute('data-listening',s.hits===1&&!s.gesture&&!note&&!tour.scene);
    if(crest!==resting){
      crest=resting;
      chrome.classList.toggle('crest',crest);
    }
    playing=s.phase==='play';
    const paused=s.paused;
    const mode=playing?(paused?'paused':'live'):'start';
    const transition=lastPhase!==mode;
    const landed=s.atEnd&&body.hasAttribute('data-ending');
    if(transition){
      lastPhase=mode;changed=now;
      if(!landed)reveal();
      chrome.dataset.phase=mode;
      $('pause').hidden=!playing;
      if(comparison)$('controls').hidden=!playing;
      label($('pause'),paused?'run':'stop',paused?'再生':'一時停止');
    }
    const enabled=!playing&&s.gravity===0&&!s.orbiting&&!s.prying;
    if($('observe').hidden===enabled)$('observe').hidden=!enabled;
    if(previous!==note||action==='layers'&&lastFace!==s.gesture.finger){
      const selected=action==='layers'?s.gesture.finger:null;
      previous=note;changed=now;
      const icon=instruction.firstElementChild;
      if(selected){
        if(lastFace!==selected)mark=layerMark(selected,s.camera,mark);
        if(icon.firstChild!==mark)icon.replaceChildren(mark);
      }else icon.innerHTML=gestures[action]??'';
      lastFace=selected;
      icon.style.transform=action==='tow'?'rotate('+s.direction*45+'deg)':'';
      instruction.lastElementChild.textContent=note;
      if(!reduced.matches&&playing&&action!==chrome.dataset.cue&&note&&
          !resting&&!s.gesture&&!s.prying&&!s.paused&&action!=='layers'){
        instruction.animate([{opacity:0,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],
          {duration:320,easing:'ease-out'});
      }
      chrome.dataset.cue=action;
    }
    const focus=document.activeElement;
    const canFade=playing&&!panels.open&&(!paused||landed)&&!s.gesture&&!s.prying&&
      !(chrome.contains(focus)&&focus.matches(':focus-visible'));
    // Give a completed belt a quiet interval. The next movement reveals
    // how to scatter the ring without competing with the first view of it.
    if(crest)chrome.classList.toggle('crest',!awakeInRing);
    const learning=action==='arc'||action==='field'||action==='touch';
    // The direct orbit entry has no preceding gesture. Leave controls
    // visible through its first view, as with the first invitation.
    const direct=crest&&root.hasAttribute('data-belt')&&!wasQuiet;
    const linger=crest?(awakeInRing||direct?5400:1580):practiced.has(action)?3400:learning?9200:5800;
    const quietAt=body.dataset.ending?lastWake+850:tour.scene?lastWake+2000:Math.max(lastWake,changed)+linger;
    const still=canFade&&(body.classList.contains('still')||now>quietAt);
    if(now-lastWake>1500&&body.classList.contains('viewing'))body.classList.add('hide-eye');
    wasQuiet=still;
    if(body.classList.contains('still')!==still)body.classList.toggle('still',still);
  }
  function localize(){
    language.mount(canvas,()=>{
      // A paused scene may not receive another frame before the menu closes.
      previous=language.text(lastMessage);
      instruction.lastElementChild.textContent=previous;
    });
  }
  return {get open(){return panels.open;},comparison,update,frame:ending.frame,localize};
}
