import {MathUtils} from 'three/webgpu';
import {mulberry32} from '../../../shared/random.js';
import {scores,arrival,routeTears} from './veins.js';
import {filmMesh,rimTolerance} from './cut.js';
import {nearest,nucleate} from './paths.js';
import {prepareShell} from './peel.js';
import {skirt} from './skirt.js';
import {liftValue,openingTime} from './lift.js';
import {nextPlate,betweenScores} from './response.js';
import {nearbyScore,divide,pinned} from './weakness.js';
import {firmTap,holdsAtRoot} from './bond.js';

const {clamp}=MathUtils;
const opening=load=>clamp((load-1.01)/1.04,0,1);

// On a gentle peel, let the unbroken ligament carry the adjacent wing.
// Merge only actual edge neighbours, retaining their matching inner skin.
function peelSheet(cells,edges){
  if(cells.length<2)return cells.map(c=>[c]);
  const main=cells[0],adjacent=new Set();
  for(const {id,other} of edges.values()){
    if(id===main.id)adjacent.add(other);
    if(other===main.id)adjacent.add(id);
  }
  const side=cells.find(c=>adjacent.has(c.id));
  if(!side)return cells.map(c=>[c]);
  return [[main,side],...cells.filter(c=>c!==main&&c!==side).map(c=>[c])];
}
export function coatingHistory(inner,outer,seed=26){
  const mesh=filmMesh(inner,outer),lost=new Set(),residues=new Set(),patches=[];
  const original=mesh.area(mesh.cells[0].tris);
  const foot=skirt(outer);
  let count=0,removed=0,latest,finish,prepared,work;
  function prepare(budget=Infinity){
    if(!latest||finish||prepared)return finish??prepared;
    work??=prepareShell(latest,lost);
    const until=performance.now()+budget;
    do{
      const r=work.next();
      if(r.done){work=null;prepared=r.value;return prepared;}
    }while(performance.now()<until);
  }
  function advance(hit,force,adhesion=1){
    if(hit.strip||finish){
      finish??=prepare();prepared=null;
      return finish.pull(hit,force);
    }
    work=prepared=null;
    const previous=new Set(lost),states=[];
    const ring=hit.foot?foot.strike(hit,force/adhesion,seed+count):null;
    if(ring)force=0;
    let source,contact,closest=Infinity;
    // The UI has already rejected exposed skin outside the rim tolerance.
    const picked=mesh.cells[hit.lip]?.patch;
    // The pointer ray already hit the exact original triangle. Unless
    // an old chip overlaps this contact, that triangle is still bonded.
    let nearSeam=false;
    if(!ring)for(let j=1;j<mesh.cells.length;j++){
      const c=mesh.cells[j];
      if(picked&&picked!==c.patch)continue;
      const a=mesh.nodes.get(c.tris[0]).p;
      if(!c.reach)c.reach=Math.sqrt(c.tris.reduce((s,id)=>Math.max(s,a.distanceToSquared(mesh.nodes.get(id).p)),0))+.04;
      if(!picked&&a.distanceToSquared(hit.p)>c.reach**2)continue;
      if(lost.has(c.id)){nearSeam=true;continue;}
      const q=nearest(mesh,c,hit.p);
      if(q.d<closest){source=c;contact=q;closest=q.d;}
    }
    if(ring){
      source=mesh.cells[0];contact={p:hit.p};
    }else if(!picked){
      const a=mesh.cells[0];
      if(hit.skinMM&&!nearSeam&&closest>.033){
        source=a;contact={p:hit.p,n:hit.n,depth:hit.skinMM,d:0,toward:hit.shear};
      }else{
        const q=nearest(mesh,a,hit.p);
        if(q.d<=closest){source=a;contact=q;}
      }
    }
    if(!source)return;
    // A pointer may be just inside a hole. Resolve it to the nearby rim
    // only, never to a surviving face elsewhere on the fruit.
    if(hit.skinMM&&!picked&&contact.d>rimTolerance)return;
    // A second tap through a pinhole in the crushed lip belongs to its
    // surviving shoulder, even when the opposite edge is slightly closer.
    const direct=source.patch??patches.findLast(p=>p.p.distanceTo(hit.p)<.074&&
      p.members.some(c=>!lost.has(c.id)));
    const seated=holdsAtRoot(direct,hit,force,contact);
    const oldCount=mesh.cells.length;
    count++;
    let formed,span,recut;
    if(!direct&&!ring){
      span=betweenScores(mesh,patches,lost,contact,hit,force);
      const scar=nearbyScore(latest,contact,hit);
      // A remote tap on the opposite cheek shouldn't change this site's grain.
      const materialSeed=seed+(hit.press?1:count)*1009;
      for(let turn=0;turn<3&&!formed;turn++)
        formed=nucleate(mesh,contact,hit,force,materialSeed+turn*143,span,scar,lost,adhesion);
      // Failed cuts must not add an empty hit, impulse or slow-motion cue.
      if(!formed&&hit.press){count--;return;}
      if(formed){formed.at=hit.at;patches.push(formed);}
    }else if(!seated&&direct?.profile&&direct.rise&&!direct.partial&&!hit.fromTurn&&!ring&&
      force>1.3&&!lost.has(direct.primary.id)){
      // A second pressure point is known only now. Cut the actual held
      // sheet there, retaining its pivot, lift history and inner skin.
      const arm=contact.p.distanceTo(direct.p);
      if(arm>.088||hit.flick>.34){
        recut=divide(mesh,direct,contact.p,force*.62,true);
        if(recut){
          recut.patch=direct;
          direct.members.push(recut);direct.lip.push(recut);direct.wings.add(recut);
          direct.split=true;
        }
      }
    }
    const edges=mesh.borders(),linked=new Map(),bridges=new Map();
    const shoulders=new Map();
    // An exposed edge carries no load. Record which *different old
    // holes* flank this patch and their combined free perimeter.
    function expose(patch,other,length){
      if(!patch||!other||other===patch)return;
      const side=shoulders.get(patch)??{holes:new Set(),perimeter:0};
      side.holes.add(other);side.perimeter+=length;
      shoulders.set(patch,side);
    }
    for(const e of edges.values()){
      if(e.other===undefined)continue;
      const a=mesh.cells[e.id].patch,b=mesh.cells[e.other].patch;
      if(a&&b&&a!==b){
        if(previous.has(e.id)!==previous.has(e.other)){
          const length=mesh.nodes.get(e.a).p.distanceTo(mesh.nodes.get(e.b).p);
          if(previous.has(e.id))expose(b,a,length);
          else expose(a,b,length);
        }
        if(a===formed||a===direct)linked.set(b,true);
        if(b===formed||b===direct)linked.set(a,true);
        if(previous.has(e.id)||previous.has(e.other))continue;
        if(a!==direct&&a!==formed&&b!==direct&&b!==formed)continue;
        const len=mesh.nodes.get(e.a).p.distanceTo(mesh.nodes.get(e.b).p);
        for(const p of [a,b])bridges.set(p,(bridges.get(p)??0)+len);
      }
    }
    // Check both shared edges AFTER clipping. A gap or a corner contact
    // cannot transmit the tear. The strip is a single cell of actual film.
    const connected=!!(formed&&span&&bridges.get(span.a)>.034&&bridges.get(span.b)>.034);
    if(span&&formed){
      formed.connected=connected;
      if(connected)formed.mode='break';
    }
    const brace=seated||direct?.press&&direct.rise&&!ring&&!hit.fromTurn&&force<1.24&&
      !direct.braced&&direct.p.distanceTo(contact.p)>.093&&
      direct.joint.pivot.clone().sub(contact.p).dot(direct.v)<
        .42*direct.joint.pivot.clone().sub(direct.p).dot(direct.v);
    const follow=ring||brace||connected&&force<1.31?null:
      nextPlate(patches,formed??direct,hit,force,bridges,lost);
    const released=new Set(),held=new Set();
    let leverage=0,peeled=0,joined=0,neck=0,partial=false,section;
    function activate(members,data){
      if(!members.length)return;
      const state={...data,id:members[0].id,members:members.map(c=>c.id),area:0};
      for(const c of members){
        state.area+=c.area;states[c.id]=state;
        if(!data.attached){lost.add(c.id);removed+=c.area;}
      }
      (data.attached?held:released).add(state);
    }
    for(const patch of patches){
      const {members,chips,depth,strength,joint}=patch;
      patch.age=patch===formed?0:hit.at!=null&&patch.at!=null?Math.max(0,hit.at-patch.at):1;
      const active=members.filter(c=>!lost.has(c.id));
      const grit=chips.filter(c=>!lost.has(c.id));
      if(!active.length&&!grit.length)continue;
      const d=Math.min(patch.p.distanceTo(contact.p),joint.pivot.distanceTo(contact.p));
      const local=!ring&&(patch===formed||patch===direct);
      const link=clamp((bridges.get(patch)??0)/.18,0,1);
      const coupling=ring||hit.fromTurn?0:local?1:d>.73?0:Math.min(.96,Math.exp(-d*3.15)+(linked.has(patch)?.27:0)+link*.23);
      patch.old=patch.load;
      const toughness=clamp(Math.sqrt(depth)*strength,.85,1.32);
      const strike=.748*force**2.19+Math.max(0,force-1.26)*1.86;
      const raised=opening(patch.old);
      // Project along the sheet: its thickness above the pin is not a
      // moment arm for pressure normal to the sugar.
      const lever=patch===picked&&raised>0?
        clamp(joint.pivot.clone().sub(contact.p).dot(patch.v)*Math.sin(joint.angle)/.055,0,1):0;
      leverage=Math.max(leverage,lever);
      // Pressure at the hinge is much less effective than on a lifted lip.
      // Repeated shallow taps advance a score, then start to shed grit.
      const fatigue=local&&patch===direct&&force<.85?
        Math.min(.23,patch.old*.46)*(patch===picked?lever:1):0;
      const flank=shoulders.get(patch);
      const weakened=local&&force<1.37&&flank?.holes.size>=2?
        clamp(flank.perimeter/(.2+Math.sqrt(patch.primary.area)),0,1):0;
      neck=Math.max(neck,weakened);
      const peel=lever*raised*(.79+.52*force);
      if(patch.press){
        if(patch===formed){
          // A firm tap can leave only a hairline. Keep this face on its
          // actual pivot, so the next hit starts from the visible angle.
          if(patch.mode==='break')patch.load=3;
          else{
            const scoring=patch.mode==='score';
            const rise=patch.bond
              ? (scoring ? .052 : .27+.34*(patch.bond.drive-.72))
              : clamp(((scoring ? .16 : .35)+.04*force+.08*weakened)/(toughness*adhesion),.12,.57);
            patch.load=1.01+1.04*rise;
          }
        }else if(patch===direct&&brace){
          // Pressure near the attached edge only advances the existing
          // score once. A subsequent press can finish this plate.
          patch.braced=true;
          patch.load=Math.min(1.87,patch.old+(seated?.34:.27));
        }else if(!ring&&(patch===direct||patch===follow))patch.load=3;
      }else if(hit.fromTurn){
        if(patch===picked)patch.load=Math.max(2.9,patch.load);
      }else patch.load+=((strike+fatigue)*coupling*(1+.24*Math.min(1,patch.old))+peel)
        *(1+.85*weakened)/(toughness*adhesion);
      const {load,old}=patch;
      // A retained neighbour only starts to lift once the tear reaches
      // their shared edge. Thicker backs take longer to let go.
      const nextDelay=patch===follow&&firmTap(hit,force)?
        clamp(.063+.038*depth-.052*link,.058,.146):connected?.072:.024;
      const begin=.004+(local?0:patch===follow?nextDelay+d*.063:d*.061);
      patch.begin=begin;
      // The stress front leads the opening. On a second touch the crack
      // is already there, so the surviving lip can respond immediately.
      const fresh=patch.press&&patch===formed;
      const dwell=fresh?clamp(.038*Math.sqrt(depth)-.008*(hit.flick??0),.030,.048):0;
      // Release times are measured from first damage, not from when
      // the renderer happened to finish building the new meshes.
      const rng=mulberry32(patch.seed+47*count);
      const scatter={origin:patch.p,axis:patch.u,peel:!!patch.rise,following:patch===follow,
        split:patch.split,connected:patch.connected};
      const dust=mulberry32(patch.seed+47*count+781);
      for(const c of grit){
        if(patch.press){
          const kind=c.fine||c.area<.00033?'dust':c.area<.0012?'grit':'flake';
          if(kind==='dust')residues.add(c.id);
          // The crushed edge fails first. Larger flakes have more of
          // their perimeter still attached, and leave in a second wave.
          const offset=dwell+.001+.009*dust()+Math.sqrt(c.area)*.34+
            (kind==='flake'?.009:kind==='grit'?.002:0);
          activate([c],{...scatter,start:begin+offset,kind,crumb:true,granule:true});
          continue;
        }
        const rank=chips.indexOf(c);
        const first=c.spallKey!==undefined;
        const powder=first&&c.spallKey!==c.id;
        const threshold=first?.43+.052*(powder?dust()*2:rank):1.04+.19*rank/chips.length;
        if(load<threshold)continue;
        const kind=powder?'dust':first?'grit':'flake';
        if(first||c.id%4===1&&c.area<.0017)residues.add(c.id);
        const offset=powder?.001+.017*dust():first?.001+.008*rng():.008+.013*rng()+.22*Math.sqrt(c.area);
        activate([c],{...scatter,start:begin+offset,crumb:true,kind});
      }
      // A quick second touch may arrive before the first rise is over.
      // Start at the pose actually reached in simulation time.
      const from=patch.rise&&hit.at!=null?liftValue(patch.rise,hit.at):raised;
      const to=opening(load);
      if(!active.length||to<=0)continue;
      const lift={joint,from,to,meridian:patch.meridian,
        liftAt:begin+(fresh?dwell+(patch.meridian?.019:.005):.009)};
      if(load<2.04){
        if(patch.press&&(patch===formed||patch===direct&&brace)){
          lift.recoil=to*(.39+.12*force);
          patch.rise={...lift,liftAt:(hit.at??0)+lift.liftAt};
        }else if(patch.rise&&hit.at!=null){
          // A second finger touching elsewhere must not restart the spring.
          Object.assign(lift,patch.rise,{liftAt:patch.rise.liftAt-hit.at});
        }
        activate(active,{...lift,attached:true,start:lift.liftAt,
          notch:patch.mode==='lift'?patch.p:undefined});
      }else{
        const {profile}=patch;
        // A through-line need not lift the whole surface. Only free
        // the broken end if a thicker flank can still pin the rest.
        const tear=patch===direct?recut:fresh&&patch.split?[...patch.wings][0]:null;
        if(tear)section=pinned(mesh,patch,tear,!!recut);
        const catchEnd=tear&&section.hold;
        if(catchEnd){
          partial=patch.partial=true;
          patch.split=false;
          patch.load=1.26;
          const pin={...lift,to:Math.max(from,opening(patch.load)),recoil:.12};
          patch.rise={...pin,liftAt:(hit.at??0)+pin.liftAt};
          activate([patch.primary],{...pin,attached:true,start:pin.liftAt});
        }
        const bonded=active.filter(c=>!patch.lip.includes(c)&&(!catchEnd||c!==patch.primary));
        const carry=(lever>.32||link>.15||weakened>.22)&&force<1.37;
        const retained=!carry&&(load<2.3||force<1.36&&load<2.83)&&bonded.length>1&&patch.support!==patch.primary&&
          bonded.includes(patch.support)?patch.support:null;
        if(retained)activate([retained],{...lift,attached:true,start:lift.liftAt});
        // Release from the same pose the viewer last saw on the fruit.
        const open=lift.liftAt+openingTime;
        for(const c of active)if(patch.lip.includes(c)){
          const kind=catchEnd&&c===tear?'plate':patch.wings?.has(c)?'wing':'rim';
          const delay=!fresh?0:kind==='wing'?(patch.split?.004:.011):.001+.009*rng();
          const start=fresh?open+delay+.007*rng():begin+.065+.023*rng();
          activate([c],{...scatter,...lift,kind,start});
        }
        const breaking=bonded.filter(c=>c!==retained).sort((a,b)=>b.area-a.area);
        const sheets=carry?peelSheet(breaking,edges):breaking.map(c=>[c]);
        if(patch.rise||lever>.32)peeled++;
        if(patch===follow)joined++;
        if(link>.15&&sheets.length<breaking.length)joined++;
        for(const [j,sheet] of sheets.entries()){
          const delay=patch.split?.026+.009*clamp(profile?.mean??1,.7,1.6):patch.meridian?.012:.024;
          const start=fresh?open+delay+.009*rng():begin+(j===0?.086+.013*rng():.075+.017*rng());
          activate(sheet,{...scatter,...lift,kind:j===0?'plate':'wing',start});
        }
      }
    }
    // Keep one trailing fragment close to the fruit. Pick a real cut,
    // preferably the least exposed edge, without spawning any debris.
    if(hit.press&&released.size>1){
      let sheltered,low=Infinity;
      for(const s of released){
        if(s.kind!=='rim'&&s.kind!=='flake'&&s.kind!=='grit')continue;
        const cell=mesh.cells[s.id],ids=new Set(cell.tris);
        let facing=0;
        for(const id of ids)facing+=mesh.nodes.get(id).p.dot(hit.shear);
        const score=facing/ids.size-hit.p.dot(hit.shear)+(s.kind==='rim'?0:.23);
        if(score<low){sheltered=s;low=score;}
      }
      if(sheltered)sheltered.drop=true;
    }
    const seams=[];
    // A new hit replaces the coating mesh while older plates may still
    // be closed. Carry those short-lived cuts to their own release tick.
    const since=hit.at-latest?.hit.at;
    if(since>=0&&since<.4)for(const s of latest.seams){
      if(s.departing&&s.end>since)seams.push({...s,
        swing:s.swing&&{...s.swing,liftAt:s.swing.liftAt-since},
        begin:s.begin-since,until:s.until-since,end:s.end-since});
    }
    for(const edge of edges.values()){
      const {id,other,a,b}=edge;
      if(other===undefined||previous.has(id)||previous.has(other))continue;
      const left=mesh.cells[id],right=mesh.cells[other];
      const patch=connected&&(left.patch===formed||right.patch===formed)?formed:left.patch||right.patch;
      if(!patch)continue;
      const same=left.patch===right.patch,crumb=patch.chips.includes(left)||patch.chips.includes(right);
      const p=mesh.nodes.get(a),q=mesh.nodes.get(b);
      const s=patch.field(p),r=patch.field(q);
      const main=!same&&Math.abs(s.front+r.front)<Math.abs(s.back+r.back);
      // The main edge also goes through the crushed patch. Only its
      // internal joins are powdered. Keep the through-line continuous.
      const type=patch.press&&main?'main':crumb?'crush':same?'branch':main?'main':'support';
      // Front advances away from contact. Hairline tips are shorter and
      // thinner than the load-bearing crack. Opposite lip stays bonded.
      const distance=(q.p.distanceTo(patch.p)+p.p.distanceTo(patch.p))*.5;
      const offset=main?.015:crumb?0:same?.16:.82;
      const onset=offset+(main?Math.abs(s.t)*.55:distance*1.51);
      const amount=load=>clamp((load-onset)*2.9,0,1);
      const stress=amount(patch.load);
      if(!stress)continue;
      const departing=patch.partial&&same&&states[id]?.attached&&!states[other]?.attached;
      const state=departing||connected&&right.patch===formed?states[other]:states[id]||states[other];
      // Keep the glint on the anchored side while the lip is open.
      // Internal cuts on the tiny notch stay closed until it tears.
      if(patch.press&&same&&!crumb&&state?.attached)continue;
      const end=patch.press&&crumb?Math.min(states[id]?.start??8,states[other]?.start??8)+.01:
        patch.press&&state?.attached?8:state?(state.attached?(state.from>0?0:state.start+.035):state.start):8;
      if(!end)continue;
      const taper=main?clamp(1-Math.abs(s.t)**2,.06,1):same?clamp(1.11-distance*2,.17,.88):.26;
      if(patch.press){
        // The split moves with the arch until the first side breaks away.
        // At that point the two real cut faces take over the reflection.
        const swing=same&&!crumb&&state?.joint?state:undefined;
        const detach=i=>states[i]?.attached?Infinity:states[i]?.start??Infinity;
        const fade=swing?Math.min(end,detach(id),detach(other)):end;
        const newCut=recut&&(left===recut||right===recut);
        const age=!newCut&&amount(patch.old)>0?patch.age:0;
        // The new tear propagates from the current touch. The existing
        // portions of the score preserve their original age.
        const time=v=>newCut?.004+.096*v.p.distanceTo(contact.p)*clamp(v.depth,.73,1.33):
          arrival(patch,v,type)-age;
        seams.push({a,b,patch,type,swing,stress:stress*taper,departing:!!state&&!state.attached,
          begin:time(p),until:time(q),end:fade});
      }else seams.push({a,b,patch,type,stress:stress*taper,was:amount(patch.old),
        begin:patch.begin+distance*.078+(same?.008:0),end});
    }
    routeTears(mesh,seams,formed);
    scores(mesh,patches,edges,formed,seams);
    const skirtState=foot.snapshot(),rim=ring?.plates??[];
    if(ring)seams.push(...ring.seams);
    const local=formed??direct;
    const stats={seams:seams.length,raised:held.size,raisedRegions:[...held].reduce((n,g)=>n+g.members.length,0),
      backMM:section?.back,endMM:section?.end,depthMM:local?.depth,nearMM:local?.profile?.mean,contrast:local?.profile?.contrast,
      scorePull:local?.profile?.scar?.weight??0,edgePull:local?.profile?.edgeWeight??0,partial,recut:!!recut,
      response:brace?'score':formed?.mode??(direct?.press?'peel':undefined),scored:formed?.mode==='score'||!!brace,
      connected,braced:!!brace,split:!!formed?.split||!!recut&&!partial,meridian:(formed??direct)?.meridian??0,
      branches:formed?.runs?.filter(run=>run.length).length??0,
      arrested:formed?.runs?.filter(run=>run.at(-1)?.stopped).length??0,
      paths:patches.length,newRegions:mesh.cells.length-oldCount,connections:linked.size,
      cells:lost.size-previous.size,plates:released.size,residue:residues.size,
      leverage,peeled,joined,neck,bridges:bridges.size,
      burst:Object.fromEntries(['dust','grit','flake','rim','wing','plate'].map(k=>[k,[...released].filter(s=>s.kind===k).length])),
      freeArea:removed,main:seams.filter(s=>s.type==='main').length};
    if(local?.bond)stats.bond=local.bond;
    stats.foot=!!ring;stats.footColumns=skirtState?.columns??0;
    stats.plates+=rim.length;
    return latest={...mesh,edges,hit,states,lost:previous,seams,residues,stats,skirtState,rim};
  }
  return {advance,lost,prepare,get finish(){return finish;},get remaining(){return Math.max(0,original-removed)*(finish?.fraction??1);},
    reset(){work=prepared=finish=latest=null;count=removed=patches.length=0;lost.clear();residues.clear();mesh.reset();foot.reset();}};
}
