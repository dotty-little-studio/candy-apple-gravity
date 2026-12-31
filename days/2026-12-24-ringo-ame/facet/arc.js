import {Vector3 as V,Matrix3,MathUtils} from 'three/webgpu';
import {magnification} from './pursuit.js';

// Freeze the origin once, so camera follow alone cannot be a gesture.
// Use CSS pixels, projected at the fruit, for pen, touch and mouse alike.
export function beginArc(e,canvas,camera,fruit,rig){
  const p=fruit.getWorldPosition(new V()),rect=canvas.getBoundingClientRect();
  const scale=rect.width*camera.zoom*magnification(camera,p.z)/(camera.right-camera.left);
  const {x,y}=p.project(camera);
  const arc={cx:rect.left+(x+1)*rect.width/2,cy:rect.top+(1-y)*rect.height/2,
    scale,inverse:rig.quaternion.clone().invert(),points:[],angle:0,travel:0,sent:0};
  traceArc(arc,e);
  return arc.points.length?arc:null;
}

// Fit a projected circle centred on the fruit: A x² + 2B xy + C y² = 1.
// A round trace has no unique tilt. Keep the shallow angle of the study.
function plane(points,span){
  let a=.01,b=0,c=0,d=.01,f=0,h=.01,j=0,k=0,l=0;
  for(const p of points){
    const u=p.x*p.x,v=2*p.x*p.y,w=p.y*p.y;
    a+=u*u;b+=u*v;c+=u*w;d+=v*v;f+=v*w;h+=w*w;
    j+=u;k+=v;l+=w;
  }
  const inv=new Matrix3().set(a,b,c,b,d,f,c,f,h).invert();
  const {x:A,y:B,z:C}=new V(j,k,l).applyMatrix3(inv);
  const flat=Math.hypot(C-A,2*B)/Math.max(.001,A+C);
  const clarity=MathUtils.smoothstep(span,.57,1.48)*MathUtils.smoothstep(flat,.09,.43);
  const tilt=MathUtils.lerp(.26,Math.atan2(-2*B,C-A)*.5,clarity);
  const dip=MathUtils.lerp(.35,.24+.17*(1-Math.min(1,flat)),clarity);
  const up=Math.sqrt(1-dip*dip);
  return new V(-Math.sin(tilt)*up,Math.cos(tilt)*up,dip);
}
export function traceArc(a,e,final=false){
  const p=new V((e.clientX-a.cx)/a.scale,(a.cy-e.clientY)/a.scale,0);
  const r=p.length(),list=a.points,last=list.at(-1);
  if(r<.62||r>3.48){a.outside=true;return;}
  if(!last){list.push(p);return;}
  if(a.outside||list.length>=160){list.length=0;list.push(p);a.outside=false;a.sent=a.angle=a.travel=0;return;}
  if(p.distanceTo(last)>.027){
    const da=Math.atan2(last.x*p.y-last.y*p.x,last.dot(p));
    a.angle+=da;a.travel+=Math.abs(da);
    list.push(p);
  }
  const span=Math.abs(a.angle);
  if(!a.claimed){
    if(span<.49||list.length<4||span<.79*a.travel)return;
    // A straight timeline drag or a flick changes polar angle too.
    // Require genuine curvature relative to the chord of the stroke.
    const first=list[0],dx=p.x-first.x,dy=p.y-first.y;
    const bend=Math.max(...list.map(q=>Math.abs(dx*(q.y-first.y)-dy*(q.x-first.x))));
    if(bend<Math.max(.022,.038*(dx*dx+dy*dy)))return;
    a.claimed=true;
  }
  const step=a.angle-a.sent;
  if(Math.abs(step)<(final?.015:.115))return;
  a.sent=a.angle;
  const axis=plane(list,span).multiplyScalar(Math.sign(step)).applyQuaternion(a.inverse);
  // Keep the samples in screen coordinates for the next chord and fit.
  const point=p.clone().applyQuaternion(a.inverse);
  return {angle:Math.abs(step),axis,point};
}
