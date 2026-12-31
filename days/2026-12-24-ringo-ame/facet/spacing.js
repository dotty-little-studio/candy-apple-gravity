import {Vector3,MathUtils} from 'three/webgpu';
const {smoothstep,clamp}=MathUtils;
const p=new Vector3(),u=new Vector3(),v=new Vector3();
const cells=36,step=cells/(2*Math.PI),weight=new Float64Array(cells);
const neighbours=[],kernel=[0,.71,1,.58,.17];

// Only mature co-moving plates read the density of their immediate arc.
// A lull, an impact, a new fracture or a reversal releases this bias.
// Measure projected *width* rather than counting dust as a broad plate.
export function spacing(active,center,frame,hz){
  let n=0,axis;
  weight.fill(0);
  for(const c of active){
    const o=c.orbit;
    if(!o)continue;
    o.room=0;
    if(!o.band||frame/hz-o.lastArc<1.8||o.departure||o.encounter||o.scatter||!(o.travel>.88)
        ||o.sweep<.63||frame-(c.touched??-Infinity)<2*hz||!c.track?.length)continue;
    const size=c.part.radius;
    if(size<.075||o.axis.dot(o.band)<.89)continue;
    p.subVectors(c.track.at(-1).p,center);
    const radius=p.length();
    if(radius<1.18||radius>2.88||Math.abs(p.dot(o.band))>.39*radius)continue;
    if(!axis){
      axis=o.band;
      u.set(0,0,1);
      if(Math.abs(axis.z)>.91)u.set(1,0,0);
      u.cross(axis).normalize();v.crossVectors(axis,u);
    }
    if(axis.dot(o.band)<.946)continue;
    const bin=(Math.atan2(p.dot(v),p.dot(u))*step+cells)%cells,j=Math.floor(bin),t=bin-j;
    const mature=smoothstep(o.travel,.88,2.18);
    const width=mature*clamp(size/radius,.032,.21);
    weight[j]+=width*(1-t);weight[(j+1)%cells]+=width*t;
    const row=neighbours[n++]??={};
    row.j=j;row.t=t;row.o=o;row.mature=mature;
  }
  if(n>=8){
    // Smooth the angular derivative over a span of about 35 degrees.
    // Leave an empty arc empty and allow faster inner bodies to pass.
    for(let i=0;i<n;i++){
      const a=neighbours[i];
      let gradient=0,load=0;
      for(let k=1;k<=4;k++){
        const gain=kernel[k],l=(a.j+cells-k)%cells,r=(a.j+k)%cells;
        const back=weight[l]*(1-a.t)+weight[(l+1)%cells]*a.t;
        const front=weight[r]*(1-a.t)+weight[(r+1)%cells]*a.t;
        gradient+=gain*(back-front);load+=gain*(back+front);
      }
      a.o.room=a.mature*smoothstep(load,.12,.39)*clamp(gradient*1.9,-1,1);
    }
  }
  for(const row of neighbours)row.o=null;
}
