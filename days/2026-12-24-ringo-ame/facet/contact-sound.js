// A close listening position for the gallery, in fruit radii. Orthographic
// zoom changes the crop, not the 18-unit camera offset. Measure from the
// focus plane instead, so a dolly with the fruit never mutes the whole room.
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
export function contactTone(x,y,z,screenX,cover,primary=false){
  const range=Math.hypot(x,y,Math.max(1.9,5.5-z));
  const far=clamp((range-4.3)/5.6,0,1);
  const edge=clamp(Math.abs(screenX)-.84,0,1);
  // Near chips retain the bright click. A sound behind the apple loses
  // its upper edge before it disappears. Keep the two heavy impacts legible.
  const body=primary?.42:1;
  const presence=clamp(1.04+(5.5-range)*.112,.29,1.22)*(1-.32*cover)*(1-.33*edge);
  return {
    pan:clamp(.68*screenX+.29*x/Math.max(1.9,5.5-z),-.82,.82),
    presence:1+(presence-1)*body,
    cutoff:Math.round(17800*(1-body*(.57*far+.13*edge))*(1-.55*cover*body)),
    range,cover
  };
}
