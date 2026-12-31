import {Vector3} from 'three/webgpu';
import {uniform,vec3,mix} from 'three/tsl';

// A separate build for the colour studies. Keep all additional uniforms and
// shader expressions out of the exhibition pipelines. Coefficients are art
// direction values, not measurements of food colourants. Distance is in mm.
export const recipes={
  ruby:   {index:1.50,hue:[1,0,0],sigma:[.086,1.42,.77],scatter:[.33,.00026,.004]},
  cobalt: {index:1.54,hue:[.006,.092,1],sigma:[1.55,.98,.058],scatter:[.001,.032,.61]},
  // One transparent dye on and off the apple. Green survives a round trip
  // to the yellow peel. Against the room, the single pass lets blue through.
  azure:  {index:1.51,hue:[.002,.40,.79],sigma:[1.38,.36,.033],scatter:[.0004,.017,.168]},
  // Let green and some blue through a single ~1 mm pass. Red also
  // attenuates along long paths through the foot and internal bounces.
  amber:  {index:1.52,hue:[1,.305,.012],sigma:[.062,.214,.655],scatter:[.245,.029,.0015]},
  clear:  {index:1.49,hue:[.85,.91,.94],sigma:[.006,.004,.003],scatter:[.002,.002,.002]},
  film:   {index:1.56,hue:[.025,.706,.85],sigma:[.035,.021,.017],scatter:[.005,.007,.011]}
};
// Art-directed RGB approximation of a dichroic coating. The three offsets
// set the pass band at normal incidence. As the sheet turns, the optical
// path shortens by a different fraction of a cycle in each band.
const filmIndex=1.42,contrast=.977,offset=[3.04,.94,-1.26];
const phase=[630,530,460].map(w=>4*Math.PI*filmIndex*496/w);
// Approximate the loss of contrast for the p component near Brewster's
// angle. p/s is cos(i+t) / cos(i-t) up to sign. Average the two powers
// for unpolarised light and leave some response from the other layers.
// This modulates the pass band only. trace.js handles glass Fresnel loss.
const polarWeight=.105;
const bands=256;
function buildPassTable(){
  const table=new Float32Array(3*(bands+1));
  for(let i=0;i<=bands;i++){
    const c=i/bands,sinProduct=(1-c*c)/filmIndex;
    const h=Math.sqrt(1-sinProduct/filmIndex);
    const ratio=(c*h-sinProduct)/(c*h+sinProduct);
    const strength=contrast*(1-polarWeight*(1-ratio*ratio));
    for(let k=0;k<3;k++){
      const pass=.5+.5*Math.cos(offset[k]+phase[k]*(1-h));
      table[3*i+k]=1-strength*(1-pass*pass);
    }
  }
  return table;
}

function createStudy(){
  const passTable=buildPassTable();
  const vector=()=>uniform(new Vector3());
  const shift=vector(),simple=vector(),pigment=vector(),sigma=vector(),scatter=vector();
  const optical=uniform(0),film=uniform(0),clear=uniform(0),azure=uniform(0),amber=uniform(0);
  const redApple=uniform(0),yellowApple=uniform(0);
  function selectApple(key){
    redApple.value=+(key==='red');
    yellowApple.value=+(key==='yellow');
  }
  let index,baseIndex,selection,compareBlues;
  const fixed=document.documentElement.dataset.candyOnly;
  // Only the existing red component of a sugar term is re-coloured in the
  // swatch pass. No screen filter: white reflections and exposed peel survive.
  const map=(rgb,delta)=>rgb.add(delta.mul(rgb.r.sub(rgb.g.max(rgb.b)).max(0)));
  function select(key,mode='optics'){
    if(!Object.hasOwn(recipes,key)||!['optics','tint'].includes(mode))throw Error('Unknown sugar sample');
    const p=recipes[key],physical=mode==='optics'&&key!=='ruby';
    const flat=mode==='tint'&&key!=='ruby';
    // The flat swatch retains its blue dye. The optical film has a nearly
    // colourless body and gets its colour at the two interfaces.
    if(physical&&key==='film')shift.value.set(.93,.965,1);
    else shift.value.fromArray(p.hue);
    shift.value.x-=1;
    simple.value.copy(shift.value).multiplyScalar(+flat);
    pigment.value.copy(shift.value).multiplyScalar(+physical);
    sigma.value.fromArray(p.sigma);scatter.value.fromArray(physical?p.scatter:recipes.ruby.scatter);
    optical.value=+physical;film.value=+(physical&&key==='film');clear.value=+(physical&&key==='clear');
    azure.value=+(physical&&key==='azure');
    amber.value=+(physical&&key==='amber');
    index.value=physical?p.index:baseIndex;
    selection={key,mode,index:index.value};
  }
  function mount(ior,compareOriginal=false){
    index=ior;baseIndex=ior.value;
    const query=new URLSearchParams(location.search),requested=query.get('candy');
    const initial=document.documentElement.dataset.appleDefault;
    const fruit=query.get('apple');
    selectApple(['green','red','yellow'].includes(fruit)?fruit:initial);
    if(fixed)return select(fixed);
    // The original cobalt is only used to reproduce the archived comparison.
    compareBlues=compareOriginal;
    const key=requested==='cobalt'&&!compareBlues?'azure':requested;
    const fallback=document.documentElement.dataset.candyDefault??(initial?'clear':'ruby');
    select(Object.hasOwn(recipes,key)?key:fallback,query.get('look')==='tint'?'tint':'optics');
  }

  // RGB samples of a thin film. The optical path difference contracts
  // with the internal angle. The reflected share is removed from the
  // transmitted ray. No time input; turning a shard drives the colours.
  function sheen(cosine){
    const c=cosine.abs().clamp(),sinProduct=c.pow2().oneMinus().div(filmIndex);
    const h=sinProduct.div(filmIndex).oneMinus().sqrt();
    const ratio=c.mul(h).sub(sinProduct).div(c.mul(h).add(sinProduct));
    const strength=ratio.pow2().oneMinus().mul(polarWeight).oneMinus().mul(contrast);
    const pass=vec3(...phase).mul(h.oneMinus()).add(vec3(...offset)).cos().mul(.5).add(.5);
    return pass.pow2().oneMinus().mul(film).mul(strength);
  }
  // Sunlight on the peel is integrated per ray on the CPU, before coincident
  // footprints are summed. Use the same optical thickness as the view path.
  const channels=[0,0,0];
  function transmit(mm,cosine){
    const coeff=recipes[selection.key].sigma;
    const i=film.value?3*Math.round(Math.min(1,Math.abs(cosine))*bands):0;
    for(let k=0;k<3;k++){
      channels[k]=Math.exp(-coeff[k]*mm)*(film.value?passTable[i+k]:1);
    }
    return channels;
  }
  const absorb=(ruby,mm,scale=1)=>mix(ruby,sigma.mul(-scale),optical).mul(mm).min(0).exp();
  return {mount,select,fixed,selectApple,redApple,yellowApple,
    get apple(){return yellowApple.value?'yellow':redApple.value?'red':'green';},
    get compareBlues(){return compareBlues;},get state(){return selection;},optical,clear,azure,amber,film,sheen,absorb,scatter,transmit,
    flat:rgb=>map(rgb,simple),dyed:rgb=>map(rgb,pigment),cast:rgb=>map(rgb,shift)};
}
export const study=typeof __CANDY_COLORS__!=='undefined'&&__CANDY_COLORS__?createStudy():null;
