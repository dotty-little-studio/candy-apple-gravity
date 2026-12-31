import {Matrix4,Vector3} from 'three/webgpu';

// A small silhouette in the existing caption identifies a curled sheet
// without outlining the glass in the scene. Draw once per selection.
let xy=new Float32Array(0),seen=new Uint32Array(0),serial=0;
export function layerMark({item,local},camera,canvas){
  if(!canvas){
    canvas=document.createElement('canvas');
    canvas.width=88;canvas.height=56;
    canvas.style.cssText='width:44px;height:28px;pointer-events:none';
    canvas.setAttribute('aria-hidden','true');
  }
  const {mesh,chip}=item,{geometry:g}=mesh;
  const a=g.attributes.position,index=g.index.array;
  const view=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    .multiply(mesh.matrixWorld);
  const point=new Vector3(),aspect=(camera.right-camera.left)/(camera.top-camera.bottom);
  // A fragment can share a vertex buffer with other faces. Touch only its
  // referenced vertices and reuse the projection workspace between choices.
  if(seen.length<a.count){
    xy=new Float32Array(a.count*2);
    seen=new Uint32Array(a.count);
  }
  serial++;
  let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
  for(const i of index){
    if(seen[i]===serial)continue;
    seen[i]=serial;
    point.fromBufferAttribute(a,i).applyMatrix4(view);
    const x=xy[2*i]=point.x*aspect,y=xy[2*i+1]=-point.y;
    l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);
  }
  const scale=Math.min(78/Math.max(1e-8,r-l),46/Math.max(1e-8,b-t));
  const x0=44-scale*(l+r)/2,y0=28-scale*(t+b)/2;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,88,56);
  // Adjacent front-facing triangles wind their common edge in opposite
  // directions. Cancel those pairs and trace only the remaining closed
  // paths. The nonzero fill still includes curled faces, holes and islands.
  const edges=new Map(),stride=2*a.count;
  function edge(u,v){
    const rev=v*stride+u,n=edges.get(rev);
    if(n===1)edges.delete(rev);
    else if(n)edges.set(rev,n-1);
    else{
      const key=u*stride+v;
      edges.set(key,(edges.get(key)??0)+1);
    }
  }
  for(let i=0;i<index.length;i+=3){
    const u=2*index[i],v=2*index[i+1],w=2*index[i+2];
    const x=xy[u],y=xy[u+1];
    if((xy[v]-x)*(xy[w+1]-y)<=(xy[w]-x)*(xy[v+1]-y))continue;
    edge(u,v);edge(v,w);edge(w,u);
  }
  const next=new Map();
  for(const [key,n] of edges){
    const u=Math.floor(key/stride),v=key-u*stride;
    if(!next.has(u))next.set(u,[]);
    for(let k=0;k<n;k++)next.get(u).push(v);
  }
  ctx.beginPath();
  for(const [u,out] of next)while(out.length){
    ctx.moveTo(x0+xy[u]*scale,y0+xy[u+1]*scale);
    for(let v=out.pop();v!==u;v=next.get(v).pop())
      ctx.lineTo(x0+xy[v]*scale,y0+xy[v+1]*scale);
    ctx.closePath();
  }
  ctx.fillStyle='#a7291f';ctx.fill();
  point.copy(local).add(chip.center).applyMatrix4(view);
  ctx.beginPath();
  ctx.arc(x0+point.x*aspect*scale,y0-point.y*scale,3.8,0,Math.PI*2);
  ctx.fillStyle='#fffaf3';ctx.fill();
  ctx.lineWidth=1.5;ctx.strokeStyle='#832119';ctx.stroke();
  // Keep the 2x drawing in the caption. No synchronous PNG readback.
  return canvas;
}
