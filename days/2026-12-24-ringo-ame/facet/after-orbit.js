// The exhibition reads the same tracks the renderer just sampled. No
// advance, impulses, pauses or gravity changes on an unattended visit.
import {MathUtils} from 'three/webgpu';
import {outerReach} from './orbits.js';
const {smoothstep,clamp}=MathUtils;

function moved(track,i,span,r){
  const a=track[i],b=track[i-span];
  if(!a||!b)return true;
  if(a===b)return false;
  return a.p.distanceToSquared(b.p)+8*r*r*(1-Math.abs(a.q.dot(b.q)))>.012**2;
}

// Count the quiet part of a fall from the last perceptible motion, not
// the first impact. Some sheets rest on other pieces, never on the table.
export function tableQuiet(seq,tick,hz){
  const k=Math.floor(tick),span=Math.round(.15*hz);
  const floor=seq.field.stages.findLast(e=>e.tick<=k);
  if(!floor?.solid||k-floor.tick<.7*hz||seq.world.pending)return false;
  const root=seq.world.root;
  if(moved(root,k,span,1))return false;
  for(const {chip:c,released,split} of seq.items){
    if(!released||split)continue;
    // Ballistic flakes have no rigid-body track, but the late ones make
    // audible taps after the large sheets stop. Observe only past contacts.
    const last=c.fine?c.landing:c.landings?.findLast(k=>k<=tick);
    if(last>=floor.tick&&last<=tick&&tick-last<hz*.37&&c.part.radius>.022) return false;
    if(c.fine||c.part.radius<.046)continue;
    const i=k-c.frame;
    if(!c.track[i]||c.track[i].p.distanceToSquared(root[k].p)>6**2)continue;
    if(moved(c.track,i,span,c.part.radius))return false;
  }
  return true;
}

// A printer's mark from the relative positions and sizes in this ring.
// Its two layers preserve the gaps in front of and behind the apple.
export function imprint({lattice}){
  const pieces=lattice.filter(({p,r,fine})=>!fine&&r>.046&&Math.hypot(...p)<outerReach);
  const f=n=>n.toFixed(2);
  const plate=({p:[x,y,z],r})=>{
    const scale=7.5/(1-.115*z),size=clamp(scale*r,.65,3.7);
    const u=x*scale,v=-y*scale;
    const angle=Math.atan2(u,-v)*180/Math.PI;
    return '<path transform="translate('+f(u)+' '+f(v)+') rotate('+f(angle)+') scale('+f(size)+')" '+
      'opacity="'+f(clamp(.7+.13*z,.36,1))+'" d="M-1 .05 -.4 -.5 .83 -.24 1 .2 -.16 .49Z"/>';
  };
  return '<svg class="trace" aria-hidden="true" viewBox="-31 -31 62 62" fill="currentColor">'+
    pieces.filter(o=>o.p[2]<0).map(plate).join('')+
    '<g stroke="currentColor" stroke-width="1.15"><circle r="8.7" fill="#fff9f0"/><path d="M0 -6 2.1 -17"/></g>'+
    pieces.filter(o=>o.p[2]>=0).map(plate).join('')+'</svg>';
}

export function afterOrbit({canvas,chrome,menu,readOrbit,quiet,hz,reveal}){
  const body=document.body;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const end=document.createElement('section');
  end.id='ending';end.inert=true;
  end.setAttribute('aria-label','公転のあと');
  end.innerHTML='<div class="print"><i></i></div>'+
    '<div class="choices"><button id="nextApple">もうひとつ割る</button>'+
    '<button id="liftAgain">このまま浮かべる</button></div>';
  body.append(end);
  const mark=end.querySelector('i'),brand=chrome.querySelector('.signature');
  mark.after(brand.querySelector('.wordmark').cloneNode(true));
  const byId=id=>document.getElementById(id);
  let ring,fall,mode='',side=1,nextSide=0,visited=false;
  let pose,release,latest=0,firstX;
  function display(value){
    if(value===mode)return;
    mode=value;
    if(value)body.dataset.ending=value;else delete body.dataset.ending;
    if(value==='fall')body.classList.add('still');
    end.inert=true;
    if(end.inert&&end.contains(document.activeElement))document.activeElement.blur();
  }
  function leave(){
    if(pose&&!release)release=latest;
    fall=null;
    display('');
  }
  function resume(){
    if(!fall)return;
    leave();reveal();
  }
  // The two exits invoke the existing controls. The same bits of sugar
  // are still there for a lift, and a fresh fruit uses the normal reset.
  byId('liftAgain').onclick=()=>{
    resume();
    byId('float').click();
  };
  byId('nextApple').onclick=()=>{
    nextSide=side;
    brand.querySelector('svg').replaceWith(mark.firstElementChild.cloneNode(true));
    byId('reset').click();
  };
  document.addEventListener('pointerdown',e=>{
    if(e.target===canvas&&!visited)firstX=e.clientX;
    if(e.target===canvas&&fall)resume();
  },true);
  canvas.addEventListener('wheel',resume);
  // A mouse can turn back at the edge of the still life. Merely moving
  // off the gravity control during the fall must not bring the chrome back.
  canvas.addEventListener('pointermove',e=>{
    if(mode!=='still'||e.pointerType!=='mouse'||e.buttons||body.classList.contains('viewing'))return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    if(Math.min(e.clientX,e.clientY,w-e.clientX,h-e.clientY)<Math.min(w,h)*.08)resume();
  });
  document.addEventListener('focusin',e=>{
    if(fall&&chrome.contains(e.target)&&e.target.matches(':focus-visible'))resume();
  });
  document.addEventListener('keydown',e=>{
    if(!fall||menu.open||body.classList.contains('viewing'))return;
    if(e.key==='Escape'){e.preventDefault();resume();return;}
    if(mode!=='print'||end.inert)return;
    if(e.key==='Tab'&&!end.contains(e.target)){
      e.preventDefault();byId(e.shiftKey?'liftAgain':'nextApple').focus();
    }
  },true);

  // A restrained reframe only after the landing camera has done its work.
  // Ease it out on lifting or reaching back in. Grip locks still win.
  function amount(clock){
    return smoothstep(clock-pose.at,0,1.92);
  }
  function frame(camera,clock){
    if(!pose)return;
    const w=release?amount(release)*(1-smoothstep(clock-release,0,.74)):amount(clock);
    if(release&&!w){pose=release=null;return;}
    const wide=smoothstep(camera.right/camera.top,.68,1.12);
    camera.position.x+=w*pose.x;
    // Reserve a small lower margin for the actual spread on the table.
    // Wide screens need more clearance for the seal, portrait needs width.
    camera.position.y-=w*(.092+.34*wide);
    camera.zoom*=1-w*(.055+.036*wide);
  }
  function update(s,tour,clue,awake){
    const {clock,tick}=s;
    latest=clock;
    if(s.phase==='idle'){
      if(visited){ring=fall=pose=release=null;display('');visited=false;firstX=null;}
      if(nextSide&&s.gravity===0&&!s.orbiting&&!s.gesture&&!s.prying)
        return ['touch',nextSide<0?'今度は、左上の飴から':'今度は、右上の飴から'];
      return clue;
    }
    if(!visited){
      visited=true;nextSide=0;
      side=firstX==null?-side:firstX<canvas.clientWidth/2?1:-1;
    }
    if(ring&&tick<ring.last)ring=null;
    if(s.gravity===0){
      if(fall)leave();
      // Coming back from an empty neighbourhood starts a new viewing
      // interval, even when the player has already removed every plate.
      if(s.finished&&s.nearby<4)ring=null;
      if(s.orbiting&&s.nearby>=4&&s.band>.56&&!s.gesture){
        if(!ring||ring.hits!==s.hits)ring={tick,hits:s.hits};
        // Retain the last clear view, including a second, differently
        // tilted ring made with the same pieces. Avoid per-frame copies.
        if(!ring.view||tick-ring.last>=hz*.45){
          ring.view=readOrbit();ring.last=tick;
        }
        if(awake&&!tour.scene&&clue[0]==='flick'&&tick-ring.tick>hz*8)
          return ['earth','「重力」で、輪を卓上に降ろす'];
      }
      return clue;
    }
    if(!fall&&ring&&s.gravity===1){
      fall={start:tick,hits:s.hits,view:ring.view};ring=null;
      display('fall');
    }
    if(!fall)return clue;
    if(s.gravity!==1||s.hits!==fall.hits||s.gesture||s.prying||
       (s.paused&&!s.atEnd)||tick<fall.start||menu.open){
      leave();return clue;
    }
    if(fall.still==null){
      // Require a sustained rest. Two impacts can be separated by a
      // motionless frame, especially when many pieces land together.
      if(!s.atEnd&&!quiet(tick)){fall.quietSince=null;return ['',''];}
      fall.quietSince??=clock;
      if(clock-fall.quietSince<.32)return ['',''];
      fall.still=clock;
      const pieces=readOrbit().lattice.filter(o=>!o.fine&&o.r>.06&&Math.hypot(...o.p)<4.8);
      const left=Math.min(-1,...pieces.map(o=>o.p[0]-o.r));
      const right=Math.max(1,...pieces.map(o=>o.p[0]+o.r));
      pose={at:clock+.19,x:clamp((left+right)*.33,-.42,.42)};
      release=null;
      mark.innerHTML=imprint(fall.view);
      display('still');
    }
    const titleAge=clock-fall.still-2.48;
    if(titleAge>=0){
      display('print');
      // The choices fade in after the mark. Repeated taps where the
      // gravity switch used to be must never trigger an invisible reset.
      if(end.inert&&(reduced.matches||titleAge>=1.56))end.inert=false;
    }
    return ['',''];
  }
  return {update,frame};
}
