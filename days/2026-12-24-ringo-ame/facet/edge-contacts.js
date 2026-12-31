import {Matrix4} from 'three/webgpu';

// For permitted near misses. Project the indexed triangles into CSS
// pixels, including the narrow cut walls. A plate's mass centre need not be
// on its surface, and a nearly edge-on ribbon can pass between sample rays.
export function edgeContacts(){
  const clip=new Matrix4(),world=new Matrix4();
  let xy=new Float64Array(0);
  return function nearest(items,view,rect,x,y,reach){
    const results=[];
    clip.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
    const hw=rect.width/2,hh=rect.height/2,ox=rect.left+hw-x,oy=rect.top+hh-y;
    for(const item of items){
      const {geometry:g,matrixWorld}=item.mesh;
      const a=g.attributes.position,index=g.index?.array;
      if(xy.length<2*a.count)xy=new Float64Array(2*a.count);
      const m=world.multiplyMatrices(clip,matrixWorld).elements;
      for(let i=0;i<a.count;i++){
        const u=a.getX(i),v=a.getY(i),w=a.getZ(i);
        const h=m[3]*u+m[7]*v+m[11]*w+m[15];
        const z=m[2]*u+m[6]*v+m[10]*w+m[14];
        if(h<=0||z<0||z>h){xy[2*i]=xy[2*i+1]=NaN;continue}
        xy[2*i]=ox+hw*(m[0]*u+m[4]*v+m[8]*w+m[12])/h;
        xy[2*i+1]=oy-hh*(m[1]*u+m[5]*v+m[9]*w+m[13])/h;
      }
      let best=reach*reach,px,py;
      function edge(ax,ay,bx,by,cx,cy){
        const dx=bx-ax,dy=by-ay;
        const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)));
        const u=ax+dx*t,v=ay+dy*t,d=u*u+v*v;
        if(!(d<best))return;
        best=d;
        // A subpixel step into this triangle removes edge/vertex ambiguity
        // when the final, depth-tested ray lands on a shared boundary.
        // At an endpoint, moving toward the opposite vertex would
        // still leave the ray on a boundary. Aim toward the centroid.
        const ix=(ax+bx+cx)/3-u,iy=(ay+by+cy)/3-v;
        const s=Math.min(.04,.035/(Math.hypot(ix,iy)||1));
        px=x+u+ix*s;py=y+v+iy*s;
      }
      const count=index?.length??a.count;
      for(let i=0;i<count;i+=3){
        const j=index?index[i]*2:2*i,k=index?index[i+1]*2:j+2,l=index?index[i+2]*2:k+2;
        const ax=xy[j],ay=xy[j+1],bx=xy[k],by=xy[k+1],cx=xy[l],cy=xy[l+1];
        if(Math.min(ax,bx,cx)>reach||Math.max(ax,bx,cx)<-reach||
          Math.min(ay,by,cy)>reach||Math.max(ay,by,cy)<-reach)continue;
        if(!(Math.abs((bx-ax)*(cy-ay)-(by-ay)*(cx-ax))>1e-9))continue;
        edge(ax,ay,bx,by,cx,cy);edge(bx,by,cx,cy,ax,ay);edge(cx,cy,ax,ay,bx,by);
      }
      if(px!==undefined)results.push({x:px,y:py,d2:best});
    }
    return results.sort((a,b)=>a.d2-b.d2);
  };
}
