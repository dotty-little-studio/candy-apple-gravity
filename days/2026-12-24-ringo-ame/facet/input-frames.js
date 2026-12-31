import {Group,Mesh,Object3D,Vector3 as V} from 'three/webgpu';
import {magnification} from './pursuit.js';
import {fingerPicker} from './finger.js';

// The input timestamp can precede dispatch by several rendered frames.
// Remember only the pose needed for picking. No simulation history is
// sought or branched here, and none of these objects enter the scene.
export function pickupFrames(canvas,camera,rig,fruit,stick,items,skin,shell){
  const frames=[],proxies=[],candidates=[];
  const view=camera.clone(),root=new Group(),body=new Group();
  const shaft=new Mesh(stick.geometry,stick.material);
  root.add(body);
  const pick=fingerPicker(canvas,view,root,body,shaft,candidates,
    ray=>skin(ray,body.matrixWorld),ray=>shell(ray,body.matrixWorld));
  let next=0,count=0;
  const capacity=10,limit=80,crossingMs=55,extraPixels=7;
  const slot=()=>({p:new V(),q:rig.quaternion.clone()});
  function save(to,from){to.p.copy(from.position);to.q.copy(from.quaternion)}
  function restore(to,from){to.position.copy(from.p);to.quaternion.copy(from.q)}
  function invalidate(){count=next=0}
  function clear(){
    invalidate();
    // The centerline callback closes over the last picked frame and all
    // of its fragments, even after the frame ring itself has been emptied.
    delete shaft.userData.centerline;
    pick.clear();
    for(const proxy of proxies)if(proxy)root.remove(proxy.mesh);
    frames.length=candidates.length=proxies.length=0;
  }
  function record(tick,air){
    const f=frames[next]??={eye:slot(),projection:camera.projectionMatrix.clone(),
      rig:slot(),fruit:slot(),stick:slot(),parts:[]};
    next=(next+1)%capacity;count=Math.min(count+1,capacity);
    save(f.eye,camera);save(f.rig,rig);save(f.fruit,fruit);save(f.stick,stick);
    f.projection.copy(camera.projectionMatrix);
    f.zoom=camera.zoom;f.slope=camera.depthSlope;f.tick=tick;
    f.free=stick.userData.free;
    f.bow=stick.userData.centerline(0);
    f.n=0;
    if(air)for(const item of items){
      if(!item.released||item.split||item.chip.fine||item.screenDisk?.outside||
        item.part.kind==='dust'||item.part.kind==='grit'||item.chip.frame>=tick)continue;
      const part=f.parts[f.n++]??=slot();
      part.source=item;
      save(part,item.mesh);
    }
    f.at=performance.now();
  }
  function pose(f){
    restore(view,f.eye);
    view.zoom=f.zoom;view.depthSlope=f.slope;
    view.left=camera.left;view.right=camera.right;view.top=camera.top;view.bottom=camera.bottom;
    view.near=camera.near;view.far=camera.far;view.coordinateSystem=camera.coordinateSystem;
    view.projectionMatrix.copy(f.projection);
    view.projectionMatrixInverse.copy(f.projection).invert();
    restore(root,f.rig);restore(body,f.fruit);restore(shaft,f.stick);
    shaft.userData.free=f.free;
    shaft.userData.centerline=y=>stick.userData.centerline(y,f.bow);
    const parent=f.free?root:body;
    if(shaft.parent!==parent)parent.add(shaft);
    if(f.free)body.updateWorldMatrix(true,false);
    return {camera:view,stick:shaft,fruit:body,rig:root,frame:f};
  }
  function at(stamp){
    if(count<2||performance.now()-stamp>limit)return;
    for(let j=1;j<=count;j++){
      const f=frames[(next+capacity-j)%capacity];
      if(f.at>stamp)continue;
      if(j===1||stamp-f.at>limit||f.free!==stick.userData.free)return;
      return pose(f);
    }
  }
  function contact(f,x,y,pad,behind=false){
    candidates.length=0;
    for(let i=0;i<f.n;i++){
      const p=f.parts[i],item=p.source;
      if(!item.released||item.split)continue;
      const proxy=proxies[i]??={mesh:new Object3D(),released:true};
      proxy.part=item.part;proxy.chip=item.chip;proxy.source=item;
      proxy.mesh.geometry=item.mesh.geometry;
      if(!proxy.mesh.parent)root.add(proxy.mesh);
      restore(proxy.mesh,p);
      candidates.push(proxy);
    }
    const hit=pick(x,y,f.tick,pad,true,behind);
    if(!hit)return;
    // Reattach the exact material point at its current position. Grabbing
    // a moving plate must never pull it back to its old screen position.
    hit.item=hit.item.source;
    // Proxies are reused by the next press. Keep only stable references.
    if(hit.stack)for(const face of hit.stack)face.item=face.item.source;
    const {mesh,chip}=hit.item;
    mesh.updateWorldMatrix(true,false);
    const point=hit.local.clone().add(chip.center).applyMatrix4(mesh.matrixWorld);
    hit.at=rig.worldToLocal(point.clone());
    const px=canvas.clientWidth*camera.zoom/(camera.right-camera.left);
    hit.scale=1/(px*magnification(camera,point.z));hit.diameter=2*px;
    hit.inv.copy(rig.quaternion).invert();
    hit.forward.applyQuaternion(root.quaternion).applyQuaternion(hit.inv);
    return hit;
  }
  // Last resort for a moving sheet that has just crossed the press.
  // Require an exact prior face (no halo), open space at the press, and
  // a nearby, unoccluded material point now. Reuse the input ring only.
  function recent(stamp,past,x,y,pad,behind,live){
    if(count<2)return;
    const now=performance.now(),start=past??frames[(next+capacity-1)%capacity];
    if(!start.n||now-stamp>limit||stamp<start.at||stamp-start.at>crossingMs)return;
    if((past&&!pick.clearRay(x,y))||!live.clearRay(x,y))return;
    for(let j=2;j<=count;j++){
      const f=frames[(next+capacity-j)%capacity];
      if(f.at>=start.at)continue;
      if(stamp-f.at>crossingMs||now-f.at>limit||f.free!==stick.userData.free||!f.n)return;
      pose(f);
      const hit=contact(f,x,y,0,behind);
      if(hit)return live.nearby(hit,x,y,pad+extraPixels)?hit:undefined;
    }
  }
  return {clear,invalidate,record,at,contact,recent};
}
