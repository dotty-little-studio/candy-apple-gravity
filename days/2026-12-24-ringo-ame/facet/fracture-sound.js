// Artistic voicing from the actual contact, with no changes to the solver.
// Height is in fruit coordinates. Left/right and depth follow the listener.
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function coatingTone(local,ear,screenPan,depth,foot=false){
  const pool=foot||local.y<-.76;
  const height=clamp(local.y,-1,1);
  const thickness=clamp((depth-1.04)/.42,-.8,1);
  const shade=clamp(1-ear.z,0,1.7);
  const weight=clamp(.58*thickness-.39*height+(pool ? .58 : 0),-.85,1);
  return {
    zone:pool?'foot':height>.52?'shoulder':'side',
    // The normal room pan can be very narrow when the camera pulls out.
    // Preserve it, with some stereo width across the coating itself.
    pan:clamp(screenPan+.40*ear.x,-.85,.85),
    pitch:1-.135*weight-.026*shade,
    cutoff:clamp(13500-5450*weight-3350*shade,4100,18300),
    presence:1-.11*shade,
  };
}

// Prefer a single tick on an intact score, a short split on a lifted edge,
// and a longer rip on a fresh break. Different textures share the same tick.
export function fractureType(damage){
  if(damage.scored)return 'score';
  if(damage.recut||damage.peeled||damage.scorePull>.2||damage.response==='peel')return 'edge';
  return 'break';
}

// Use adjacent takes to keep repeated strokes on one patch from sounding
// identical. Selection is repeatable; there is no free-running noise source.
export function selectAttack(e,recent=''){
  const v=e.variant??0;
  let order;
  if(e.kind==='crack'){
    if(e.fracture==='score')order=e.zone==='foot'?'BAC':'ABC';
    else if(e.fracture==='edge')order='BCA';
    else if(e.zone==='foot'||e.depth>1.34)order='CBA';
    else order=e.zone==='shoulder'?'BCA':'CAB';
  }else{
    order=e.mm>18||e.zone==='foot'?'ACB':e.mm<10?'BCA':'CAB';
  }
  const first=e.fracture==='score'||e.zone==='foot'||e.zone==='shoulder'||v<6?0:1;
  const pick=recent[0]===order[first]?order[v===2||v===7?2:1-first]:order[first];
  // Prevent an audible ABAB loop without forcing a fixed three-take cycle.
  if(recent.length===3&&recent[0]===recent[2]&&pick===recent[1])
    return [...order].find(t=>t!==recent[0]&&t!==pick);
  return pick;
}
