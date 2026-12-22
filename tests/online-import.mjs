import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const moduleSource=await readFile(new URL('../fonts.js',import.meta.url),'utf8');
const m=await import('data:text/javascript;base64,'+Buffer.from(moduleSource).toString('base64'));
const root='https://fonts.example/309/main/result.css';
const nested='https://fonts.example/main.css';
globalThis.location={href:'https://tavern.example/'};
const entries=new Map();
globalThis.indexedDB={open(){const req={};queueMicrotask(()=>{req.result={transaction(){
 const t={objectStore(){return {put(f){entries.set(f.id,f);const q={};queueMicrotask(()=>{q.result=f.id;q.onsuccess?.();t.oncomplete?.();});return q;},getAll(){const q={};queueMicrotask(()=>{q.result=[...entries.values()];q.onsuccess?.();t.oncomplete?.();});return q;}}},abort(){t.onabort?.()}};
 return t;}};req.onsuccess();});return req;}};
const faces=new Set();
globalThis.FontFace=class{constructor(family,src,d={}){Object.assign(this,{family,src,...d});} async load(){this.status='loaded';return this;}};
let activeLinks=new Set();
const css=Array.from({length:301},(_,i)=>`@font-face { font-family: "KingHwaOldSong"; src: url("./p${i}.woff2") format("woff2");font-weight: 400;unicode-range: U+${(0x4e00+i).toString(16)}; }`).join('\n');
globalThis.document={fonts:faces,documentElement:{offsetWidth:390},createElement(){return {added:[],remove(){activeLinks.delete(this);for(const f of this.added)faces.delete(f);}}},head:{append(link){
 activeLinks.add(link);queueMicrotask(()=>{if(!activeLinks.has(link))return; if(link.href!==root&&link.href!==nested)return link.onerror?.();link.added=Array.from({length:301},()=>({family:'"KingHwaOldSong"'}));for(const f of link.added)faces.add(f);link.onload?.();});
}}};
let fetches=0,active=0,maxActive=0;
globalThis.fetch=async url=>{
 fetches++;
 if(url===root)return new Response(css,{headers:{'Content-Type':'text/css'}});
 if(url===nested)return new Response('@import url("'+root+'");');
 if(url.includes('.woff2')){
  active++;maxActive=Math.max(maxActive,active);await new Promise(r=>setTimeout(r,1));active--;return new Response(new Uint8Array([119,79,70,50,0,0,0,0]));
 }
 throw Error('bad mock URL '+url);
};
const snippet=`@import url("${root}");\n\nbody {\n font-family: "KingHwaOldSong";\n font-weight: normal;\n}`;
const [online]=await m.onlineFonts(snippet,'京华老宋体');
assert.equal(online.stylesheetFamily,'KingHwaOldSong');assert.equal(online.name,'京华老宋体');assert.equal(fetches,0);assert.equal(online.faces.length,0);assert.equal(activeLinks.size,0);
const [byURL]=await m.onlineFonts(root,'');
assert.equal(byURL.name,'KingHwaOldSong');assert.equal(fetches,0);
const [byImport]=await m.onlineFonts('@import url("'+root+'")','');
assert.equal(byImport.stylesheetFamily,'KingHwaOldSong');
await m.registerFont(online);await m.registerFont(byURL);assert.equal(activeLinks.size,1);assert.equal(m.cssFamily(online),'"KingHwaOldSong"');m.releaseFonts(new Set([byURL.id]));assert.equal(activeLinks.size,1);m.releaseFonts(new Set());assert.equal(activeLinks.size,0);
await assert.rejects(()=>m.onlineFonts(snippet.replace('KingHwaOldSong','Wrong'),'bad'),/未找到字体族/);
const [cached]=await m.onlineFonts(snippet,'离线',true);
assert.equal(cached.faces.length,301);assert.equal(maxActive,6);assert.equal(fetches,302);assert.equal(cached.faces[0].unicodeRange,'U+4e00');assert.equal(cached.faces[0].weight,'400');assert.ok(cached.faces.every(f=>f.blob instanceof Blob&&!f.url));
await m.registerFont(cached);assert.equal(faces.size,301);assert.ok([...faces].every(f=>f.src.startsWith('url("blob:')));m.releaseFonts(new Set());assert.equal(faces.size,0);
const [raw]=await m.onlineFonts(css,'raw');assert.equal(raw.faces.length,301);
const [nestedResult]=await m.onlineFonts('@import url("'+nested+'");body{font-family:KingHwaOldSong,sans-serif;}','nested',true);assert.equal(nestedResult.faces.length,301);
const old={id:'old-1',name:'legacy',faces:[{blob:new Blob([new Uint8Array([119,79,70,50])])}]};assert.equal(m.cssFamily(old),'"PurrFont_old1"');await m.registerFont(old);assert.equal(faces.size,1);m.releaseFonts(new Set());
console.log('PASS: snippet, direct CSS URL, optional semicolon, no eager download, shared stylesheet, family mismatch, 301-fragment caching (6 max concurrency), descriptor preservation, inline CSS, nested imports, legacy font registration, cleanup, stored font records:',(await m.readFonts()).length);
const childFaces=new Set(),childLinks=new Set();
const childDoc={
 fonts:childFaces,defaultView:{FontFace:globalThis.FontFace},documentElement:{offsetWidth:100},
 createElement(){return {added:[],remove(){childLinks.delete(this);for(const f of this.added)childFaces.delete(f);}};},
 head:{append(link){childLinks.add(link);queueMicrotask(()=>{
  if(!childLinks.has(link))return;
  link.added=[{family:'"KingHwaOldSong"'}];childFaces.add(link.added[0]);link.onload?.();
 });}}
};
await m.registerFont(online);await m.registerFont(online,childDoc);
assert.equal(activeLinks.size,1);assert.equal(childLinks.size,1);
m.releaseFonts(new Set(),childDoc);assert.equal(childLinks.size,0);assert.equal(activeLinks.size,1);
m.releaseFonts(new Set());
const shared={id:'shared-font',faces:[{blob:new Blob([new Uint8Array([119,79,70,50])])}]};
await m.registerFont(shared);await m.registerFont(shared,childDoc);
assert.equal([...faces][0].src,[...childFaces][0].src);
m.releaseFonts(new Set());assert.equal(faces.size,0);assert.equal(childFaces.size,1);
m.releaseFonts(new Set(),childDoc);assert.equal(childFaces.size,0);
console.log('PASS: same-origin document font isolation, independent online stylesheets, shared blob URL ownership and cleanup.');
