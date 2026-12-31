// Distances are model estimates (38 mm per unit), not measured sugar depths.
// Each run follows the apple meridian: azimuth, high/low end, width,
// sideways drift, added ridge depth and terminal bead depth in mm.
const runs=[
  [.94,.69,-.48,.071,.095,.35,.46],
  [1.17,.48,-.21,.044,-.024,.14,.17],
  [1.89,.81,.15,.092,-.13,.26,.31],
  [2.38,.31,-.62,.064,.18,.42,.55],
  [2.49,.08,-.41,.042,.10,.12,.17],
  [2.72,.67,.19,.068,-.08,.21,.22],
  [2.98,.77,-.56,.124,.036,.38,.51],
  [-2.36,.68,-.34,.088,-.12,.32,.42],
  [-1.84,.05,-.61,.051,.064,.27,.34],
  [-1.20,.80,.31,.061,-.12,.21,.16],
  [-.52,.54,-.59,.10,.14,.36,.47],
  [.19,.68,-.31,.055,-.095,.25,.28],
  [.35,.28,-.52,.073,-.13,.19,.25]
];
const bell=x=>Math.exp(-x*x);
function ramp(t){
  t=Math.max(0,Math.min(t,1));
  return t*t*(3-2*t);
}

export function coatDepth(x,y,z,angle,mm){
  const r=Math.hypot(x,z);
  // A slow drainage gradient and broad areas of different film depth.
  const coverage=.94-.16*y+.10*Math.sin(3.3*x+2.2*z-1.8*y)
    +.061*Math.cos(5*z+2*y)*Math.sin(4*x-y)
    +.042*Math.cos(7*x-4*z+1.6*y);
  const side=ramp((r-.23)/.48);
  let runoff=0;
  if(side>0){
    for(const [a,top,end,w,drift,ridge,bead] of runs){
      if(y>top||y<end-.31)continue;
      const u=(top-y)/(top-end);
      const center=a+drift*u+.018*Math.sin(5*y+a*6);
      // Signed arc length must agree at the duplicated +pi/-pi seam.
      const d=Math.atan2(Math.sin(angle-center),Math.cos(angle-center))*r;
      if(Math.abs(d)>4*w)continue;
      const flow=ramp(u*3.8)*ramp((1.06-u)*6);
      const trail=bell(d/w)-.18*bell((d-w*1.6)/w);
      runoff+=ridge*trail*flow+bead*bell(d/(w*1.32))*bell((y-end)/.09);
    }
  }
  // A shallow curved edge where a second sheet of syrup stopped.
  // Its height is small, but the change in slope splits the window reflection.
  const path=1.58+.24*y+.075*Math.sin(4*y+.6);
  const edge=Math.atan2(Math.sin(angle-path),Math.cos(angle-path))*r;
  const wrinkle=.29*bell(edge/.044)*ramp((.71-y)/.45)*ramp((y+.72)/.24);
  const patch=.18*bell((y-.43+.09*Math.sin(4*x+z))/.046)*bell((x+.75)/.24)
    *ramp((z+.05)/.42);
  const foot=ramp((.04-y)/.78);
  const shoulder=.14*bell((y-.74)/.125)*side;
  const collar=.36*bell((r-.15)/.105)*ramp((y-.4)/.18);
  const irregular=side*(runoff+wrinkle+patch)+shoulder+collar+.21*foot*foot;
  return (coverage*mm+irregular*Math.sqrt(mm/2.15))/38;
}
