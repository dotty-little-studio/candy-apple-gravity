import {exp,positionLocal as P,uniform,vec3} from 'three/tsl';
import {noise} from './sugar-noise.js';

// This switch is present only in the separate study bundle. Changing the
// uniform leaves the light clock, camera, solver and fracture history alone.
function createStudy(){
  const keys=['marble','white','satin'];
  const initial=keys.indexOf(new URLSearchParams(location.search).get('floor'));
  const choice=uniform(initial<0?2:initial);
  function finish(satin,light){
    const g=x=>exp(x.pow2().negate());
    const grain=noise(P.mul(160)).mul(.008).add(noise(P.mul(5)).mul(.005));
    const vein=noise(P.mul(vec3(3.8,2.6,1))).add(noise(P.mul(12)).mul(.13))
      .add(noise(P.mul(56)).mul(.042));
    const thread=g(vein.sub(.14).div(.044)).mul(.023)
      .add(g(vein.sub(.14).div(.21)).mul(.029));
    const marble=vec3(.952,.925,.891).add(grain).add(light.mul(.047)).sub(thread);
    const plain=vec3(.968,.966,.958).add(light.mul(.025));
    return choice.lessThan(.5).select(marble,choice.lessThan(1.5).select(plain,satin));
  }

  function mount(){
    const labels={
      ja:['床','大理石','無地の白','絹目の白'],
      en:['Floor','Marble','Plain white','Satin white'],
      'zh-Hans':['地面','大理石','纯白','缎面白'],
      'zh-Hant':['地面','大理石','純白','緞面白'],
      ko:['바닥','대리석','흰색','새틴 흰색'],
      es:['Suelo','Mármol','Blanco liso','Satinado'],
      fr:['Sol','Marbre','Blanc uni','Blanc satiné'],
      de:['Boden','Marmor','Reinweiß','Seidenmatt'],
      it:['Piano','Marmo','Bianco','Satinato'],
      'pt-BR':['Piso','Mármore','Branco liso','Acetinado']
    };
    const group=document.createElement('div');
    group.id='floorStudy';group.setAttribute('role','group');
    const buttons=keys.map((key,i)=>{
      const b=document.createElement('button');
      b.type='button';b.dataset.floor=key;
      b.onclick=()=>{choice.value=i;sync();};
      group.append(b);
      return b;
    });
    // Keep the stick reachable when there is no space for the full row.
    const compact=document.createElement('select');
    for(const key of keys)compact.add(new Option('',key));
    compact.onchange=()=>{choice.value=compact.selectedIndex;sync();};
    group.append(compact);
    const root=document.documentElement;
    function sync(){
      const [label,...names]=labels[root.lang]??labels.en;
      group.setAttribute('aria-label',label);
      compact.setAttribute('aria-label',label);
      compact.selectedIndex=choice.value;
      buttons.forEach((b,i)=>{
        compact.options[i].text=names[i];
        b.textContent=names[i];
        b.setAttribute('aria-pressed',String(choice.value===i));
      });
    }
    sync();
    new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['lang']});
    document.getElementById('gallery').append(group);
  }
  return {finish,mount};
}

export const floorStudy=typeof __CANDY_FLOORS__!=='undefined'&&__CANDY_FLOORS__?createStudy():null;
