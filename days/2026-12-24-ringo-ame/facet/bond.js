import {MathUtils} from 'three/webgpu';
const {clamp,smoothstep}=MathUtils;

// A gravity-mode tap can drive a long crack without freeing its whole
// footprint. Keep the existing gesture paths for swipes, turns and demos.
export function firmTap(hit,force){
  return hit.g===1&&hit.press&&!hit.fromTurn&&!hit.assist&&!hit.drag&&
    !hit.vertical&&!hit.flick&&force>=1.31;
}

// Evaluate support on the actual contour, before subdividing the impact
// notch. The coating depths come from the paired surfaces in millimetres.
// Coefficients tune the interaction; they are not measured material data.
export function measureBond(mesh,primary,profile,lost,force,adhesion){
  let length=0,free=0,seamed=0,support=0,stock=0;
  for(const {a,b,other} of mesh.rimOf(primary)){
    const span=a.p.distanceTo(b.p);
    length+=span;
    if(other&&lost.has(other)){free+=span;continue;}
    if(other)seamed+=span;
    const bonded=span*(other ? .32 : 1);
    support+=bonded;
    stock+=bonded*(a.depth+b.depth)*.5;
  }
  const rimMM=support?stock/support:profile.mean;
  const open=length?free/length:0,scored=length?seamed/length:0,tip=profile.scar?.weight??0;
  const section=.48*profile.depth+.22*profile.mean+.30*rimMM;
  // A through-cut or an existing tip takes less work to reopen. Once
  // most of the edge is free, even a thick sliver can come away intact.
  const relief=clamp(1.35*open+.82*scored+.26*tip,0,1);
  const drive=(force/1.56)**2*(.975+.06*profile.contrast)/
    (Math.max(.1,adhesion)*section**2.65*(1-relief*.34));
  const narrow=primary.area<.009||open>.58;
  const mode=narrow||drive>=.985?'break':drive>=.79?'lift':'score';
  // Fresh fracture consumes a wedge. A long pre-existing boundary takes
  // the same impulse mostly as peel, with little material left to grind.
  const peel=mode==='break'&&(narrow||relief>.54&&open+scored>.16);
  const crush=peel||mode==='score' ? 0 : mode==='lift' ? .14 :
    clamp((.53+.47*smoothstep(drive,.98,1.50))*(1-.83*relief),.08,1);
  return {section,rimMM,open,scored,tip,drive,relief,mode,peel,crush};
}

// A second hit on a firmly seated score can raise its lip while the back
// is still attached. Once raised, the same edge is available for peeling.
export function holdsAtRoot(patch,hit,force,contact){
  if(!firmTap(hit,force)||!patch?.bond||!patch.rise||patch.braced||patch.partial)return false;
  const bond=patch.bond;
  if(bond.mode!=='score')return false;
  const arm=patch.joint.pivot.distanceTo(contact.p)/Math.max(.03,patch.joint.pivot.distanceTo(patch.p));
  return bond.drive*(.84+.33*clamp(arm,0,1.6))+.28*bond.relief<.68;
}
