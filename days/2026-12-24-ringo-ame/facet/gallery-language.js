import ja from './locales/ja.js';
import en from './locales/en.js';
import hans from './locales/zh-Hans.js';
import hant from './locales/zh-Hant.js';
import ko from './locales/ko.js';
import es from './locales/es.js';
import fr from './locales/fr.js';
import de from './locales/de.js';
import pt from './locales/pt-BR.js';
import it from './locales/it.js';
import {colorCue} from './colors/controls.js';

export const languages={
  ja:{name:'日本語',copy:ja},en:{name:'English',copy:en},
  'zh-Hans':{name:'简体中文',copy:hans},'zh-Hant':{name:'繁體中文',copy:hant},
  ko:{name:'한국어',copy:ko},es:{name:'Español',copy:es},
  fr:{name:'Français',copy:fr},de:{name:'Deutsch',copy:de},
  'pt-BR':{name:'Português (Brasil)',copy:pt},it:{name:'Italiano',copy:it}
};
const preference='sugar-in-light.language';
const keys=new Map(Object.entries(ja).map(([id,text])=>[text,id]));
export function matchLanguage(value){
  if(!value)return;
  try{
    const {language,script,region}=new Intl.Locale(value.replaceAll('_','-'));
    if(language==='zh')return script?script==='Hant'?'zh-Hant':'zh-Hans':
      ['TW','HK','MO'].includes(region)?'zh-Hant':'zh-Hans';
    if(language==='pt')return 'pt-BR';
    if(Object.hasOwn(languages,language))return language;
  }catch{} // Ignore invalid query strings and try the next preference.
}
export function preferredLanguage(query,stored,preferences){
  for(const candidate of [query,stored,...preferences]){
    const locale=matchLanguage(candidate);
    if(locale)return locale;
  }
  return 'en';
}

// Discovery also runs in the Japanese inspection tools. Its cue IDs, state
// and timing remain independent of the language used to present a message.
export function translate(source,locale){
  if(!source||locale==='ja')return source;
  const words=languages[locale].copy;
  const key=keys.get(source);
  if(key)return words[key];
  const way=source.match(/^(そのまま、|串をつかんで、)([上下左右]+)(の破片)?へ$/);
  if(way&&keys.has(way[2]))return (way[3]?words.tow:words.keep).replace('{dir}',words[keys.get(way[2])]);
  for(const id of ['wheel','another']){
    if(source.endsWith(ja[id]))return source.slice(0,-ja[id].length)+words[id];
  }
  return source;
}

export function galleryLanguage(){
  const root=document.documentElement;
  let stored;
  try{stored=localStorage.getItem(preference)}catch{}
  const requested=new URL(location.href).searchParams.get('lang');
  let locale=preferredLanguage(requested,stored,navigator.languages??[navigator.language]);
  root.lang=locale;
  const text=source=>{
    if(typeof __CANDY_COLORS__!=='undefined'&&__CANDY_COLORS__){
      const cue=colorCue(keys.get(source),locale);
      if(cue)return cue;
    }
    return translate(source,locale);
  };
  // Keep each original string with its DOM slot. Translating a translated
  // value back would confuse controls with the same label in one language.
  const slots=new Map();
  function write(node,source,attribute){
    if(!slots.has(node))slots.set(node,new Map());
    slots.get(node).set(attribute,source);
    const value=text(source);
    if(attribute)node.setAttribute(attribute,value);
    else node.textContent=value;
  }
  function bind(node){
    for(const child of node.childNodes){
      if(child.nodeType!==Node.TEXT_NODE||!keys.has(child.data))continue;
      // Buttons with an icon or unit must keep those nested elements.
      if(node.childNodes.length===1){write(node,child.data);break;}
      write(child,child.data);
    }
    for(const attribute of ['title','aria-label']){
      const source=node.getAttribute(attribute);
      if(keys.has(source))write(node,source,attribute);
    }
  }
  function mount(canvas,refresh){
    const menu=document.getElementById('options');
    const select=menu.querySelector('#language');
    const current=menu.querySelector('.languages span');
    for(const [tag,{name}] of Object.entries(languages)){
      const option=new Option(name,tag);
      option.lang=tag;select.add(option);
    }
    const roots=[canvas,menu,...document.querySelectorAll('#gallery,#ending,#restore,#reload')];
    for(const parent of roots){
      bind(parent);
      for(const node of parent.querySelectorAll('button,nav,label,h2,h3,summary,p,[role=group],select'))bind(node);
    }
    function sync(){
      root.lang=locale;
      select.value=locale;
      current.textContent=({'zh-Hans':'简','zh-Hant':'繁'})[locale]??locale.slice(0,2).toUpperCase();
    }
    function choose(next){
      if(!Object.hasOwn(languages,next))return;
      try{localStorage.setItem(preference,next)}catch{}
      if(requested!=null){
        const url=new URL(location.href);
        url.searchParams.set('lang',next);
        try{history.replaceState(history.state,'',url)}catch{}
      }
      if(locale===next)return;
      locale=next;sync();
      for(const [node,fields] of slots)for(const [key,source] of fields)write(node,source,key);
      refresh();
    }
    select.onchange=()=>choose(select.value);
    sync();
  }
  return {write,mount,text};
}
