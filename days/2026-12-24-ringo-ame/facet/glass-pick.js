// Picking runs on the original, two-sided indexed triangles. The GPU
// renders those same indices in three batches with the fragment transforms.
import {Mesh,MeshBasicMaterial,DoubleSide,Vector3 as V,Raycaster} from 'three/webgpu';
import {cast,magnification} from './pursuit.js';

import {edgeContacts} from './edge-contacts.js';

export function fingerPicker(canvas,camera,rig,fruit,stick,items,skin,shell){
  const probe=new Raycaster(),proxy=new Mesh(undefined,new MeshBasicMaterial({side:DoubleSide}));
  const center=new V(),points=[],touchable=[];
  function ray(x,y,rect){
    cast(probe,{x:2*(x-rect.left)/rect.width-1,y:1-2*(y-rect.top)/rect.height},camera);
  }
  const nearest=edgeContacts();
  // The front of each *distinct* sheet counts once. Keep its actual
  // contact rather than treating the inside and outside as two layers.
  function faces(x,y,rect){
    ray(x,y,rect);
    const hits=[];
    for(const item of touchable){
      proxy.geometry=item.mesh.geometry;
      proxy.matrixWorld.copy(item.mesh.matrixWorld);
      points.length=0;proxy.raycast(probe,points);
      let face;
      for(const h of points){
        if(face&&h.distance>=face.distance)continue;
        const z=center.copy(h.point).project(camera).z;
        if(z>=0&&z<=1)face=h;
      }
      if(face)hits.push({item,point:face.point,distance:face.distance});
    }
    return hits.sort((a,b)=>a.distance-b.distance);
  }
  let gripLimit;
  function blocked(){
    // Keep a direct press on the stick or attached candy for that control.
    gripLimit=shell(probe)?.distance??Infinity;
    points.length=0;stick.raycast(probe,points);
    for(const h of points)gripLimit=Math.min(h.distance,gripLimit);
    return Math.min(skin(probe)?.distance??Infinity,gripLimit);
  }
  function clearRay(x,y){
    prepareLayers();
    ray(x,y,canvas.getBoundingClientRect());
    return blocked()===Infinity;
  }
  // An edge passing behind the fruit may have its nearest point *under*
  // the peel. Find the first clear ray outward, then test the actual glass
  // along that short segment. Never move or inflate the occluder.
  function rim(x,y,rect,pad){
    const uv=center.setFromMatrixPosition(fruit.matrixWorld).project(camera);
    const dx=x-rect.left-(1+uv.x)*rect.width/2,dy=y-rect.top-(1-uv.y)*rect.height/2;
    const r=Math.hypot(dx,dy);
    if(r<=pad)return;
    const nx=dx/r,ny=dy/r;
    function clear(d){
      ray(x+nx*d,y+ny*d,rect);
      return blocked()===Infinity;
    }
    if(!clear(pad))return;
    let lo=0,hi=pad;
    while(hi-lo>.2){
      const mid=(lo+hi)/2;
      if(clear(mid))hi=mid;else lo=mid;
    }
    for(let d=hi;d<=pad;d++){
      const hits=faces(x+nx*d,y+ny*d,rect);
      if(hits.length&&blocked()===Infinity)return hits;
    }
  }
  function constraint(item,local,point,px,stack,index){
    const {chip}=item,inv=rig.quaternion.clone().invert();
    return {hit:chip.batch.id,id:chip.id,local,at:rig.worldToLocal(point.clone()),
      inv,scale:1/(px*magnification(camera,point.z)),diameter:2*px,
      forward:probe.ray.direction.clone().applyQuaternion(inv),item,stack,index};
  }
  // Keep the original contacts and their order. Both the caption and the
  // next switch test the same moving material point against the same solids.
  const point=new V();
  function prepareLayers(){
    camera.updateMatrixWorld();
    fruit.updateWorldMatrix(true,true);stick.updateWorldMatrix(true,false);
  }
  function available({item,local}){
    const {mesh,chip}=item;
    if(!item.released||item.split||item.screenDisk?.outside)return false;
    mesh.updateWorldMatrix(true,false);
    point.copy(local).add(chip.center).applyMatrix4(mesh.matrixWorld);
    const uv=center.copy(point).project(camera);
    if(uv.z<0||uv.z>1||Math.abs(uv.x)>1||Math.abs(uv.y)>1)return false;
    cast(probe,uv,camera);
    return probe.ray.origin.distanceTo(point)<blocked()-.0001;
  }
  // The historical hit must still be visible and close to this same
  // screen point. A fast departure must not pick a distant sheet.
  function nearby(hit,x,y,reach){
    prepareLayers();
    if(!available(hit))return false;
    const rect=canvas.getBoundingClientRect(),uv=center.copy(point).project(camera);
    return Math.hypot(rect.left+(1+uv.x)*rect.width/2-x,
      rect.top+(1-uv.y)*rect.height/2-y)<=reach;
  }
  function layers(p){
    prepareLayers();
    // The captured contact always belongs to the player. Never discard a
    // hidden alternative: it may come back into view during this press.
    let order=1,count=1;
    for(let i=0;i<p.stack.length;i++){
      if(i===p.index||!available(p.stack[i]))continue;
      count++;
      if(i<p.index)order++;
    }
    return {order,count};
  }
  function change(p,direction){
    const {stack}=p;
    if(!stack)return;
    prepareLayers();
    const px=canvas.clientWidth*camera.zoom/(camera.right-camera.left);
    for(let i=1;i<stack.length;i++){
      const index=(p.index+direction*i+stack.length)%stack.length;
      const {item,local}=stack[index];
      if(!available(stack[index]))continue;
      return constraint(item,local,point,px,stack,index);
    }
  }
  function pick(x,y,tick,pad=0,layers=false,behind=false){
    const rect=canvas.getBoundingClientRect();
    camera.updateMatrixWorld();rig.updateWorldMatrix(true,false);
    const px=rect.width*camera.zoom/(camera.right-camera.left);
    touchable.length=0;
    for(const item of items){
      const {mesh,chip:c,part}=item;
      if(!item.released||item.split||c.fine||part.kind==='dust'||part.kind==='grit'||
         c.frame>=tick||item.screenDisk?.outside)continue;
      mesh.updateWorldMatrix(true,false);
      center.copy(c.center).applyMatrix4(mesh.matrixWorld);
      const r=part.radius*px*magnification(camera,center.z+part.radius);
      if(r<2.5)continue;
      center.project(camera);
      const dx=rect.left+(1+center.x)*rect.width/2-x,dy=rect.top+(1-center.y)*rect.height/2-y;
      if(Math.hypot(dx,dy)<=2*r+pad+1)touchable.push(item);
    }
    if(!touchable.length)return;
    fruit.updateWorldMatrix(true,true);
    let hits=faces(x,y,rect);
    let limit=blocked();
    if(!hits.length||hits[0].distance>=limit-.0001){
      if(!pad||gripLimit!==Infinity)return;
      // At the limb, first follow the outline outward. A neighbouring
      // flake's free edge can otherwise steal a partially hidden plate.
      hits=limit===Infinity?undefined:rim(x,y,rect,pad);
      limit=Infinity;
      if(!hits)for(const edge of nearest(touchable,camera,rect,x,y,pad)){
        const near=faces(edge.x,edge.y,rect);
        if(!near.length)continue;
        limit=blocked();
        if(near[0].distance<limit-.0001){hits=near;break}
      }
      if(!hits)return;
    }
    const localAt=({item,point})=>item.mesh.worldToLocal(point.clone()).sub(item.chip.center);
    let stack;
    if(layers&&hits.length>1&&hits[1].distance<limit-.0001){
      stack=[];
      for(const hit of hits){
        if(hit.distance>=limit-.0001)break;
        stack.push({item:hit.item,local:localAt(hit)});
      }
    }
    const index=stack&&behind?1:0,hit=hits[index];
    return constraint(hit.item,stack?stack[index].local:localAt(hit),hit.point,px,stack,index);
  }
  pick.clearRay=clearRay;
  pick.nearby=nearby;
  pick.change=change;
  pick.layers=layers;
  pick.clear=()=>{
    points.length=touchable.length=0;
    proxy.geometry=null;
  };
  return pick;
}
