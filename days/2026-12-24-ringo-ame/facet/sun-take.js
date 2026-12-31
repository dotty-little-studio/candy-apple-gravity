// A repeatable grip and stroke in material coordinates. The first frame
// is the instant the hand leaves the stick. No stored shards or light path.
import {Vector3 as V} from 'three/webgpu';
import {stroke} from './touch.js';
import {hz} from './dynamics.js';

export const release=hz/4,contact=release+318;
export function lift(seq,stickX){
  seq.start(0);
  seq.carry(0,release,new V(.5464,.59985,-.35851));
  seq.carry(release,release,null,new V(.1572,.1685,-.1034),new V(stickX,1.589,0));
}
export function input(outer,col=77,row=93,dx=5,dy=88){
  if(!Number.isInteger(col)||!Number.isInteger(row)||col<0||col>255||row<7||row>147||
    !Number.isFinite(dx)||!Number.isFinite(dy))return input(outer);
  const i=row*257+col,{position,normal,filmMM}=outer.attributes;
  const p=new V().fromBufferAttribute(position,i),n=new V().fromBufferAttribute(normal,i);
  const {swipe,flick,force}=stroke(dx,dy,67,323,1.56,false,false);
  const vertical=Math.abs(dy)>Math.abs(dx)*1.55?Math.sign(dy):0;
  return {target:{col,row,p,n,skinMM:filmMM.getX(i),flick,vertical},force,swipe};
}
