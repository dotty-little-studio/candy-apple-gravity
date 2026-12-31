import {handTime} from './tempo.js';

// All cue times are relative to the strike, in seconds of playback.
// Use C's continuous ramps, never scale a launch or gravity.
export function cuePoints({response,plate,first}){
  // Release the first ramp early. The score runs before the chip falls.
  const trace=.057;
  if(response==='score'||first==null)return [0,trace];
  if(plate==null){
    const start=Math.max(0,first-.039);
    return [start,start+.223];
  }
  if(response==='break'){
    // After the dip the simulation trails playback by ~105 ms. Brake
    // as the rim tears to catch the very first turn of the main plate.
    const start=plate+.077;
    return [0,trace,start,start+.44];
  }
  // A raised plate is already scored. Follow that plate directly.
  const start=Math.max(0,plate-.014);
  return [start,start+.39];
}

export function impactTime(){
  const time=handTime();
  let automatic=false,marks=[],elapsed=0,index=0;
  return {
    start(pressed=false){
      automatic=false;
      time.start(pressed);
    },
    impact(lead=0,cue={}){
      time.start();
      automatic=true;
      elapsed=-lead;index=0;
      marks=cuePoints(cue);
    },
    hold(){
      // A live press takes over at the current speed, even mid-ramp.
      automatic=false;
      time.hold();
    },
    release(){if(!automatic)time.release();},
    advance(dt){
      if(!automatic)return time.advance(dt);
      // Split even a long frame exactly where the gesture changes.
      let out=0;
      while(index<marks.length&&elapsed+dt>=marks[index]){
        const n=marks[index]-elapsed;
        out+=time.advance(n);dt-=n;elapsed=marks[index];
        if(index%2===0)time.hold();else time.release();
        index++;
      }
      elapsed+=dt;
      out+=time.advance(dt);
      if(index===marks.length&&time.rate>=1)automatic=false;
      return out;
    },
    get automatic(){return automatic;},
    get held(){return !automatic&&time.held;},
    get rate(){return time.rate;}
  };
}
