const DB='purr-font-v1', STORE='fonts', LIMIT=50*1024*1024, TOTAL=150*1024*1024;
let dbPromise;
function db(){
 return dbPromise ||= new Promise((resolve,reject)=>{
  const req=indexedDB.open(DB,1);
  req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'id'});
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
async function tx(mode,run){
 const d=await db();
 return new Promise((resolve,reject)=>{
  const t=d.transaction(STORE,mode);let value;
  try{const req=run(t.objectStore(STORE));req.onsuccess=()=>value=req.result;}catch(e){reject(e);return;}
  t.oncomplete=()=>resolve(value);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Storage transaction aborted'));
 });
}
export const readFonts=()=>tx('readonly',s=>s.getAll());
export const putFont=f=>tx('readwrite',s=>s.put(f));
export const removeFont=id=>tx('readwrite',s=>s.delete(id));
// Older local and cached entries keep their original synthetic family.
export const fontFamily=f=>f?.stylesheetFamily||'PurrFont_'+String(f?.id??f).replace(/[^a-zA-Z0-9_]/g,'');
export const cssFamily=f=>'"'+fontFamily(f).replace(/["\\\x00-\x1f\x7f]/g,c=>'\\'+c.codePointAt(0).toString(16)+' ')+'"';
const uuid=()=>globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
async function format(blob){
 if(blob.size>LIMIT)throw Error('单个字体超过 50 MB');
 const a=new Uint8Array(await blob.slice(0,4).arrayBuffer());
 const str=String.fromCharCode(...a);
 if(str==='OTTO')return 'OTF';if(str==='wOFF')return 'WOFF';if(str==='wOF2')return 'WOFF2';
 if(str==='ttcf')return 'TTC';if(a[0]===0&&a[1]===1&&a[2]===0&&a[3]===0||str==='true')return 'TTF';
 throw Error('不是受支持的字体文件');
}
export async function localFont(file){
 const type=await format(file);
 const f={id:uuid(),name:file.name.replace(/\.[^.]+$/,''),type,source:'本地',created:Date.now(),faces:[{blob:file}]};
 await putFont(f);return f;
}
function safeUrl(value,base){
 const u=new URL(value,base||location.href);
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('仅支持 HTTP(S) 字体地址');
 return u.href;
}
async function get(url,max){
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),30000);
 try{
 const res=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
 if(!res.ok)throw Error('下载失败 HTTP '+res.status);
 if(Number(res.headers.get('content-length'))>max)throw Error('文件过大');
 if(!res.body){const b=await res.blob();if(b.size>max)throw Error('文件过大');return {blob:b,url:res.url||url};}
 const reader=res.body.getReader();const chunks=[];let n=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>max){await reader.cancel();throw Error('文件过大');}chunks.push(value);}}finally{reader.releaseLock();}
 return {blob:new Blob(chunks),url:res.url||url};
 }finally{clearTimeout(timeout);}
}
const CSS_LIMIT=8*1024*1024;
function uncomment(s){return s.replace(/\/\*[\s\S]*?\*\//g,'');}
function stripQuotes(s){return s.trim().replace(/^(['"])([\s\S]*)\1$/,'$2').replace(/\\([\\"'])/g,'$1');}
function firstFamily(s){
 const m=s?.trim().match(/^(?:"((?:\\.|[^"])*)"|'((?:\\.|[^'])*)'|([^,;]+))/);
 return m?stripQuotes(m[0]).trim():'';
}
function imports(css,base){
 const result=[];
 for(const m of uncomment(css).matchAll(/@import\s+(?:url\(\s*(?:"([^"]+)"|'([^']+)'|([^\s)]+))\s*\)|"([^"]+)"|'([^']+)')(?:[^;{}]*;|\s*$)/gi)){
  result.push(safeUrl(m.slice(1).find(v=>v!==undefined),base));
 }
 return [...new Set(result)];
}
function declaredFamily(css){
 // Read the family from the usage rule, not from an unrelated @font-face.
 const rules=uncomment(css).replace(/@font-face\s*\{[^{}]*\}/gi,'');
 return firstFamily(rules.match(/(?:^|[;{])\s*font-family\s*:\s*([^;}]+)/i)?.[1]?.replace(/\s*!important\s*$/i,''));
}
function cssFaces(css,base){
 const groups=new Map();
 for(const block of uncomment(css).matchAll(/@font-face\s*\{([^{}]*)\}/gi)){
  const body=block[1];const prop=k=>body.match(new RegExp('(?:^|;)\\s*'+k+'\\s*:\\s*([^;]+)','i'))?.[1]?.trim();
  const family=firstFamily(prop('font-family'));const src=prop('src')||'';
  const urls=[...src.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi)].map(m=>m[1]||m[2]||m[3]);
  if(!family||!urls.length)continue;
  let url;try{url=safeUrl(urls[0],base);}catch{continue;}
  const face={url};
  for(const [key,cssKey] of [['weight','font-weight'],['style','font-style'],['stretch','font-stretch'],['unicodeRange','unicode-range']]){
   const val=prop(cssKey);if(val)face[key]=val;
  }
  if(!groups.has(family))groups.set(family,[]);groups.get(family).push(face);
 }
 return groups;
}
// CSS-connected fonts belong to a specific document. A same-origin iframe must
// attach its own source, whereas shadows share the owner document's FontFaceSet.
const styleLinksByDocument=new WeakMap();
function acquireStylesheet(url,doc=document){
 let styleLinks=styleLinksByDocument.get(doc);
 if(!styleLinks){styleLinks=new Map();styleLinksByDocument.set(doc,styleLinks);}
 const existing=styleLinks.get(url);
 if(existing){existing.refs++;return existing;}
 const link=doc.createElement('link');
 link.rel='stylesheet';link.href=safeUrl(url);link.referrerPolicy='no-referrer';
 const before=new Set(doc.fonts);
 const entry={link,refs:1,promise:null,abort:null,styleLinks};
 entry.promise=new Promise((resolve,reject)=>{
  const finish=error=>{clearTimeout(timer);link.onload=null;link.onerror=null;entry.abort=null;if(error)reject(error);else resolve([...new Set([...doc.fonts].filter(f=>!before.has(f)).map(f=>stripQuotes(f.family)))]);};
  const timer=setTimeout(()=>finish(Error('字体样式表加载超时')),30000);
  entry.abort=()=>finish(Error('已取消字体样式表加载'));
  link.onload=()=>{void doc.documentElement.offsetWidth;finish();};link.onerror=()=>finish(Error('字体样式表加载失败，请检查链接或网络'));
  (doc.head||doc.documentElement).append(link);
 });
 styleLinks.set(url,entry);
 return entry;
}
function releaseStylesheet(url,entry){
 if(--entry.refs>0)return;
 entry.abort?.();entry.link.remove();
 if(entry.styleLinks.get(url)===entry)entry.styleLinks.delete(url);
}
async function stylesheetFonts(url,name,wanted,progress){
 progress('正在加载在线字体样式表…');
 const entry=acquireStylesheet(url);
 try{
  const families=await entry.promise;
  const matches=f=>f.toLowerCase()===wanted.toLowerCase();
  const selected=wanted?families.filter(matches):families.filter(f=>!f.startsWith('PurrFont_'));
  // Another theme may already have registered this exact family.
  if(wanted&&!selected.length){const existing=[...document.fonts].map(f=>stripQuotes(f.family)).find(matches);if(existing)selected.push(existing);}
  if(!selected.length)throw Error(wanted?'样式表中未找到字体族 '+wanted:'样式表中没有找到字体族，请检查链接');
  return selected.map(f=>({id:uuid(),name:selected.length===1&&name?name:f,type:'CSS',source:'在线 · 按需加载',created:Date.now(),stylesheetUrl:url,stylesheetFamily:f,faces:[]}));
 }finally{releaseStylesheet(url,entry);}
}
async function addGroups(css,base,groups,visited,progress,depth=0){
 if(depth>12)throw Error('字体 CSS 嵌套导入层级过多');
 for(const [family,faces] of cssFaces(css,base)){
  if(!groups.has(family))groups.set(family,[]);
  groups.get(family).push(...faces);
 }
 for(const url of imports(css,base)){
  if(visited.has(url))continue;
  visited.add(url);
  if(visited.size>64)throw Error('字体 CSS 导入文件过多');
  progress('正在读取字体样式表…');
  const res=await get(url,CSS_LIMIT);
  visited.add(res.url);
  await addGroups(await res.blob.text(),res.url,groups,visited,progress,depth+1);
 }
}
function directFont(result,type,name,cache){
 const base=result.url;
 return {id:uuid(),name:name||decodeURIComponent(new URL(base).pathname.split('/').pop()||'在线字体').replace(/\.[^.]+$/,''),type,source:cache?'在线 · 已缓存':'在线 · 按需加载',created:Date.now(),faces:[cache?{blob:result.blob}:{url:base}]};
}
export async function onlineFonts(input,name,cache=false,progress=()=>{}){
 const source=input.trim();
 if(!source)throw Error('请填写字体链接或 CSS');
 let base=location.href,css=source,groups=new Map(),result=[],wanted='';
 const isURL=/^https?:\/\/\S+$/i.test(source);
 if(isURL){
  const url=safeUrl(source);
  if(!cache&&/\.css$/i.test(new URL(url).pathname)){
   result=await stylesheetFonts(url,name,'',progress);
  }else{
   progress('正在检测字体…');
   const res=await get(url,LIMIT);base=res.url;
   let type;
   try{type=await format(res.blob);}catch{}
   if(type)result=[directFont(res,type,name,cache)];
   else{
    if(res.blob.size>CSS_LIMIT)throw Error('字体格式无法识别或 CSS 文件过大');
    css=await res.blob.text();
    if(!cache)result=await stylesheetFonts(base,name,'',progress);
   }
  }
 }else{
  // The pasted body rule only identifies the desired family. Never apply it.
  wanted=declaredFamily(source);
  const urls=imports(source,base);
  if(!cache&&urls.length===1&&!cssFaces(source,base).size){
   result=await stylesheetFonts(urls[0],name,wanted,progress);
  }
 }
 if(!result.length){
  await addGroups(css,base,groups,new Set(isURL?[base]:[]),progress);
  if(wanted){
   const key=[...groups.keys()].find(k=>k.toLowerCase()===wanted.toLowerCase());
   if(!key)throw Error('样式表中未找到字体族 '+wanted);
   groups=new Map([[key,groups.get(key)]]);
  }
  if(!groups.size)throw Error('没有找到有效的字体，请提供字体直链、@font-face 或 @import CSS');
  const faces=[...groups.values()].flat();
  const urls=[...new Set(faces.map(f=>f.url))];
  if(cache){
   const blobs=new Map();let cursor=0,bytes=0,done=0,failure=null;
   progress('正在缓存 0 / '+urls.length+' 个分片…');
   // Limit network concurrency and total bytes rather than the glyph shard count.
   await Promise.all(Array.from({length:Math.min(6,urls.length)},async()=>{
    while(!failure&&cursor<urls.length){
     const url=urls[cursor++];
     try{
      const {blob}=await get(url,LIMIT);await format(blob);
      if(failure)return;
      bytes+=blob.size;if(bytes>TOTAL)throw Error('此次缓存超过 150 MB，请改用在线按需加载');
      blobs.set(url,blob);progress('正在缓存 '+(++done)+' / '+urls.length+' 个分片…');
     }catch(e){failure ||= e;}
    }
   }));
   if(failure)throw failure;
   for(const face of faces){face.blob=blobs.get(face.url);delete face.url;}
  }
  result=[...groups].map(([family,faces])=>({id:uuid(),name:groups.size===1&&name?name:family,type:'CSS',source:cache?'在线 · 已缓存':'在线 · 按需加载',created:Date.now(),faces}));
 }
 // Make multi-family imports atomic and retain the existing IndexedDB schema.
 const d=await db();
 await new Promise((resolve,reject)=>{
  const t=d.transaction(STORE,'readwrite');const store=t.objectStore(STORE);
  try{for(const f of result)store.put(f);}catch(e){t.abort();reject(e);}
  t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('字体保存失败'));
 });
 return result;
}
const fontsByDocument=new WeakMap();
const sharedBlobUrls=new WeakMap();
function acquireBlob(blob){
 let ref=sharedBlobUrls.get(blob);
 if(!ref){ref={blob,url:URL.createObjectURL(blob),count:0};sharedBlobUrls.set(blob,ref);}
 ref.count++;
 return ref;
}
function releaseBlob(ref){
 if(--ref.count===0){URL.revokeObjectURL(ref.url);sharedBlobUrls.delete(ref.blob);}
}
function disposeEntry(entry){
 for(const face of entry.faces){try{entry.doc.fonts.delete(face);}catch{}}
 for(const ref of entry.blobRefs)releaseBlob(ref);
 if(entry.stylesheet){releaseStylesheet(entry.stylesheet.url,entry.stylesheet.ref);entry.stylesheet=null;}
}
export async function registerFont(f,doc=document){
 let registered=fontsByDocument.get(doc);
 if(!registered){registered=new Map();fontsByDocument.set(doc,registered);}
 if(registered.has(f.id))return registered.get(f.id).promise;
 const entry={doc,faces:[],blobRefs:[],cancelled:false,stylesheet:null};
 registered.set(f.id,entry);
 entry.promise=(async()=>{
  if(f.stylesheetUrl){
   const url=safeUrl(f.stylesheetUrl),ref=acquireStylesheet(url,doc);
   entry.stylesheet={url,ref};
   await ref.promise;
   return;
  }
  const Face=doc.defaultView?.FontFace||globalThis.FontFace;
  for(const src of f.faces){
   if(entry.cancelled)return;
   // URL-backed faces let the browser request only the glyph ranges it needs.
   const ref=src.blob?acquireBlob(src.blob):null;
   if(ref)entry.blobRefs.push(ref);
   const url=ref?ref.url:safeUrl(src.url);
   const descriptors={};for(const k of ['weight','style','stretch','unicodeRange'])if(src[k])descriptors[k]=src[k];
   const face=new Face(fontFamily(f),'url('+JSON.stringify(url)+')',descriptors);
   doc.fonts.add(face);entry.faces.push(face);
   if(doc===document&&src.blob&&f.faces.length===1)await face.load();
  }
 })().catch(e=>{if(!entry.cancelled){disposeEntry(entry);if(registered.get(f.id)===entry)registered.delete(f.id);}throw e;});
 return entry.promise;
}
export function releaseFonts(keep,doc=document){
 const registered=fontsByDocument.get(doc);
 if(!registered)return;
 for(const [id,entry] of registered)if(!keep.has(id)){entry.cancelled=true;disposeEntry(entry);registered.delete(id);}
 if(!registered.size)fontsByDocument.delete(doc);
}
