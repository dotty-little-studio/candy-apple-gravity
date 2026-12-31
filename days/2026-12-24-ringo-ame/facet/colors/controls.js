// The study keeps the existing menu and gestures. The same colour buttons
// can be used during the performance without cancelling its next stroke.
const names={
  ja:['ルビーレッド','コバルトブルー','クリアブルー','琥珀','無色透明','ダイクロイック','飴の色','色のみ','光学'],
  en:['Ruby','Cobalt','Clear blue','Amber','Clear','Dichroic','Candy colour','Tint','Optics'],
  'zh-Hans':['红宝石','钴蓝','透明蓝','琥珀','透明','双色膜','糖壳颜色','仅颜色','光学'],
  'zh-Hant':['紅寶石','鈷藍','透明藍','琥珀','透明','雙色膜','糖殼顏色','僅顏色','光學'],
  ko:['루비','코발트 블루','투명한 파랑','호박색','투명','이색성','사탕 색상','색상만','광학'],
  es:['Rubí','Cobalto','Azul transparente','Ámbar','Transparente','Dicroico','Color del caramelo','Tinte','Óptica'],
  fr:['Rubis','Cobalt','Bleu transparent','Ambre','Transparent','Dichroïque','Couleur du sucre','Teinte','Optique'],
  de:['Rubinrot','Kobaltblau','Transparentes Blau','Bernstein','Klar','Dichroitisch','Zuckerfarbe','Farbe','Optik'],
  it:['Rubino','Cobalto','Blu trasparente','Ambra','Trasparente','Dicroico','Colore dello zucchero','Colore','Ottica'],
  'pt-BR':['Rubi','Cobalto','Azul transparente','Âmbar','Transparente','Dicroico','Cor do açúcar','Cor','Óptica']
};
const apples={
  ja:['リンゴの色','青リンゴ','赤リンゴ','黄リンゴ'],
  en:['Apple colour','Green apple','Red apple','Yellow apple'],
  'zh-Hans':['苹果颜色','青苹果','红苹果','黄苹果'],
  'zh-Hant':['蘋果顏色','青蘋果','紅蘋果','黃蘋果'],
  ko:['사과 색상','풋사과','빨간 사과','노란 사과'],
  es:['Color de la manzana','Manzana verde','Manzana roja','Manzana amarilla'],
  fr:['Couleur de la pomme','Pomme verte','Pomme rouge','Pomme jaune'],
  de:['Apfelfarbe','Grüner Apfel','Roter Apfel','Gelber Apfel'],
  it:['Colore della mela','Mela verde','Mela rossa','Mela gialla'],
  'pt-BR':['Cor da maçã','Maçã verde','Maçã vermelha','Maçã amarela']
};
const cues={
  ja:['飴に、そっと触れる','串を動かして、飴の残る面を手前へ','飴を割ると、破片が巡ります','飴を、もう少し剥がす'],
  en:['Gently touch the sugar','Turn the coated side towards you'],
  'zh-Hans':['轻触糖壳','移动木签，让有糖的一面朝前','敲破糖壳，让碎片环绕'],
  'zh-Hant':['輕觸糖殼','移動木籤，讓有糖那面朝前','敲破糖殼，讓碎片環繞'],
  ko:['설탕 껍질을 살짝 눌러 보세요','막대를 움직여 설탕이 남은 면을 앞으로',null,'설탕 껍질을 조금 더 벗겨 보세요'],
  es:['Toca suavemente el caramelo','Gira el palito para ver el lado cubierto'],
  fr:['Effleurez le sucre','Tournez la face sucrée vers vous'],
  de:['Den Zucker sanft berühren','Die Zuckerseite nach vorn drehen'],
  it:['Sfiora lo zucchero','Gira il lato zuccherato verso di te'],
  'pt-BR':['Toque de leve na casquinha','Vire o lado coberto para você']
};
const cueKeys=['touch','redSide','crackOrbit','more'];
export function colorCue(id,locale){return cues[locale]?.[cueKeys.indexOf(id)];}

export function colorControls(study,project,comparison){
  if(study.fixed)return;
  const root=document.documentElement,bar=document.createElement('div');
  bar.id='sugarColors';bar.setAttribute('role','group');
  const fruit=document.createElement('div');
  fruit.id='appleColors';fruit.setAttribute('role','group');
  fruit.innerHTML='<button data-apple="green"></button><button data-apple="red"></button><button data-apple="yellow"></button>';
  const gallery=document.getElementById('gallery');
  let toggle,modes=[];
  if(comparison||study.compareBlues){
    // The capture scripts also select the archived flat-colour pass.
    gallery.after(bar);
    const options=document.createElement('div');
    options.id='sugarOptics';
    options.innerHTML='<button data-look="tint"></button><button data-look="optics"></button>';
    document.querySelector('#options .menu-title').after(fruit,options);
    modes=[...options.children];
  }else{
    const panel=document.createElement('div');
    panel.id='colorPanel';panel.popover='auto';
    panel.append(bar,fruit);
    toggle=document.createElement('button');
    toggle.id='colorButton';
    toggle.innerHTML='<i aria-hidden="true"></i><i aria-hidden="true"></i>';
    toggle.popoverTargetElement=panel;
    gallery.querySelector('.tools').prepend(toggle);
    gallery.after(panel);
  }
  const keys=['ruby','cobalt','azure','amber','clear','film'];
  const samples=keys.filter(key=>key!=='cobalt'||study.compareBlues).map(key=>{
    const dot=document.createElement('button');
    dot.dataset.candy=key;
    dot.onclick=()=>choose(key,study.state.mode);
    bar.append(dot);return dot;
  });
  const skins=[...fruit.children];
  for(const button of skins)button.onclick=()=>{
    study.selectApple(button.dataset.apple);
    sync();
  };
  for(const button of modes)button.onclick=()=>choose(study.state.key,button.dataset.look);
  function redraw(){
    const captions=names[root.lang]??names.en;
    const labels=apples[root.lang]??apples.en;
    fruit.setAttribute('aria-label',labels[0]);
    skins.forEach((button,i)=>{
      if(toggle)button.setAttribute('aria-label',button.title=labels[i+1]);
      else button.textContent=labels[i+1];
      button.setAttribute('aria-pressed',String(button.dataset.apple===study.apple));
    });
    bar.setAttribute('aria-label',captions[keys.length]);
    samples.forEach(dot=>{
      dot.setAttribute('aria-label',dot.title=captions[keys.indexOf(dot.dataset.candy)]);
      dot.setAttribute('aria-pressed',String(dot.dataset.candy===study.state.key));
    });
    if(toggle){
      toggle.firstChild.dataset.sample=study.state.key;
      toggle.lastChild.dataset.sample=study.apple;
      toggle.title=captions[keys.length]+' · '+labels[0];
      toggle.setAttribute('aria-label',[toggle.title,captions[keys.indexOf(study.state.key)],
        skins.find(b=>b.dataset.apple===study.apple).title].join(', '));
    }
    modes.forEach((button,i)=>{
      button.textContent=captions[keys.length+1+i];
      button.setAttribute('aria-pressed',String(button.dataset.look===study.state.mode));
    });
  }
  function choose(key,mode){
    study.select(key,mode);
    project();sync();
  }
  function sync(){
    redraw();
    if(window.__art?.set.capture)return;
    const url=new URL(location.href);
    if(comparison)url.searchParams.set('compare','1');
    url.searchParams.set('candy',study.state.key);
    url.searchParams.set('look',study.state.mode);
    url.searchParams.set('apple',study.apple);
    try{history.replaceState(history.state,'',url)}catch{}
  }
  new MutationObserver(redraw).observe(root,{attributes:true,attributeFilter:['lang']});
  redraw();
}
