// A short optional performance. Its only outputs are the same touches,
// change of gravity and strokes a visitor can make. It never sets poses.
import {traceArc} from './arc.js';

export function circle(rig,angleOfStroke){
  const c=angleOfStroke==null?.966:Math.cos(angleOfStroke),s=angleOfStroke==null?.259:Math.sin(angleOfStroke);
  const a={cx:0,cy:0,scale:1,inverse:rig.quaternion.clone().invert(),points:[],angle:0,travel:0,sent:0};
  return i=>{
    const angle=3.22+2.95*i/27,x=2.2*Math.cos(angle),y=(angleOfStroke==null?1.72:1.30)*Math.sin(angle);
    return traceArc(a,{clientX:x*c-y*s,clientY:-x*s-y*c},i===27);
  };
}

export function passage({hz,hit,peel,attract,sweep,rig}){
  let scene='',arc,begin=0,cycle=0,i;
  function stop(){scene='';arc=null;}
  return {
    get scene(){return scene;},
    start(){scene='first';cycle=0;hit();},
    stop,
    step(tick,age,hits,left){
      if(!scene)return;
      if(scene==='first'){
        if(age<.63)return;
        attract();scene='peel';
        begin=tick;
        return;
      }
      if(scene==='peel'){
        if(tick-begin<.39*hz||age<.30)return;
        if(hits<10&&left!==0&&peel())return;
        scene='drift';begin=tick;
      }
      if(scene==='drift'&&tick-begin>hz*(cycle?1.04:2.65)){
        // Roll the second and third strokes into the path from the upper
        // left window. The original shallow arc often misses the sun entirely.
        scene='gather';begin=tick;arc=circle(rig,[-.31,-.93,-1.12][cycle]);i=0;
      }
      if(scene==='gather'){
        while(i<=27&&tick-begin>=i*hz/30){
          const piece=arc(i++);
          if(piece)sweep(piece);
        }
        if(i>27){
          begin=tick;
          if(++cycle===3)stop();
          else scene='drift';
        }
      }
    }
  };
}
