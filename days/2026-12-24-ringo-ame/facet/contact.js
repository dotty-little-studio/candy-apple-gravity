import {Matrix4} from 'three/webgpu';

// Rapier uses a reduced hull inside the peel so it will not eject the
// sugar at fracture. Resolve the remaining plane constraint on the actual
// 3D pose, after rotation interpolation and before picking / lighting.
// Coordinates here are in the table rig, never camera or screen space.
const points=new WeakMap();

function occupied(g){
  const index=g.index,vertices=g.attributes.position;
  const cached=points.get(g);
  if(cached&&cached.index===index&&cached.version===index?.version&&cached.vertexVersion===vertices.version)return cached;
  // The cut skin retains unused vertices under holes, and has reserved
  // wall capacity. Only indexed vertices can touch the plane.
  let xyz=vertices.array;
  if(index){
    const seen=new Uint8Array(vertices.count);
    for(const i of index.array)seen[i]=1;
    const live=new Float32Array(xyz.length);
    let k=0;
    for(let i=0;i<seen.length;i++)if(seen[i]){
      live[k++]=xyz[i*3];live[k++]=xyz[i*3+1];live[k++]=xyz[i*3+2];
    }
    xyz=live.subarray(0,k);
  }
  const entry={index,version:index?.version,vertexVersion:vertices.version,xyz};
  points.set(g,entry);
  return entry;
}

// The second matrix row maps a local vertex to its table-normal height.
export function lowestPoint(geometry,matrix){
  const e=matrix.elements,x=e[1],y=e[5],z=e[9];
  const data=occupied(geometry);
  if(data.x!==x||data.y!==y||data.z!==z){
    const p=data.xyz;
    let h=Infinity;
    for(let i=0;i<p.length;i+=3)h=Math.min(h,x*p[i]+y*p[i+1]+z*p[i+2]);
    data.x=x;data.y=y;data.z=z;data.h=h;
  }
  return e[13]+data.h;
}

export function tableContact(fruit,floor){
  const identity=new Matrix4(),matrices=[];
  const connected=[];
  let bottom;
  function visit(node,base,depth){
    if(!node.visible)return;
    const m=matrices[depth]??=new Matrix4();
    node.updateMatrix();
    m.multiplyMatrices(base,node.matrix);
    if(node.isMesh&&!node.geometry.attributes.crackArm)
      bottom=Math.min(bottom,lowestPoint(node.geometry,m));
    for(const child of node.children)visit(child,m,depth+1);
  }
  return function seat(items,plane=floor,moveFruit=true){
    // At this height even an inverted stick is clear of the plane.
    if(fruit.position.y>plane-floor+1.43)return 0;
    bottom=Infinity;
    visit(fruit,identity,0);
    // Pending pieces live next to the fruit in the scene graph. Their
    // final hinge pose follows it up to the exact tick of separation.
    for(const item of items)if(!item.released&&item.mesh.visible){
      connected.push(item.mesh);
      visit(item.mesh,identity,0);
    }
    const dy=Math.max(0,plane-bottom);
    if(dy>0&&moveFruit){
      fruit.position.y+=dy;
      for(const mesh of connected)mesh.position.y+=dy;
    }
    connected.length=0;
    return dy;
  };
}
