import {Vector3} from 'three/webgpu';
import {magnification} from './pursuit.js';

const clamp=x=>Math.max(0,Math.min(1,x));
const ease=x=>x*x*(3-2*x);
const svg='http://www.w3.org/2000/svg';

// Read the current camera and model only. Never feed the demonstration into
// the input handlers. On a tilted screen the sweep starts in the clear space
// below the skewer. The tip has the size of a touch, not that of a glass chip.
export function orbitInvitation(chrome){
  const node=document.createElementNS(svg,'svg');
  node.setAttribute('aria-hidden','true');
  node.id='orbitInvitation';
  node.innerHTML='<path/><circle r="10"/><circle r="3.5"/>';
  chrome.append(node);
  const [trail,halo,tip]=node.children;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const center=new Vector3(),p=new Vector3();
  let at,shown=false,learned=false,rehearsed=false,checkAt=-1,room=false;
  const off=()=>{if(shown)node.removeAttribute('data-active');shown=false;};
  // A substantial, near-side surface is legible even if it crosses the
  // fruit. Do not count an object behind the solid fruit or off the screen.
  function visible(s){
    const {fruit,camera,drawn}=s;
    if(!s.orbiting||s.nearby<4||s.finished||learned){
      checkAt=-1;room=false;
      return true;
    }
    if(s.clock<checkAt)return room;
    checkAt=s.clock+.16;
    camera.updateMatrixWorld();
    fruit.getWorldPosition(center);
    const width=innerWidth,height=innerHeight;
    const unit=width*camera.zoom/(camera.right-camera.left);
    const z=center.z,r=unit*magnification(camera,z);
    center.project(camera);
    let count=0;
    for(const o of drawn){
      if(!o.released||o.split||o.parent||o.chip.fine||o.part.radius<.085)continue;
      p.copy(o.chip.center).applyQuaternion(o.mesh.quaternion).add(o.mesh.position)
        .applyMatrix4(fruit.parent.matrixWorld);
      const dz=p.z-z;
      if(Math.abs(dz)>3.65)continue;
      const px=o.part.radius*unit*magnification(camera,p.z);
      if(px<4)continue;
      p.project(camera);
      if(Math.abs(p.x)>1||Math.abs(p.y)>1)continue;
      const x=(p.x-center.x)*width*.5,y=(p.y-center.y)*height*.5;
      if(dz<0&&x*x+y*y<r*r)continue;
      if(++count>=4)break;
    }
    room=count>=(room?2:4);
    return room;
  }

  function update(s,action,blocked){
    if(!s.hits||s.phase==='idle')learned=rehearsed=false;
    if(s.gesture?.arc?.claimed||s.band>.61)learned=true;
    if(action!=='arc'||s.gesture||blocked||learned||rehearsed||reduced.matches){
      at=undefined;off();return;
    }
    at??=s.clock;
    const t=(s.clock-at-1.35)/2.05;
    if(t>=1&&shown)rehearsed=true;
    if(t<=0||t>=1){off();return;}
    const {camera,fruit}=s;
    const width=innerWidth,height=innerHeight;
    camera.updateMatrixWorld();
    fruit.getWorldPosition(center);
    const unit=width*camera.zoom*magnification(camera,center.z)/(camera.right-camera.left);
    center.project(camera);
    const x=(1+center.x)*width*.5,y=(1-center.y)*height*.5;
    // Keep both ends outside the coating and above the lower controls.
    const rx=Math.min(unit*2.2,x-21,width-x-21);
    const ry=Math.min(unit*1.73,rx*.85,height-y-(height<500?95:152)-rx*.19);
    if(rx<1.55*unit||ry<1.23*unit){off();return;}
    const u=ease(clamp((t-.09)/.72));
    const angle=Math.PI*(.98-.96*u),a=Math.PI*.02;
    const dx=rx*Math.cos(angle),dy=ry*Math.sin(angle);
    const start=Math.min(Math.PI-a,angle+Math.PI*.41);
    const bx=rx*Math.cos(start),by=ry*Math.sin(start);
    node.setAttribute('data-active','');
    node.style.opacity=String(.88*ease(clamp(t/.14))*ease(clamp((1-t)/.25)));
    const tilt='translate('+x+' '+y+') rotate(-12)';
    trail.setAttribute('transform',tilt);
    // On an ellipse the angle and path length are not proportional.
    // Use exactly the same endpoint as the head of the gesture.
    trail.setAttribute('d','M'+bx+' '+by+' A'+rx+' '+ry+' 0 0 0 '+dx+' '+dy);
    for(const dot of [tip,halo])dot.setAttribute('transform',tilt+' translate('+dx+' '+dy+')');
    shown=true;
  }
  return {visible,update};
}
