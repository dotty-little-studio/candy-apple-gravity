// The release hull deliberately sits underneath the glaze. A fragment
// brushed back by the viewer may now strike the outside instead. Keep
// this second, massless surface exclusive to such fragments in 0 G.
import R from '@dimforge/rapier3d-compat';
import {curvedHulls} from './meridian.js';

const passive=0x0001ffff,finger=0x0002ffff,skin=0x00040002;
const step=4,columns=256/step;
const topology=[];
for(let row=0;row<192/step;row++)for(let col=0;col<columns;col++){
  const a=row*columns+col,b=row*columns+(col+1)%columns;
  if(row>0)topology.push(b,a,b+columns);
  if(row+1<192/step)topology.push(a,a+columns,b+columns);
}
const faces=Uint32Array.from(topology);
function surface(inner,outer,missing){
  const points=new Float32Array((192/step+1)*columns*3);
  const fruit=inner.attributes.position,film=outer.attributes.position;
  let k=0;
  for(let row=0;row<=192;row+=step)for(let col=0;col<256;col+=step){
    const i=257*row+col;
    // The pooled underside already has its own sectional colliders.
    const p=row>=148||missing[i]?fruit:film;
    points[k++]=p.getX(i);points[k++]=p.getY(i);points[k++]=p.getZ(i);
  }
  return new R.TriMesh(points,faces,R.TriMeshFlags.FIX_INTERNAL_EDGES_TWO_SIDED);
}
export function secondarySurface(world,fruit,table,inner,outer,chips,byHandle){
  let shell,seen=0,missing,wood=false;
  function update(){
    if(!outer)return;
    let dirty=!shell;
    missing??=new Uint8Array(257*193);
    // Releases from the same strike are staggered. Only expose the
    // material that actually left. Spalled crumbs keep a sugar backing.
    for(;seen<chips.length;seen++){
      const c=chips[seen];
      if(!c.track.length)break;
      if(c.part.spall)continue;
      for(const patch of c.part.surfaces??[])for(const i of patch){
        if(i>=missing.length)continue;
        if(i%257===256)missing[i-256]=1;
        missing[i]=1;dirty=true;
      }
    }
    if(dirty){
      const shape=surface(inner,outer,missing);
      if(shell)shell.setShape(shape);
      else{
        table.setCollisionGroups(passive);
        for(const c of chips)for(const collider of c.colliders??[])collider.setCollisionGroups(passive);
        const panel=new R.ColliderDesc(shape).setMass(0).setCollisionGroups(skin)
          .setRestitution(.36).setFriction(.42);
        shell=world.createCollider(panel,fruit);
      }
    }
  }
  function prepare(c){
    if(c.handSurface)return;
    update();
    // An ordinary plate can be a single convex approximation on departure.
    // Subdivide its bowl now so another edge can actually pass underneath.
    const {part,collider,body}=c;
    if(c.colliders.length===1&&!part.strip&&part.kind==='plate'&&part.radius>.17){
      const tiles=curvedHulls(part,c.center).map(p=>R.ColliderDesc.convexHull(p)).filter(Boolean);
      if(tiles.length>1){
        collider.setShape(tiles.shift().shape);
        for(const tile of tiles){
          const piece=world.createCollider(tile.setMass(0).setFriction(.55).setRestitution(.39)
            .setActiveEvents(R.ActiveEvents.COLLISION_EVENTS|R.ActiveEvents.CONTACT_FORCE_EVENTS)
            .setContactForceEventThreshold(0),body);
          byHandle.set(piece.handle,c);c.colliders.push(piece);
        }
      }
    }
    for(const piece of c.colliders)piece.setCollisionGroups(finger);
    c.handSurface=true;
  }
  return {
    prepare,
    release(c){
      if(!shell)return;
      for(const shape of c.colliders??[])shape.setCollisionGroups(passive);
    },
    refresh(){if(shell&&seen<chips.length)update();},
    forStick(){
      wood=true;update();
      if(shell){shell.setCollisionGroups(skin|8);shell.setEnabled(true);}
    },
    enable(on){if(shell)shell.setEnabled(on||wood);},
    get handle(){return shell?.handle;}
  };
}
