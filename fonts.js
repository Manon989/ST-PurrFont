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
export const fontFamily=id=>'PurrFont_'+String(id).replace(/[^a-zA-Z0-9_]/g,'');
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
function stripQuotes(s){return s.trim().replace(/^(['"])(.*)\1$/,'$2');}
function cssFaces(css,base){
 const groups=new Map();
 for(const block of css.replace(/\/\*[\s\S]*?\*\//g,'').matchAll(/@font-face\s*\{([^{}]*)\}/gi)){
  const body=block[1];const prop=k=>body.match(new RegExp('(?:^|;)\\s*'+k+'\\s*:\\s*([^;]+)','i'))?.[1]?.trim();
  const family=stripQuotes(prop('font-family')||'');const src=prop('src')||'';
  const urls=[...src.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]+))\s*\)/gi)].map(m=>m[1]||m[2]||m[3]);
  if(!family||!urls.length)continue;
  let url;try{url=safeUrl(urls[0],base);}catch{continue;}
  const face={url};
  for(const [key,cssKey] of [['weight','font-weight'],['style','font-style'],['stretch','font-stretch'],['unicodeRange','unicode-range']]){
   const val=prop(cssKey);if(val&&val.length<2000)face[key]=val;
  }
  if(!groups.has(family))groups.set(family,[]);groups.get(family).push(face);
 }
 return groups;
}
export async function onlineFonts(input,name,cache=true,progress=()=>{}){
 let source=input.trim(),base=location.href,css='',direct=null;
 if(!source)throw Error('请填写字体链接或 CSS');
 if(/^https?:\/\/\S+$/i.test(source)){
  const url=safeUrl(source);progress('正在检测字体…');
  const result=await get(url,LIMIT);base=result.url;
  try{const type=await format(result.blob);direct={type,blob:result.blob,url:base};}catch{if(result.blob.size>2*1024*1024)throw Error('字体格式无法识别');css=await result.blob.text();}
 }else{
  const m=source.match(/^\s*@import\s+(?:url\(\s*(['"]?)(https?:\/\/[^'")\s]+)\1\s*\)|(['"])(https?:\/\/[^'"]+)\3)\s*;?\s*$/i);
  if(m){const result=await get(safeUrl(m[2]||m[4]),2*1024*1024);base=result.url;css=await result.blob.text();}
  else css=source;
 }
 if(direct){
  const f={id:uuid(),name:name||decodeURIComponent(new URL(base).pathname.split('/').pop()||'在线字体').replace(/\.[^.]+$/,''),type:direct.type,source:cache?'在线 · 已缓存':'在线',created:Date.now(),faces:[cache?{blob:direct.blob}:{url:direct.url}]};
  await putFont(f);return [f];
 }
 const groups=cssFaces(css,base);
 if(!groups.size)throw Error('没有找到有效的 @font-face；请提供字体直链或字体 CSS');
 const count=[...groups.values()].reduce((a,b)=>a+b.length,0);if(count>240)throw Error('字体分片过多，请缩小字重或字体范围');
 let n=0,bytes=0;const result=[],downloaded=new Map();
 for(const [family,faces] of groups){
  for(const face of faces){
   progress('正在处理字体 '+(++n)+' / '+count);
   if(cache){
    let blob=downloaded.get(face.url);if(!blob){blob=(await get(face.url,LIMIT)).blob;await format(blob);bytes+=blob.size;if(bytes>TOTAL)throw Error('此次缓存超过 150 MB');downloaded.set(face.url,blob);}
    face.blob=blob;delete face.url;
   }
  }
  result.push({id:uuid(),name:groups.size===1&&name?name:family,type:'CSS',source:cache?'在线 · 已缓存':'在线',created:Date.now(),faces});
 }
 for(const f of result)await putFont(f);return result;
}
const registered=new Map();
export async function registerFont(f){
 if(registered.has(f.id))return registered.get(f.id).promise;
 const entry={faces:[],cancelled:false};
 registered.set(f.id,entry);
 entry.promise=(async()=>{
  for(const src of f.faces){
   if(entry.cancelled)return;
   const data=src.blob?await src.blob.arrayBuffer():'url('+JSON.stringify(src.url)+')';
   if(entry.cancelled)return;
   const descriptors={};for(const k of ['weight','style','stretch','unicodeRange'])if(src[k])descriptors[k]=src[k];
   const face=new FontFace(fontFamily(f.id),data,descriptors);
   document.fonts.add(face);entry.faces.push(face);
   if(src.blob)await face.loaded;
  }
 })().catch(e=>{for(const face of entry.faces)document.fonts.delete(face);if(registered.get(f.id)===entry)registered.delete(f.id);throw e;});
 return entry.promise;
}
export function releaseFonts(keep){
 for(const [id,entry] of registered)if(!keep.has(id)){entry.cancelled=true;for(const face of entry.faces)document.fonts.delete(face);registered.delete(id);}
}
