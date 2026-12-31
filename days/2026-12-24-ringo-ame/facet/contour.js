import {Vector3 as V} from 'three/webgpu';

export const edge=(a,b)=>Math.min(a,b)*1000000+Math.max(a,b);

// An idle job can be abandoned by the next tap. Keep any intersections
// private to this peel, including the normals used by the first crack flash.
export function contour(net){
  const nodes=new Map(net.nodes),{outer,inner}=net;
  let next=outer.attributes.position.count+net.crossings;
  const point=i=>nodes.get(i)?.p??new V().fromBufferAttribute(outer.attributes.position,i);
  function insert(ids,weights){
    const src=new Map();
    for(let j=0;j<ids.length;j++){
      const id=ids[j],w=weights[j];
      for(const [k,t] of nodes.get(id)?.src??[[id,1]])src.set(k,(src.get(k)??0)+t*w);
    }
    // The same barycentric point on both original skins. No smoothing of
    // the apple or interpolation between unrelated points across a hole.
    const id=next++,p=new V(),n=new V(),back=new V(),v=new V();
    for(const [i,t] of src){
      p.addScaledVector(v.fromBufferAttribute(outer.attributes.position,i),t);
      n.addScaledVector(v.fromBufferAttribute(outer.attributes.normal,i),t);
      back.addScaledVector(v.fromBufferAttribute(inner.attributes.position,i),t);
    }
    nodes.set(id,{id,p,n:n.normalize(),src:[...src],depth:38*p.distanceTo(back)});
    return id;
  }
  function splitter(fraction,locked){
    const cuts=new Map();
    function cross(a,b){
      const k=edge(a,b);
      let id=cuts.get(k);
      if(id!==undefined)return id;
      const t=fraction(a,b);
      // End on an existing vertex where an older cut already has a mate.
      // Never leave a T-junction on an earlier plate or a rolled lip.
      if(locked(a,b,k)||t<.012||t>.988)id=t<.5?a:b;
      else id=insert([a,b],[1-t,t]);
      cuts.set(k,id);
      return id;
    }
    function tri(list,a,b,c){
      if(a!==b&&a!==c&&b!==c)list.push(a,b,c);
    }
    // Rotate the triangle so a is the singleton material. Its neighbour
    // takes the complementary quadrilateral, with identical cut indices.
    function split(a,b,c,A,B){
      const i=cross(a,b),j=cross(c,a);
      tri(A,a,i,j);
      if(i===a){tri(B,a,b,j);tri(B,b,c,j);}
      else {tri(B,i,b,c);tri(B,i,c,j);}
    }
    return function distribute(a,b,c,A,B,C){
      if(A===B&&B===C){A.push(a,b,c);return;}
      if(B===C)return split(a,b,c,A,B);
      if(C===A)return split(b,c,a,B,C);
      if(A===B)return split(c,a,b,C,A);
      // Three different regions meet at one shared point inside the face.
      const i=cross(a,b),j=cross(b,c),k=cross(c,a);
      const m=insert([a,b,c],[1/3,1/3,1/3]);
      tri(A,a,i,m);tri(A,a,m,k);
      tri(B,b,j,m);tri(B,b,m,i);
      tri(C,c,k,m);tri(C,c,m,j);
    };
  }
  return {nodes,point,splitter,get crossings(){return next-outer.attributes.position.count;}};
}
