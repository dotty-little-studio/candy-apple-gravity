// Chrome can deliver a full pointer sequence but no click after a fling
// or for a second finger. Never transfer capture from the canvas finger.
export function bindField(button,activate){
  const touches=new Map();
  const forget=e=>touches.delete(e.pointerId);
  let completed;
  button.addEventListener('pointerdown',e=>{
    if(e.pointerType!=='touch'||e.button!==0)return;
    touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
    button.setPointerCapture(e.pointerId);
  });
  function track(e){
    const p=touches.get(e.pointerId);
    if(p&&Math.hypot(p.x-e.clientX,p.y-e.clientY)>14)p.moved=true;
    return p;
  }
  button.addEventListener('pointermove',track);
  button.addEventListener('pointercancel',forget);
  button.addEventListener('lostpointercapture',forget);
  button.addEventListener('pointerup',e=>{
    const p=track(e);
    if(!p)return;
    forget(e);
    completed={id:e.pointerId,at:e.timeStamp};
    if(!p.moved&&button.contains(document.elementFromPoint(e.clientX,e.clientY)))activate();
  });
  button.onclick=e=>{
    // Ignore only the compatibility click of a handled touch. A click
    // may also reach a control revealed after the initial pointerdown.
    if(e.detail&&completed&&e.timeStamp-completed.at<650){
      if(e.pointerType==='touch'&&e.pointerId===completed.id)return;
      if(!e.pointerType&&e.sourceCapabilities?.firesTouchEvents)return;
    }
    activate();
  };
}
