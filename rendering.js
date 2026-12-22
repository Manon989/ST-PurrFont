// PurrFont typography: independently owned style sheets, one font set per document.
const MESSAGE='.mes_text,.mes_reasoning,.mes_reasoning_content,.reasoning-content,[data-role="reasoning-content"]';
const ICONS='svg,svg *,math,math *,canvas,.fa,.fas,.far,.fab,.fal,.fad,.fat,.fass,.fa-solid,.fa-regular,.fa-brands,.fa-light,.fa-thin,[class^="fa-"],[class*=" fa-"],[class*="material-icons"],[class*="material-symbol"],.bi,.glyphicon,.iconfont,.pf-icon,.pf-icon *';
const PROTECTED=ICONS+',.pf-preview,.pf-preview *';
const EXCLUDE=':not(:where('+PROTECTED+',script,style,iframe,object,embed,img,video,audio))';
// :is with a universally matching branch raises specificity without changing user markup.
// All zone selectors have equal rank; their deliberate ordering resolves overlaps.
const GLOBAL_RANK=':is(*,#purr-font-rank-a#purr-font-rank-b#purr-font-rank-c)';
const LOCAL_RANK=':is(*,#purr-font-rank-a#purr-font-rank-b#purr-font-rank-c#purr-font-rank-d)';
const MESSAGE_DESCENDANTS=':not(:where(:is('+MESSAGE+') *))';
const THEME_VARS=['--mainFontFamily','--font-main','--font-code','--font-number','--font-label','--wf-font-family'];
const broad=['ui','body','ai','user','system','reason'];
const regexBoundary=new Set(['body','ai','user','system','reason']);
const fallback='"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,sans-serif';
const sortZones=zones=>[...zones].sort((a,b)=>{
 const rank=id=>broad.includes(id)?broad.indexOf(id):broad.length;
 return rank(a.id)-rank(b.id);
});
const fontRule=stack=>'font-family:'+stack+'!important;';
const wrap=s=>':where('+s+')';
const cssBlock=(selector,value)=>selector+'{'+value+'}';
export function fontStack(family){return family+','+fallback;}
export function composeTypography(spec,context,available){
 if(!spec||context.protected||(spec.regexFirst&&context.embedded))return '';
 const stack=id=>available.has(id)?spec.fontStacks.get(id)||'':'';
 const zones=sortZones(spec.zones);
 let global=stack(spec.global);
 let inheritedStyles='';
 for(const z of zones)if(context.zones.has(z.id)){
  global=stack(z.font)||global;
  inheritedStyles+=z.style||'';
 }
 const rules=[];
 const boundary=context.shadow?':host':':root,body';
 if(global){
  if(!spec.regexFirst){
   const variables=THEME_VARS.map(key=>key+':'+global+'!important;').join('');
   // Set in both the document root and body, and on open shadow hosts.
   const sel=context.shadow?':host':':root'+GLOBAL_RANK+',body'+GLOBAL_RANK;
   rules.push(cssBlock(sel,variables));
  }
  rules.push(cssBlock(GLOBAL_RANK+EXCLUDE+(spec.regexFirst?MESSAGE_DESCENDANTS:''),fontRule(global)));
 }
 if(inheritedStyles)rules.push(cssBlock(boundary,inheritedStyles));
 for(const z of zones){
  let selector=z.selector;
  if(context.inBody){
   // An embedded component may contain quotes/headings without a .mes_text
   // wrapper of its own. The enclosing message already supplies that context.
   const relative=z.selector.split(',').map(s=>s.trim()).filter(s=>s.startsWith('.mes_text ')).map(s=>s.slice(10));
   if(relative.length)selector+=','+relative.join(',');
  }
  const target=wrap(selector)+LOCAL_RANK+EXCLUDE;
  const font=stack(z.font);
  if(font){
   const boundaryOnly=spec.regexFirst&&regexBoundary.has(z.id);
   const descendants=wrap(':is('+selector+') *')+LOCAL_RANK+EXCLUDE;
   rules.push(cssBlock(boundaryOnly?target:target+','+descendants,fontRule(font)));
  }
  if(z.style)rules.push(cssBlock(target,z.style));
 }
 return rules.join('\n');
}
export function createTypographyRenderer(page,{register,release}){
 const roots=new Map(),documents=new Map(),pending=new Set();
 const win=page.defaultView;
 let spec=null,scanTimer=null,pollTimer=null,walking=null,changed=false;
 const empty=new Set();
 const isDoc=node=>node?.nodeType===9;
 const isShadow=node=>node?.nodeType===11&&!!node.host&&node.mode==='open';
 const rootOf=node=>node?.getRootNode?.();
 function context(entry){
  const value={shadow:isShadow(entry.root),embedded:false,protected:false,inBody:false,zones:new Set()};
  let anchor=entry.anchor;
  const seen=new Set();
  while(anchor&&!seen.has(anchor)){
   seen.add(anchor);
   if(anchor.closest?.(MESSAGE))value.embedded=true;
   if(anchor.closest?.(PROTECTED))value.protected=true;
   for(const z of spec?.zones||[]){
    if(anchor.closest?.(z.selector)){value.zones.add(z.id);if(z.id==='body')value.inBody=true;}
   }
   anchor=roots.get(rootOf(anchor))?.anchor;
  }
  return value;
 }
 function usable(entry){
  if(entry.root===page)return true;
  const a=entry.anchor;
  if(!a?.isConnected||!roots.has(rootOf(a)))return false;
  if(isShadow(entry.root))return a.shadowRoot===entry.root;
  try{return a.contentDocument===entry.root;}catch{return false;}
 }
 function safeRelease(doc,ids){
  try{release(ids,doc);}catch(e){console.debug('[Purr Font] font cleanup',e);}
 }
 function remove(entry){
  entry.observer?.disconnect();
  entry.root.removeEventListener('load',entry.load,true);
  entry.root.removeEventListener('pointerdown',entry.interact,true);
  entry.root.removeEventListener('focusin',entry.interact,true);
  if(entry.hide)entry.doc.defaultView?.removeEventListener('pagehide',entry.hide);
  entry.style.remove();roots.delete(entry.root);
  changed=true;
 }
 function prune(){
  // Parents may disappear or navigate; drop their entire dependent root tree.
  let again;
  do{
   again=false;
   for(const entry of roots.values())if(!usable(entry)){remove(entry);again=true;}
  }while(again);
  const live=new Set([...roots.values()].map(x=>x.doc));
  for(const [doc] of documents)if(!live.has(doc)){
   safeRelease(doc,empty);documents.delete(doc);changed=true;
  }
 }
 function draw(entry,available){
  if(!spec)return;
  const text=composeTypography(spec,context(entry),available);
  if(!text){entry.style.remove();return;}
  if(entry.style.textContent!==text)entry.style.textContent=text;
  const target=isShadow(entry.root)?entry.root:(entry.doc.head||entry.doc.documentElement);
  if(target&&entry.style.parentNode!==target)target.append(entry.style);
 }
 function repaint(doc,available){
  for(const entry of roots.values())if(entry.doc===doc&&usable(entry))draw(entry,available);
 }
 function allowed(entry){
  const ctx=context(entry);
  return !ctx.protected&&!(spec.regexFirst&&ctx.embedded);
 }
 function sync(){
  if(!spec)return;
  prune();
  const owners=new Set([...roots.values()].map(e=>e.doc));
  for(const doc of owners){
   if(doc===page){repaint(doc,spec.available);continue;}
   const shouldLoad=[...roots.values()].some(e=>e.doc===doc&&allowed(e));
   const wanted=new Set(shouldLoad?spec.available:[]);
   const key=JSON.stringify([...wanted].sort());
   let state=documents.get(doc);
   if(!state){state={key:null,revision:0,good:new Set()};documents.set(doc,state);}
   if(state.key!==key){
    state.key=key;
    const revision=++state.revision;
    safeRelease(doc,wanted);
    state.good=new Set([...state.good].filter(id=>wanted.has(id)));
    const jobs=[...wanted].map(id=>{
     const f=spec.fonts.get(id);
     if(!f)return Promise.resolve(null);
     try{return Promise.resolve(register(f,doc)).then(()=>id,()=>null);}
     catch{return Promise.resolve(null);}
    });
    Promise.all(jobs).then(ids=>{
     if(!spec||documents.get(doc)!==state||state.revision!==revision)return;
     state.good=new Set(ids.filter(Boolean));repaint(doc,state.good);
    });
   }
   repaint(doc,state.good);
  }
  changed=false;
 }
 function discover(node){
  if(!spec?.extended||!node||node.nodeType!==1)return;
  // Never enter foreign-origin or opaque sandbox documents. No prototype hooks.
  const shadow=node.shadowRoot;
  if(isShadow(shadow)){if(roots.has(shadow))changed=true;else add(shadow,node);}
  if(node.localName==='iframe'){
   try{
    const child=node.contentDocument;
    if(child?.documentElement&&child.defaultView&&child.fonts){if(roots.has(child))changed=true;else add(child,node);}
   }catch{}
  }
 }
 function schedule(){
  if(scanTimer===null&&spec?.extended)scanTimer=win.setTimeout(drain,0);
 }
 function enqueue(node){
  if(!spec?.extended||!node)return;
  if(node.nodeType===1&&node.hasAttribute?.('data-purr-font-owned'))return;
  pending.add(node);schedule();
 }
 function alive(node){
  return roots.has(node)||(node?.isConnected&&roots.has(rootOf(node)));
 }
 function drain(){
  scanTimer=null;
  if(!spec?.extended)return;
  prune();
  // Bound each task so streaming text and long chats stay responsive.
  let budget=360;
  while(budget>0){
   if(!walking){
    const head=pending.values().next();
    if(head.done)break;
    pending.delete(head.value);
    const node=head.value;
    if(!alive(node))continue;
    const doc=isDoc(node)?node:node.ownerDocument;
    if(!doc?.createTreeWalker)continue;
    try{walking={node,walker:doc.createTreeWalker(node,1),first:node.nodeType===1};}
    catch{continue;}
   }
   if(!alive(walking.node)){walking=null;continue;}
   const node=walking.first?(walking.first=false,walking.node):walking.walker.nextNode();
   if(!node){walking=null;continue;}
   discover(node);budget--;
  }
  if(changed)sync();
  if(walking||pending.size)schedule();
 }
 function add(root,anchor=null){
  if(roots.has(root))return;
  const doc=isDoc(root)?root:root.ownerDocument;
  if(!doc)return;
  const style=doc.createElement('style');
  style.setAttribute('data-purr-font-owned','');
  if(root===page)style.id='purr-font-generated';
  const entry={root,doc,anchor,style,observer:null,hide:null,load:null,interact:null};
  entry.load=e=>{
   if(e.target?.localName==='iframe'){prune();discover(e.target);if(changed)sync();}
  };
  entry.interact=e=>{
   if(!spec?.extended)return;
   for(const node of e.composedPath?.()||[]){if(node?.nodeType===1)discover(node);}
   if(changed)sync();
  };
  roots.set(root,entry);
  root.addEventListener('load',entry.load,true);
  root.addEventListener('pointerdown',entry.interact,true);
  root.addEventListener('focusin',entry.interact,true);
  if(isDoc(root)&&root!==page){
   entry.hide=()=>{if(roots.has(root)){remove(entry);sync();}};
   doc.defaultView?.addEventListener('pagehide',entry.hide);
  }
  const Observer=doc.defaultView?.MutationObserver||win.MutationObserver;
  if(Observer){
   entry.observer=new Observer(records=>{
    for(const record of records){
     for(const n of record.addedNodes||[])if(n.nodeType===1)enqueue(n);
     for(const n of record.removedNodes||[])if(n.nodeType===1){
      if(n===entry.style||!n.hasAttribute?.('data-purr-font-owned'))changed=true;
     }
    }
    if(changed){
     // also repair styles that a theme removed, even in main-page-only mode
     if(spec?.extended)schedule();else sync();
    }
   });
   entry.observer.observe(isDoc(root)?root.documentElement:root,{childList:true,subtree:true});
  }
  changed=true;enqueue(root);
 }
 function stopScan(){
  if(scanTimer!==null)win.clearTimeout(scanTimer);
  if(pollTimer!==null)win.clearInterval(pollTimer);
  scanTimer=pollTimer=null;walking=null;pending.clear();
 }
 function rescan(){
  if(!spec?.extended)return;
  for(const root of roots.keys())enqueue(root);
 }
 function clear(){
  stopScan();
  spec=null;
  for(const entry of [...roots.values()])remove(entry);
  for(const doc of documents.keys())safeRelease(doc,empty);
  documents.clear();changed=false;
 }
 function update(next){
  if(!next){clear();return;}
  const wasExtended=!!spec?.extended;
  spec=next;
  if(!roots.has(page))add(page);
  if(!spec.extended){
   stopScan();
   for(const entry of [...roots.values()])if(entry.root!==page)remove(entry);
  }else if(!wasExtended){
   rescan();
   // Discover open roots attached later without patching attachShadow.
   pollTimer=win.setInterval(()=>{if(!page.hidden)rescan();},10000);
  }
  sync();
 }
 return {update,clear,rescan};
}
