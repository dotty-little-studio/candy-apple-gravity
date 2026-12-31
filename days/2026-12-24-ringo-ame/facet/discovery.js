// One invitation at a time. Hysteresis keeps the caption still while a
// loosely bound plate crosses the plane. Nothing advances the simulation.
const compass=['右','右下','下','左下','左','左上','上','右上'];
export function discovery(){
  let gathered=false,arc=false,handled=false,lastHits=0,hitAt=0,enough=false;
  let seeking=false,askedForFloor=false,landed=false;
  let peeled=false,firstArc=false,visitedOrbit=false;
  // Remember the gestures actually performed on this apple. A second
  // tap can land in an opening, or several cracks can still be attached.
  function next(s,tour){
    const g=s.gesture;
    if(s.phase==='idle'||s.hits<lastHits){
      handled=landed=seeking=askedForFloor=peeled=firstArc=visitedOrbit=false;
      enough=gathered=arc=false;
    }
    if(s.orbiting&&s.hits)visitedOrbit=true;
    if(s.gravity===1&&s.finished&&askedForFloor)landed=true;
    if(s.gravity===0&&s.nearby>=4)askedForFloor=landed=false;
    if(!s.finished||s.gravity!==0||s.nearby>=9)seeking=false;
    else if(s.nearby<4)seeking=true;
    const way=seeking&&!s.loose&&compass[s.direction];
    if(s.hits!==lastHits)hitAt=s.clock;
    lastHits=s.hits;
    if(!s.orbiting||s.nearby<4)gathered=arc=enough=false;
    // Do not ask for a circle when the only visible flecks are dust.
    // A partly gathered ring can pass behind the fruit without losing the cue.
    if(s.orbiting&&s.nearby>=9&&(s.finished||s.room!==false))enough=true;
    if(s.room===false&&!arc&&!s.finished)enough=false;
    if(g?.carry||g?.turn)handled=true;
    if(g?.pulling)peeled=true;
    if(g?.arc?.claimed)arc=firstArc=true;
    if(s.orbiting&&s.band>.61)gathered=true;
    if(s.band<.34)gathered=false;
    if(tour.scene)return ['','触れると、ここから遊べます'];
    if(s.prying||g?.wood)return ['',document.getElementById('hint').textContent];
    if(g?.carry&&way)return ['tow','そのまま、'+way+'へ'];
    if(g?.carry&&s.finished&&s.gravity===0&&s.nearby>=9)return ['stick','破片のそばで、そっと離す'];
    if(g?.carry)return ['stick',s.gravity===0?'そっと離すと、リンゴが漂います':'串を動かして、リンゴを傾ける'];
    // The movie clock also parks itself after the last table impact.
    // Only a deliberate pause should displace the visitor's next gesture.
    if(s.paused&&!s.atEnd)return ['','一時停止中'];
    if(g?.arc?.claimed)return ['arc',gathered?'指を離して、輪を眺める':'そのまま、同じ向きに'];
    if(g?.finger?.stack&&!g.sweeping&&s.gravity===0&&g.moved<=6&&(g.changed||s.clock-g.pickedAt>.2)){
      const {order,count}=s.layers(g.finger);
      if(count>1)return ['layers',order+' / '+count+(g.device==='mouse'?'　ホイールで切り替え':'　もう一本の指で切り替え')];
    }
    if(g?.finger)return ['flick',gathered?'流れと逆に弾くと、帯が揺らぎます':'指を払って、一片を弾く'];
    // The contact hold starts on pointerdown, even for a single-frame tap.
    if(s.slow&&(!g||g.long))return ['','ゆっくり、時が流れます'];
    if(!s.hits)return ['touch',s.orbiting?'赤い飴を割ると、破片が巡ります':'赤い飴に、そっと触れる'];
    const age=s.clock-hitAt;
    // Let the impact speak first. A fresh hairline can occur even after
    // other plates have left; do not point to a vanished chip or a timer.
    if(s.hits===1&&age<.42&&!g&&!s.finished)return ['',''];
    if(!s.pieces||s.scored&&!s.finished&&age<3.8&&!s.orbiting)
      return age<.48?['','']:['touch','ひびの上を、もう一度'];
    if(way)return ['tow','串をつかんで、'+way+'の破片へ'];
    if(seeking&&s.nearby<1){
      if(landed)return ['reset','右上の矢印で、もうひとつ割る'];
      askedForFloor=true;
      return ['earth','「重力」で、破片を卓上に戻す'];
    }
    if(s.orbiting){
      if(!enough&&!gathered&&!arc){
        if(s.finished){
          if(!s.loose&&compass[s.direction])return ['tow','串をつかんで、'+compass[s.direction]+'の破片へ'];
          return ['flick','近くの一片を、指で弾く'];
        }
        if(s.bare&&!s.loose)return ['stick','串を動かして、赤い面を手前へ'];
        return ['peel',s.nearby<1?'赤い飴を割ると、破片が巡ります':'赤い飴を、もう少し剥がす'];
      }
      if(gathered)return ['flick','一片を上下に弾くと、帯がほどけます'];
      return ['arc',arc?'同じ向きに、もうひと回り':firstArc?'もう一度、リンゴのまわりをなぞる':'リンゴの外側に、弧を描く'];
    }
    if(s.gravity===0){
      if(!s.finished&&!handled){
        if(s.hits===1&&!peeled&&age<3.75)return ['peel','割れた縁を、ゆっくりなぞる'];
        if(!s.loose&&s.hits===2&&age<2.05)return ['stick','串をつかんで、そっと動かす'];
      }
      return ['field',s.nearby<1?'「りんご重力」にして、もう一度割る':'「りんご重力」で、破片を巡らせる'];
    }
    // A visitor who chose the table first can discover flight without
    // stripping every last plate. Leave the post-orbit landing alone.
    if(s.finished||!visitedOrbit&&!g&&s.hits>=2&&!s.bare&&age>2.45)
      return ['field','「無重力」で、破片を浮かべる'];
    return s.bare?['stick','串を動かして、赤い面を手前へ']:['peel','飴の縁を、ゆっくりなぞる'];
  }
  return next;
}
