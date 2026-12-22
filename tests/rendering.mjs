import assert from 'node:assert/strict';
import {composeTypography,createTypographyRenderer,fontStack} from '../rendering.js';

const fonts=new Map([['g',{id:'g'}],['body',{id:'body'}],['quote',{id:'quote'}]]);
const stacks=new Map([...fonts].map(([id])=>[id,fontStack('"'+id+'"')]));
const spec={extended:true,regexFirst:false,global:'g',available:new Set(fonts.keys()),fonts,fontStacks:stacks,zones:[
 {id:'body',selector:'.mes_text',font:'body',style:''},
 {id:'quote',selector:'.mes_text q',font:'quote',style:'font-weight:500!important;'},
 {id:'ai',selector:'.mes[is_user="false"] .mes_text',font:'body',style:''},
 {id:'ui',selector:'#extensionsMenu',font:'',style:''},
]};
const ctx={shadow:false,embedded:false,protected:false,inBody:false,zones:new Set()};
const css=composeTypography(spec,ctx,spec.available);
assert.ok(css.includes('--mainFontFamily:"g"'));
assert.ok(css.includes('--wf-font-family:"g"'));
assert.ok(css.includes('svg,svg *')&&css.includes('.iconfont')&&css.includes('.pf-preview'));
assert.ok(css.indexOf(':where(.mes[is_user="false"] .mes_text)')<css.indexOf(':where(.mes_text q)'));
assert.ok(css.includes(':where(:is(.mes_text q) *)'));
assert.ok(css.includes('#purr-font-rank-d'));
const regex=composeTypography({...spec,regexFirst:true},ctx,spec.available);
assert.ok(!regex.includes('--mainFontFamily'));
assert.ok(regex.includes(':not(:where(:is(.mes_text,'));
assert.ok(!regex.includes(':where(:is(.mes_text) *)'));
assert.ok(regex.includes(':where(:is(.mes_text q) *)'));
const shadowCtx={...ctx,shadow:true,embedded:true,inBody:true,zones:new Set(['body'])};
assert.ok(composeTypography(spec,shadowCtx,spec.available).includes(':host{--mainFontFamily:"body"'));
assert.ok(composeTypography(spec,shadowCtx,spec.available).includes(':where(.mes_text q,q)'));
assert.equal(composeTypography({...spec,regexFirst:true},shadowCtx,spec.available),'');
assert.equal(composeTypography(spec,{...ctx,protected:true},spec.available),'');

// Lightweight DOM doubles for lifecycle and document ownership, not a browser renderer.
const observers=new Set();
class Observer{
 constructor(cb){this.cb=cb;observers.add(this);}
 observe(target){this.target=target;}
 disconnect(){observers.delete(this);}
}
function emit(target,addedNodes=[],removedNodes=[]){
 for(const o of [...observers])if(o.target&&(o.target===target||o.target.contains(target)))o.cb([{addedNodes,removedNodes}]);
}
class Node{
 constructor(type,localName,ownerDocument){
  this.nodeType=type;this.localName=localName;this.ownerDocument=ownerDocument;
  this.parentNode=null;this.children=[];this.attributes=new Map();this.listeners=new Map();this.textContent='';this.id='';
 }
 get isConnected(){return this.nodeType===9||this.nodeType===11?!!(this.nodeType===9||this.host?.isConnected):!!this.parentNode?.isConnected;}
 getRootNode(){return this.parentNode?.getRootNode()||this;}
 contains(n){if(n===this)return true;return this.children.some(x=>x.contains(n));}
 append(...children){for(const n of children){n.remove();n.parentNode=this;this.children.push(n);emit(this,[n],[]);}}
 remove(){if(!this.parentNode)return;const old=this.parentNode;old.children=old.children.filter(n=>n!==this);this.parentNode=null;emit(old,[],[this]);}
 setAttribute(k,v){this.attributes.set(k,v);}
 hasAttribute(k){return this.attributes.has(k);}
 addEventListener(k,fn){if(!this.listeners.has(k))this.listeners.set(k,new Set());this.listeners.get(k).add(fn);}
 removeEventListener(k,fn){this.listeners.get(k)?.delete(fn);}
 fire(k,target){for(const f of this.listeners.get(k)||[])f({target,composedPath:()=>[target]});}
 closest(s){
  const own=this.matchesZone||'';
  if(own&&s.split(',').includes(own))return this;
  return this.parentNode?.nodeType===1?this.parentNode.closest(s):null;
 }
}
class Doc extends Node{
 constructor(name){
  super(9,'#document',null);this.name=name;this.fonts=new Set();
  this.defaultView={setTimeout,clearTimeout,setInterval,clearInterval,MutationObserver:Observer,addEventListener(){},removeEventListener(){}};
  this.documentElement=this.createElement('html');this.append(this.documentElement);
  this.head=this.createElement('head');this.body=this.createElement('body');this.documentElement.append(this.head,this.body);
 }
 createElement(name){return new Node(1,name,this);}
 createTreeWalker(root){
  const nodes=[];
  const walk=n=>{for(const c of n.children){if(c.nodeType===1)nodes.push(c);walk(c);}};
  walk(root);let i=0;return {nextNode:()=>nodes[i++]||null};
 }
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const page=new Doc('main'),child=new Doc('frame'),nested=new Doc('nested'),replacement=new Doc('replacement');
const container=page.createElement('div');container.matchesZone='.mes_text';page.body.append(container);
const iframe=page.createElement('iframe');iframe.contentDocument=child;container.append(iframe);
const frame2=child.createElement('iframe');frame2.contentDocument=nested;child.body.append(frame2);
const host=page.createElement('section');page.body.append(host);
const shadow=new Node(11,'#shadow-root',page);shadow.host=host;shadow.mode='open';host.shadowRoot=shadow;
const innerHost=shadow.ownerDocument.createElement('div');shadow.append(innerHost);
const innerShadow=new Node(11,'#shadow-root',page);innerShadow.host=innerHost;innerShadow.mode='open';innerHost.shadowRoot=innerShadow;
const foreign=page.createElement('iframe');Object.defineProperty(foreign,'contentDocument',{get(){throw Error('SecurityError');}});page.body.append(foreign);
const closed=page.createElement('div');page.body.append(closed);
const localRegistry=new Map(),released=[];
let pendingRegister=null;
const renderer=createTypographyRenderer(page,{
 register(f,doc){
  let set=localRegistry.get(doc);if(!set){set=new Set();localRegistry.set(doc,set);}set.add(f.id);
  if(pendingRegister?.doc===doc)return pendingRegister.promise;
  return Promise.resolve();
 },
 release(ids,doc){
  released.push([doc.name,[...ids]]);
  const old=localRegistry.get(doc);
  for(const id of old||[])if(!ids.has(id))old.delete(id);
  if(old&&!old.size)localRegistry.delete(doc);
 }
});
const styles=root=>root.children.filter(n=>n.hasAttribute('data-purr-font-owned'));
const sheet=doc=>styles(doc.head)[0]?.textContent||'';
try{
 renderer.update(spec);await sleep(40);
 assert.ok(sheet(page).includes('--mainFontFamily'));
 assert.ok(sheet(child).includes('--mainFontFamily:"body"'));
 assert.ok(sheet(nested).includes('--mainFontFamily:"body"'));
 assert.equal(styles(shadow).length,1);
 assert.equal(styles(innerShadow).length,1);
 assert.equal(localRegistry.get(child).size,3);
 assert.equal(localRegistry.get(nested).size,3);
 assert.equal(localRegistry.has(page),false); // main document registration owned by UI
 // Dynamic frames and open shadow roots should get styles without a reload.
 const late=new Doc('late'),lateFrame=page.createElement('iframe');
 lateFrame.contentDocument=late;page.body.append(lateFrame);await sleep(30);
 assert.ok(sheet(late).includes('--mainFontFamily:"g"'));
 const lateHost=page.createElement('div');page.body.append(lateHost);await sleep(30);
 const lateShadow=new Node(11,'#shadow-root',page);lateShadow.host=lateHost;lateShadow.mode='open';lateHost.shadowRoot=lateShadow;
 page.fire('pointerdown',lateHost);await sleep(30);assert.equal(styles(lateShadow).length,1);
 // Navigation releases the old document and nested documents, then attaches the new document.
 iframe.contentDocument=replacement;page.fire('load',iframe);await sleep(30);
 assert.equal(sheet(child),'');assert.equal(sheet(nested),'');assert.equal(localRegistry.has(child),false);
 assert.ok(sheet(replacement).includes('--mainFontFamily:"body"'));
 // Protect embedded regular-expression layouts; keep unembedded components active.
 renderer.update({...spec,regexFirst:true});await sleep(30);
 assert.equal(sheet(replacement),'');assert.equal(localRegistry.has(replacement),false);
 assert.ok(sheet(page).includes(':not(:where(:is(.mes_text,'));
 assert.equal(styles(shadow).length,1);
 assert.ok(sheet(late));
 // Disabling cross-root coverage removes style resources in all dependent roots.
 renderer.update({...spec,extended:false});await sleep(30);
 assert.ok(sheet(page));assert.equal(sheet(late),'');assert.equal(styles(shadow).length,0);assert.equal(localRegistry.size,0);
 // Re-enable discovers existing frames again, and cleanup also handles in-flight registration.
 let resolvePending;
 pendingRegister={doc:late,promise:new Promise(r=>{resolvePending=r;})};
 renderer.update(spec);await sleep(30);
 assert.ok(sheet(replacement));
 renderer.clear();resolvePending();await sleep(20);
 assert.equal(sheet(page),'');assert.equal(sheet(late),'');assert.equal(sheet(replacement),'');assert.equal(localRegistry.size,0);assert.equal(observers.size,0);
 console.log('PASS: typography priority, theme variables, icon exclusions, regex-first inheritance, contextual local font, nested documents, open shadows, dynamic discovery, navigation cleanup, cross-origin isolation, toggle and in-flight shutdown.');
}finally{renderer.clear();}
