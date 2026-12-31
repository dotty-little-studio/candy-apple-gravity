import {MathUtils,Vector3,Quaternion} from 'three/webgpu';
import {magnification} from './pursuit.js';
import {radius as woodRadius} from './skewer.js';

const y=new Vector3(0,1,0);
export const heading=q=>Math.atan2(2*(q.w*q.y+q.x*q.z),1-2*(q.x*q.x+q.y*q.y));
export const deltaAngle=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const yaw=a=>new Quaternion().setFromAxisAngle(y,a);

// Rank existing hinges by their free lever, lift and distance to the
// stick axis. A twist alone cannot nucleate a fracture on intact skin.
export function loosen(held,speed){
  if(Math.abs(speed)<4.5)return;
  let selected,peak=.032;
  for(const {part} of held){
    const {axis,pivot,angle}=part.joint;
    const v=new Vector3(),arm=new Vector3(),a=part.geometry.attributes.position;
    for(let i=0;i<a.count;i+=2){
      v.fromBufferAttribute(a,i);
      arm.copy(v).sub(pivot);
      const lever=arm.addScaledVector(axis,-axis.dot(arm)).length();
      const load=Math.sin(part.to*angle)*lever*Math.hypot(v.x,v.z)*(speed/7)**2;
      if(load<=peak)continue;
      peak=load;
      selected={lip:part.id,p:v.clone(),n:part.normal.clone(),fromTurn:true,load};
    }
  }
  return selected;
}

// The stick is narrow on a phone. Expand only the visible part of it,
// stopping above the shoulder. The fruit, not the table or camera, turns.
export function spindle(stick,camera,canvas,visible){
  stick.updateWorldMatrix(true,false);
  camera.updateMatrixWorld();
  const {left,top,width,height}=canvas.getBoundingClientRect();
  const point=h=>stick.userData.centerline?.(h)??new Vector3(0,h,0);
  const project=h=>{
    const p=point(h).applyMatrix4(stick.matrixWorld);
    const z=p.z;
    p.project(camera);
    return [left+(1+p.x)*width/2,top+(1-p.y)*height/2,z];
  };
  const tail=stick.userData.free?-.814:-.34;
  const tip=project(.814).slice(0,2),root=project(tail).slice(0,2);
  const scale=width*camera.zoom/(camera.right-camera.left);
  const radius=MathUtils.clamp(.095*scale,15,29);
  const dx=root[0]-tip[0],dy=root[1]-tip[1];
  const alongStick=(x,y)=>MathUtils.clamp(((x-tip[0])*dx+(y-tip[1])*dy)/Math.max(1,dx*dx+dy*dy),0,1);
  const heightAt=(x,y)=>MathUtils.lerp(.814,tail,alongStick(x,y));
  const gripPoint=(x,y)=>point(heightAt(x,y)).applyMatrix4(stick.matrix);
  function aim(x,y,type){
    const length=Math.hypot(dx,dy);
    if(length<2)return;
    const along=((x-root[0])*dx+(y-root[1])*dy)/length;
    if(along>=.032*scale)return;
    const [u,v,z]=project(heightAt(x,y));
    const offset=Math.hypot(x-u,y-v);
    if(offset>radius||visible&&!visible(gripPoint(x,y)))return;
    // Only the narrow shaft wins over a direct hit on transparent sugar.
    // Keep the rest of the old grip area available for near misses.
    const width=woodRadius*scale*magnification(camera,z);
    const core=type==='touch'?MathUtils.clamp(width+1,3,6):MathUtils.clamp(width*.8,1.25,5);
    return {shaft:offset<=core};
  }
  return {tip,root,span:Math.min(1.22*scale,width*.405),gripPoint,heightAt,aim,
    accepts:(x,y)=>!!aim(x,y)};
}

// Use a bounded angular speed and a short dry-friction coast. A fast
// release doesn't lose the last pointer event between animation frames.
export function dial(){
  let requested=0,applied=0,velocity=0,grip=false,coast=false,guide=null;
  return {
    get moving(){return !!guide||grip||coast||Math.abs(requested-applied)>1e-6;},
    get speed(){return velocity;},
    get grip(){return grip;},
    aim(angle){
      this.stop();
      guide={angle,t:0,length:.24+.165*Math.abs(angle)};
    },
    start(){guide=null;grip=true;coast=false;requested=applied=velocity=0;},
    drag(radians){requested=radians;},
    release(speed){
      grip=false;
      velocity=MathUtils.clamp(speed,-7,7);
      coast=!!velocity;
    },
    stop(){guide=null;grip=coast=false;requested=applied=velocity=0;},
    step(dt){
      if(!dt)return 0;
      const before=applied;
      if(guide){
        guide.t+=dt;
        requested=guide.angle*MathUtils.smoothstep(guide.t,0,guide.length);
        if(guide.t>=guide.length)guide=null;
      }
      if(coast){
        const end=Math.sign(velocity)*Math.max(0,Math.abs(velocity)-54*dt);
        requested+=(end+velocity)*.5*Math.min(dt,Math.abs(velocity)/54);
        velocity=end;coast=!!end;
      }
      applied+=MathUtils.clamp(requested-applied,-13*dt,13*dt);
      if(grip)velocity=(applied-before)/dt;
      return applied-before;
    }
  };
}
