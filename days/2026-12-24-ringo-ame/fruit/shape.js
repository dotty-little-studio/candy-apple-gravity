import * as T from 'three/webgpu';

// Cubic profile from the stem well down to the blossom end.
// Each row holds two handles and the endpoint in (radius, height).
const profiles=[
  [[.14,.55,.2,.84,.43,.84],[.78,.84,1,.49,1,.09],
   [1,-.34,.77,-.84,.385,-.84],[.18,-.84,.14,-.68,0,-.68]],
  [[.125,.535,.205,.864,.445,.864],[.82,.864,1,.511,1,.114],
   [1,-.408,.768,-.866,.364,-.866],[.17,-.866,.128,-.736,0,-.736]],
  [[.135,.55,.24,.903,.5,.903],[.866,.903,1,.54,1,.165],
   [1,-.47,.867,-.908,.47,-.908],[.23,-.908,.14,-.717,0,-.717]]
];
const bell=x=>Math.exp(-x*x);
export function appleShape(variant=1){
  const rows=profiles[variant],path=new T.CurvePath();
  let start=new T.Vector2(0,rows[0][1]);
  for(const [a,b,c,d,e,f] of rows){
    const end=new T.Vector2(e,f);
    path.add(new T.CubicBezierCurve(start,new T.Vector2(a,b),new T.Vector2(c,d),end));
    start=end;
  }
  // Retain the shell generator's vertex ordering and UV seam.
  const g=new T.SphereGeometry(1,256,192);
  const p=g.attributes.position;
  for(let j=0;j<=192;j++){
    const {x:r,y:h}=path.getPoint(j/192);
    for(let i=0;i<=256;i++){
      const a=Math.PI-i*Math.PI/128;
      const crown=bell((h-.82)/.275),base=bell((h+.85)/.254);
      const ribs=Math.cos(5*a+.29*h+.38*Math.sin(2*a+.4))+.22*Math.sin(3*a-.56);
      const radial=r*(1+.014*Math.cos(2*a+.4)+.008*Math.sin(3*a+.6*h)
        +(.006+.010*crown+.013*base)*ribs);
      const falloff=r*r/(r*r+.061);
      const y=h+falloff*((.018*crown-.026*base)*ribs+.018*Math.cos(a+.65)*h);
      const x=radial*Math.cos(a)+.026*(h-.535);
      p.setXYZ(j*257+i,x,y,radial*Math.sin(a)*.979);
    }
  }
  g.computeVertexNormals();
  const n=g.attributes.normal;
  for(let j=0;j<=192;j++){
    const k=j*257;
    const v=new T.Vector3().fromBufferAttribute(n,k).add(new T.Vector3().fromBufferAttribute(n,k+256)).normalize();
    for(const i of [k,k+256])n.setXYZ(i,v.x,v.y,v.z);
  }
  for(let i=0;i<=256;i++){
    n.setXYZ(i,0,1,0);n.setXYZ(192*257+i,0,-1,0);
  }
  g.computeBoundingSphere();
  return g;
}

