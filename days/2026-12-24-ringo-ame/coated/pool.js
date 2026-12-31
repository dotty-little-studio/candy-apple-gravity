import * as T from 'three/webgpu';

// Shape only the syrup. A meridian travels down the coating, turns
// outwards onto the puddle, curls around its edge, then runs along the tray.
export function spreadOnTray(g,mm){
  const p=g.attributes.position;
  const sole=-.93-.018*mm;
  const at=(j,i)=>new T.Vector3().fromBufferAttribute(p,j*257+i);
  for(let i=0;i<=256;i++){
    const angle=Math.PI-i*Math.PI/128;
    const ca=Math.cos(angle),sa=Math.sin(angle);
    const start=at(148,i);
    const tangent=start.clone().sub(at(147,i)).normalize();
    // Flared meniscus with a convex shoulder surrounding a smaller
    // contact patch. Vary the roll width independently of its outline.
    const lobe=Math.sin(3*angle-.52);
    const reach=.758+.024*(mm-2.15)+.017*Math.sin(2*angle+.54)
      +.019*lobe+.011*Math.sin(6*angle)+.025*Math.exp(18*(Math.cos(angle-.9)-1));
    const width=.128+.027*Math.sin(2*angle-.94)+.012*lobe;
    const height=.069+.016*mm+.011*lobe+.008*Math.sin(2*angle-.2);
    const rim=(r,h)=>new T.Vector3(-.037+r*ca,sole+h,.009+r*sa);
    const point=rim(reach,height*.49);
    const turn=rim(reach-.072,height*.85);
    const plane=rim(reach-width,0);
    const lead=Math.max(.028,(start.y-turn.y)*.42);
    const join=new T.CubicBezierCurve3(start,start.clone().addScaledVector(tangent,lead),
      rim(reach-.116,height*.99),turn);
    const roll=new T.CubicBezierCurve3(turn,rim(reach-.024,height*.78),rim(reach,height*.74),point);
    const foot=new T.CubicBezierCurve3(point,rim(reach,height*.23),rim(reach-width*.34,0),plane);
    for(let j=149;j<=192;j++){
      const v=j<=161?join.getPoint((j-148)/13):
        j<=166?roll.getPoint((j-161)/5):
        j<=177?foot.getPoint((j-166)/11):
        rim((reach-width)*(192-j)/15,0);
      p.setXYZ(j*257+i,v.x,v.y,v.z);
    }
  }
}
