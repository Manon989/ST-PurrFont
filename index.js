import {readFonts,putFont,removeFont,localFont,onlineFonts,registerFont,releaseFonts,cssFamily} from './fonts.js';
import {createTypographyRenderer,fontStack} from './rendering.js';

const zones=[
 ['body','聊天正文 / 旁白','.mes_text'],
 ['ai','AI 消息','.mes[is_user="false"] .mes_text'],
 ['user','用户消息','.mes[is_user="true"] .mes_text'],
 ['quote','引号对话','.mes_text q'],
 ['block','引用块','.mes_text blockquote'],
 ['list','列表','.mes_text ul,.mes_text ol'],
 ['table','表格','.mes_text table'],
 ['link','链接','.mes_text a'],
 ['h1','一级标题 H1','.mes_text h1'],
 ['h2','二级标题 H2','.mes_text h2'],
 ['h3','三级标题 H3','.mes_text h3'],
 ['h4','四级标题 H4','.mes_text h4'],
 ['h5','五级标题 H5','.mes_text h5'],
 ['h6','六级标题 H6','.mes_text h6'],
 ['italic','斜体','.mes_text em,.mes_text i'],
 ['bold','粗体','.mes_text strong,.mes_text b'],
 ['strike','删除线','.mes_text del,.mes_text s'],
 ['underline','下划线','.mes_text u'],
 ['inline','行内代码','.mes_text :not(pre)>code'],
 ['code','代码块','.mes_text pre'],
 ['reason','思维链','.mes_reasoning,.mes_reasoning_header_title'],
 ['name','角色与用户名称','.ch_name,.name_text'],
 ['meta','时间 / 楼层 / Token','.timestamp,.mesIDDisplay,.mes_timer,.tokenCounterDisplay'],
 ['system','系统消息','.mes[is_system="true"] .mes_text'],
 ['input','输入框','textarea,input:not([type]),input[type="text"],input[type="search"]'],
 ['ui','菜单与设置','#top-bar,#extensionsMenu,#extensions_settings,#extensions_settings2,#user-settings-block'],
 ['buttons','按钮与选项','button,select,option,.menu_button']
];
const KEY='purrFont.settings.v1';
let config={appearance:'follow',enabled:true,extendedCoverage:true,regexFirst:false,global:'',local:{},styles:{},schemes:[],sample:'初雪那天，我们见面吧。 Aa 123'};
try{const v=JSON.parse(localStorage.getItem(KEY)||'null');if(v&&typeof v==='object')config={...config,...v,local:v.local||{},styles:v.styles||{},schemes:Array.isArray(v.schemes)?v.schemes:[]};}catch{}
let fonts=[],dialog=null,tab='library',query='',sort='new',selectedZone='body',notice='',busy=false,previewObserver=null,previewIds=new Set();
const renderer=createTypographyRenderer(document,{register:registerFont,release:releaseFonts});
const find=id=>fonts.find(f=>f.id===id);
const safeName=f=>f?.name||'跟随全局 / 原美化';
const fontName=id=>safeName(find(id));
const globalName=()=>find(config.global)?.name||'跟随原美化';
const info=(message,kind='info')=>{notice=String(message);if(dialog)updateNotice();globalThis.toastr?.[kind]?.(String(message));};
const persist=()=>{try{localStorage.setItem(KEY,JSON.stringify(config));}catch(e){info('设置保存失败：'+e.message,'error');}};
const activeIds=()=>new Set(config.enabled?[config.global,...Object.values(config.local)].filter(id=>find(id)):[]);
function declarations(z){
 const s=config.styles[z]||{};let out='';
 const num=(v,min,max)=>v!==''&&v!=null&&Number.isFinite(Number(v))?Math.max(min,Math.min(max,Number(v))):null;
 for(const [key,prop,min,max,unit] of [['size','font-size',8,72,'px'],['spacing','letter-spacing',-2,12,'px'],['line','line-height',0.8,4,''],['weight','font-weight',100,900,'']]){
  const v=num(s[key],min,max);if(v!==null)out+=prop+':'+v+unit+'!important;';
 }
 if(/^#[a-f0-9]{6}$/i.test(s.color||''))out+='color:'+s.color+'!important;';
 if(['normal','italic','oblique'].includes(s.slant))out+='font-style:'+s.slant+'!important;';
 return out;
}
let applying=0;
async function apply(){
 const revision=++applying;const ids=activeIds();const keep=new Set([...ids,...previewIds]);
 releaseFonts(keep);
 if(!config.enabled){
  renderer.clear();document.body.removeAttribute('data-purr-font-active');syncEntry();return;
 }
 const good=new Set();
 await Promise.all([...ids].map(async id=>{try{await registerFont(find(id));good.add(id);}catch(e){console.warn('[Purr Font] font failed',id,e);}}));
 if(revision!==applying)return;
 const fields=zones.map(([id,label,selector])=>({id,selector,font:config.local[id]||'',style:declarations(id)}));
 const active=new Map([...good].map(id=>[id,find(id)]).filter(([,f])=>f));
 if(!active.size&&!fields.some(z=>z.style)){
  renderer.clear();document.body.removeAttribute('data-purr-font-active');syncEntry();return;
 }
 document.body.setAttribute('data-purr-font-active','');
 renderer.update({
  extended:config.extendedCoverage!==false,regexFirst:config.regexFirst===true,
  global:config.global,zones:fields,available:new Set(active.keys()),fonts:active,
  fontStacks:new Map([...active].map(([id,f])=>[id,fontStack(cssFamily(f))]))
 });
 syncEntry();
}
function save(){persist();void apply();}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=String(text);return e;}
function btn(text,fn,cls=''){const b=el('button','pf-btn '+cls,text);b.type='button';b.addEventListener('click',fn);return b;}
function row(...items){const d=el('div','pf-row');d.append(...items);return d;}
function group(title,...items){const d=el('section','pf-group');if(title)d.append(el('h3','pf-subtitle',title));d.append(...items);return d;}
function input(placeholder,value='',type='text'){const e=el('input','pf-input');e.type=type;e.placeholder=placeholder;e.value=value;return e;}
function optionSelect(items,value,onChange){const s=el('select','pf-input');for(const [id,name] of items){const o=el('option','',name);o.value=id;s.append(o);}s.value=value;s.addEventListener('change',()=>onChange(s.value));return s;}
function label(text,control){const l=el('label','pf-field');l.append(el('span','',text),control);return l;}
function updateNotice(){const e=dialog?.querySelector('.pf-notice');if(e)e.textContent=notice;}
function status(f){const names=zones.filter(([id])=>config.local[id]===f.id).map(([,n])=>n);return [config.global===f.id?'全局使用中':'',...names].filter(Boolean).join(' · ')||'未启用';}
function refresh(){if(dialog)render();}
function setGlobal(id){config.global=config.global===id?'':id;save();refresh();}
function closePreview(){previewObserver?.disconnect();previewObserver=null;previewIds.clear();releaseFonts(activeIds());}
function closeStudio(){if(!dialog)return;const studio=dialog;dialog=null;localPicker?.cancel?.();closePreview();if(studio.open)studio.close();studio.remove();void apply();}
function palette(d){
 const probe=el('span');probe.style.color=getComputedStyle(document.body).getPropertyValue('--SmartThemeBodyColor').trim()||getComputedStyle(document.body).color;document.body.append(probe);const rgb=getComputedStyle(probe).color.match(/[\d.]+/g)?.map(Number)||[0,0,0];probe.remove();
 const followDark=(rgb[0]*.299+rgb[1]*.587+rgb[2]*.114)>145;
 const apple=config.appearance==='apple';
 const dark=apple?window.matchMedia('(prefers-color-scheme: dark)').matches:followDark;
 d.dataset.pfAppearance=apple?'apple':'follow';
 d.dataset.pfDark=dark?'true':'false';
 d.style.setProperty('--pf-surface',dark?'#1c1c1e':'#f2f2f7');
 d.style.setProperty('--pf-ink',dark?'#f5f5f7':'#1c1c1e');
 d.style.setProperty('--pf-card-solid',dark?'#2c2c2e':'#fff');
}
function appearanceSettings(){
 createModal('插件外观',(panel,d)=>{
  panel.append(el('p','pf-muted','仅调整字体工作室的界面，不改变聊天字体或酒馆美化。'));
  const choices=el('div','pf-appearance-list');
  const items=[['apple','仿苹果','iOS 圆角分组、蓝色强调色，自动适配系统深浅色'],['follow','跟随酒馆主题','继承当前美化的文字、背景及边框配色']];
  function update(){
   for(const item of choices.children){const active=item.dataset.mode===(config.appearance==='apple'?'apple':'follow');item.setAttribute('aria-pressed',String(active));item.querySelector('.pf-theme-check').textContent=active?'✓':'';}
  }
  for(const [mode,title,desc] of items){
   const b=btn('',()=>{config.appearance=mode;persist();document.querySelectorAll('dialog.pf-root,dialog.pf-modal').forEach(palette);update();syncEntry();},'pf-appearance-choice');
   b.dataset.mode=mode;
   const sample=el('span','pf-theme-mini '+(mode==='apple'?'pf-mini-apple':'pf-mini-follow'));sample.append(el('i'),el('i'),el('i'));
   const text=el('span','pf-theme-copy');text.append(el('strong','',title),el('small','pf-muted',desc));
   b.append(sample,text,el('span','pf-theme-check'));choices.append(b);
  }
  panel.append(choices,btn('完成',()=>d.close(),'pf-primary'));update();
 });
}

function renderingSettings(){
 createModal('渲染设置',(p,d)=>{
  const extended=el('input');extended.type='checkbox';extended.checked=config.extendedCoverage!==false;
  const regex=el('input');regex.type='checkbox';regex.checked=config.regexFirst===true;
  extended.onchange=()=>{config.extendedCoverage=extended.checked;save();};
  regex.onchange=()=>{config.regexFirst=regex.checked;save();};
  p.append(
   label('扩展字体覆盖',extended),
   el('small','pf-muted','同时覆盖主页面、可访问的 iframe 和开放式组件。关闭后仅作用于主页面。'),
   label('正则字体优先',regex),
   el('small','pf-muted','让消息内部的状态栏、卡片和正则自带字体优先；普通正文继承设置的字体。你单独指定的引用、粗体等局部区域仍优先。'),
   btn('完成',()=>d.close(),'pf-primary')
  );
  d.addEventListener('close',refresh);
 });
}

function createModal(title,build){
 const d=el('dialog','pf-modal');palette(d);d.setAttribute('aria-label',title);const panel=el('section','pf-modal-panel');panel.append(row(el('h3','pf-title',title),btn('关闭',()=>d.close(),'pf-link')));d.append(panel);document.body.append(d);
 d.addEventListener('close',()=>d.remove(),{once:true});build(panel,d);d.showModal();return d;
}
function ask(message,title='确认操作'){
 return new Promise(resolve=>{let done=false;const d=createModal(title,(panel,modal)=>{panel.append(el('p','',message),row(btn('取消',()=>{done=true;modal.close();resolve(false);}),btn('确定',()=>{done=true;modal.close();resolve(true);},'pf-danger')));});d.addEventListener('close',()=>{if(!done)resolve(false);});});
}
function localEditor(f){
 createModal(f.name,(panel,d)=>{
  panel.append(el('p','pf-muted','勾选要应用的模块；未指定的模块继承全局字体。'));
  const body=el('div','pf-zone-list');
  for(const [id,n] of zones){
   const b=el('input');b.type='checkbox';b.checked=config.local[id]===f.id;
   const line=el('label','pf-zone');line.append(b,el('span','',n),el('small','pf-muted',config.local[id]&&config.local[id]!==f.id?fontName(config.local[id]):''));
   b.onchange=()=>{if(b.checked)config.local[id]=f.id;else if(config.local[id]===f.id)delete config.local[id];save();line.lastChild.textContent='';};body.append(line);
  }
  panel.append(body,row(btn('清除此字体的局部应用',()=>{for(const id in config.local)if(config.local[id]===f.id)delete config.local[id];save();d.close();refresh();},'pf-danger'),btn('完成',()=>{d.close();refresh();},'pf-primary')));
  d.addEventListener('close',refresh);
 });
}
function rename(f){createModal('重命名字体',(p,d)=>{const i=input('字体名称',f.name);p.append(i,btn('保存',async()=>{if(!i.value.trim())return;try{const next={...f,name:i.value.trim()};await putFont(next);fonts=fonts.map(x=>x.id===f.id?next:x);d.close();refresh();}catch(e){info(e.message,'error');}},'pf-primary'));});}
async function deleteFont(f){
 if(!await ask('删除 '+f.name+'？引用此字体的配置将恢复继承。','删除字体'))return;
 try{await removeFont(f.id);fonts=fonts.filter(x=>x.id!==f.id);if(config.global===f.id)config.global='';for(const id in config.local)if(config.local[id]===f.id)delete config.local[id];save();refresh();info('字体已删除','success');}catch(e){info(e.message,'error');}
}
function fontActions(f){createModal(f.name,(p,d)=>{p.append(btn('重命名',()=>{d.close();rename(f);}),btn(f.favorite?'取消收藏':'收藏字体',async()=>{try{const next={...f,favorite:!f.favorite};await putFont(next);fonts=fonts.map(x=>x.id===f.id?next:x);d.close();refresh();}catch(e){info(e.message,'error');}}),btn('停用此字体',()=>{if(config.global===f.id)config.global='';for(const id in config.local)if(config.local[id]===f.id)delete config.local[id];save();d.close();refresh();}),btn('删除字体',()=>{d.close();void deleteFont(f);},'pf-danger'));});}
// ZIP font packs provide a single-file fallback for WebViews with broken multi-file callbacks.
async function* zipFonts(file){
 const MAX_FILE=50*1024*1024,MAX_TOTAL=150*1024*1024;
 if(file.size>MAX_TOTAL)throw Error('ZIP 文件超过 150 MB');
 const data=await file.arrayBuffer(),v=new DataView(data),bytes=new Uint8Array(data);
 const u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
 let e=-1;
 for(let p=data.byteLength-22;p>=Math.max(0,data.byteLength-65557);p--){
  if(u32(p)===0x06054b50&&p+22+u16(p+20)===data.byteLength){e=p;break;}
 }
 if(e<0)throw Error('ZIP 文件格式无效');
 const count=u16(e+10),size=u32(e+12),offset=u32(e+16);
 if(u16(e+4)||u16(e+6)||u16(e+8)!==count||count===65535||offset+size>e)throw Error('不支持分卷或 ZIP64 压缩包');
 if(count>3000)throw Error('ZIP 内文件数量过多');
 let p=offset,total=0,entries=[];
 const decoder=new TextDecoder();
 for(let k=0;k<count;k++){
  if(p+46>offset+size||u32(p)!==0x02014b50)throw Error('ZIP 目录损坏');
  const flags=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),length=u32(p+24);
  const nl=u16(p+28),xl=u16(p+30),cl=u16(p+32),local=u32(p+42),next=p+46+nl+xl+cl;
  if(next>offset+size)throw Error('ZIP 目录越界');
  const path=decoder.decode(bytes.subarray(p+46,p+46+nl)).replace(/\\/g,'/');
  p=next;
  const name=path.split('/').pop();
  if(!name||path.startsWith('__MACOSX/')||name.startsWith('._')||!/\.(ttf|otf|woff2?|ttc)$/i.test(name))continue;
  if(flags&1)throw Error('不支持加密字体压缩包');
  if(![0,8].includes(method))throw Error('不支持该 ZIP 压缩算法');
  if(length>MAX_FILE||(total+=length)>MAX_TOTAL)throw Error('解压字体超过大小限制（单款 50 MB，单包 150 MB）');
  if(local+30>offset||u32(local)!==0x04034b50)throw Error('ZIP 文件头损坏');
  const begin=local+30+u16(local+26)+u16(local+28);
  if(begin+compressed>offset)throw Error('ZIP 文件数据越界');
  entries.push({name,begin,compressed,length,method,crc});
 }
 if(!entries.length)throw Error('ZIP 中没有支持的字体文件');
 const table=Array.from({length:256},(_,n)=>{for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
 for(const entry of entries){
  const {name,begin,compressed,length,method,crc}=entry;
  const packed=bytes.subarray(begin,begin+compressed);
  let chunks=[],n=0,checksum=0xffffffff;
  const append=chunk=>{n+=chunk.byteLength;if(n>length)throw Error('ZIP 解压长度异常：'+name);for(const b of chunk)checksum=table[(checksum^b)&255]^(checksum>>>8);chunks.push(chunk);};
  if(method===0)append(packed);
  else{
   if(typeof DecompressionStream!=='function')throw Error('当前内核不支持 ZIP 解压，请使用不压缩（存储）模式');
   let stream;try{stream=new DecompressionStream('deflate-raw');}catch{throw Error('当前内核不支持 ZIP 解压，请使用不压缩（存储）模式');}
   const reader=new Blob([packed]).stream().pipeThrough(stream).getReader();
   try{for(;;){const {done,value}=await reader.read();if(done)break;append(value);}}catch(e){try{await reader.cancel();}catch{}throw e;}finally{reader.releaseLock();}
  }
  if(n!==length||((checksum^0xffffffff)>>>0)!==crc)throw Error('ZIP 校验失败：'+name);
  yield new File(chunks,name,{type:'application/octet-stream'});
 }
}
let localPicker=null,localPickerGuard=0;
function protectStudio(){return !!localPicker?.active||Date.now()<localPickerGuard;}
function restoreStudio(studio){
 if(dialog===studio&&studio?.isConnected&&!studio.open){
  try{studio.showModal();}catch(e){console.warn('[Purr Font] restore studio',e);}
 }
}
function importLocal(zip=false){
 if(busy)return;
 // Release an older empty picker only when the user deliberately retries.
 localPicker?.cancel?.();
 const studio=dialog;
 const i=el('input');i.type='file';i.multiple=!zip;i.accept=zip?'.zip,application/zip,application/x-zip-compressed':'.ttf,.otf,.woff,.woff2,.ttc';
 i.style.cssText='position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
 i.tabIndex=-1;i.setAttribute('aria-hidden','true');document.body.append(i);
 const token={active:true};localPicker=token;
 let settled=false,departed=false,timer=0;
 const snapshot=()=>Array.from(i.files||[]);
 function onDepart(){departed=true;clearTimeout(timer);}
 function checkReturn(reason){
  if(settled)return;
  const files=snapshot();
  if(files.length){void finish(files);return;}
  clearTimeout(timer);
  // Focus/cancel can precede the native URI callback. Never dispose of the input here.
  timer=setTimeout(()=>{
   if(settled||document.hidden)return;
   const late=snapshot();if(late.length){void finish(late);return;}
   token.active=false;localPickerGuard=Date.now()+900;restoreStudio(studio);
   notice='文件选择器尚未返回文件（'+reason+'）。可重新选择，或使用 ZIP 批量导入。';updateNotice();
  },2500);
 }
 function onReturn(){if(departed&&!document.hidden)checkReturn('返回页面');}
 function onVisibility(){if(document.hidden)onDepart();else onReturn();}
 function cleanup(){
  clearTimeout(timer);
  window.removeEventListener('blur',onDepart);window.removeEventListener('focus',onReturn);
  document.removeEventListener('visibilitychange',onVisibility);
  i.removeEventListener('change',onChange);i.removeEventListener('cancel',onCancel);i.removeEventListener('input',onChange);i.remove();
  if(localPicker===token)localPicker=null;
 }
 async function finish(files,error){
  if(settled)return;settled=true;cleanup();
  if(error){info('无法打开文件选择器：'+error.message,'error');return;}
  if(!files.length)return;
  if(busy){info('已有导入任务，请稍后重试','warning');return;}
  busy=true;localPickerGuard=Date.now()+900;restoreStudio(studio);
  let ok=0;const errors=[];
  async function add(file){
   notice='正在导入：'+file.name+'（已完成 '+ok+' 款）';updateNotice();
   try{fonts.push(await localFont(file));ok++;}catch(e){errors.push(file.name+'：'+(e?.message||String(e)));}
  }
  try{
   for(const file of files){
    if(zip){try{for await(const font of zipFonts(file))await add(font);}catch(e){errors.push(file.name+'：'+(e?.message||String(e)));}}
    else await add(file);
   }
   info('已导入 '+ok+' 款'+(errors.length?'；'+errors.join('；'):''),errors.length?'warning':'success');
  }finally{
   busy=false;localPickerGuard=Date.now()+900;restoreStudio(studio);
   if(dialog===studio&&dialog)refresh();
  }
 }
 token.cancel=()=>{if(!settled){settled=true;cleanup();localPickerGuard=Date.now()+900;}};
 function onChange(){checkReturn('文件回调');}
 function onCancel(){checkReturn('取消回调');}
 i.addEventListener('change',onChange);i.addEventListener('input',onChange);i.addEventListener('cancel',onCancel);
 window.addEventListener('blur',onDepart);window.addEventListener('focus',onReturn);
 document.addEventListener('visibilitychange',onVisibility);
 notice=zip?'请选择一个 ZIP 字体包':'请选择字体文件（支持多选）';updateNotice();
 try{i.click();}catch(e){void finish([],e);}
}
function importOnline(){
 if(busy)return;
 createModal('在线导入',(p,d)=>{
  p.classList.add('pf-online-panel');
  const name=input('选填，自动识别字体名称'),source=el('textarea','pf-input');
  source.placeholder='字体链接，或包含 @import / @font-face 的完整 CSS';source.rows=5;
  let cache=false;
  const mode=el('div','pf-mode-options');mode.setAttribute('role','group');mode.setAttribute('aria-label','加载方式');
  const hint=el('small','pf-muted');
  const online=btn('在线加载',()=>choose(false)),offline=btn('下载并缓存',()=>choose(true));
  function choose(value){
   cache=value;
   for(const [b,on] of [[online,!cache],[offline,cache]]){b.classList.toggle('pf-primary',on);b.setAttribute('aria-pressed',String(on));}
   hint.textContent=cache?'下载全部字体分片供离线使用（需要跨域下载权限）。':'推荐：随文字按需加载分片，不预先下载整个字体。请使用可信的字体 CSS 链接。';
  }
  mode.append(online,offline);choose(false);
  const message=el('p','pf-muted pf-notice');message.setAttribute('role','status');message.setAttribute('aria-live','polite');
  const submit=btn('检测并导入',async()=>{
   if(busy)return;busy=true;
   for(const control of [submit,online,offline,name,source])control.disabled=true;
   try{
    const added=await onlineFonts(source.value,name.value.trim(),cache,s=>message.textContent=s);
    fonts.push(...added);if(d.open)d.close();refresh();info('已导入 '+added.length+' 款字体','success');
   }catch(e){message.textContent='导入失败：'+e.message;info('在线字体导入失败：'+e.message,'error');}
   finally{busy=false;for(const control of [submit,online,offline,name,source])control.disabled=false;}
  },'pf-primary');
  const fields=el('div','pf-online-mode');fields.append(el('span','','加载方式'),mode,hint);
  p.append(label('名称',name),label('链接或 CSS',source),fields,message,submit);
 });
}
function previewFont(node,f){
 if(!previewObserver){previewObserver=new IntersectionObserver(entries=>{for(const item of entries){if(!item.isIntersecting||!item.target.isConnected)continue;const id=item.target.dataset.font;const found=find(id);if(!found)continue;previewObserver?.unobserve(item.target);previewIds.add(id);registerFont(found).then(()=>{if(item.target.isConnected)item.target.style.setProperty('font-family',fontStack(cssFamily(find(id))),'important');}).catch(()=>{if(item.target.isConnected)item.target.textContent='字体加载失败 · '+found.name;});}},{root:dialog.querySelector('.pf-scroll')});}
 node.dataset.font=f.id;previewObserver.observe(node);
}
let multi=false,marked=new Set();
function library(body){
 const search=input('搜索字体名称',query);search.oninput=()=>{query=search.value;drawList();};
 const sorter=optionSelect([['new','最近导入'],['name','名称排序'],['favorite','收藏优先']],sort,v=>{sort=v;drawList();});
 const list=el('div','pf-cards');
 const multiBtn=btn(multi?'退出多选':'多选',()=>{multi=!multi;marked.clear();refresh();},'pf-link');
 const controls=row(btn('本地导入',()=>importLocal(false)),btn('ZIP 导入',()=>importLocal(true)),btn('在线导入',()=>{localPicker?.cancel?.();importOnline();}));controls.classList.add('pf-imports');
 const globalRow=row(el('span','pf-muted','全局字体'),el('strong','',globalName()));globalRow.classList.add('pf-global-summary');
 globalRow.append(btn('渲染设置',renderingSettings,'pf-link'));
 if(find(config.global))globalRow.append(btn('停用',()=>{config.global='';save();refresh();},'pf-link'));
 body.append(globalRow,controls,search,row(sorter,multiBtn));
 if(multi)body.append(row(btn('全选搜索结果',()=>{for(const f of filtered())marked.add(f.id);drawList();}),btn('删除所选',async()=>{if(!marked.size||!await ask('永久删除选中的 '+marked.size+' 款字体？'))return;for(const id of [...marked]){try{await removeFont(id);fonts=fonts.filter(f=>f.id!==id);if(config.global===id)config.global='';for(const z in config.local)if(config.local[z]===id)delete config.local[z];marked.delete(id);}catch(e){info(e.message,'error');}}save();refresh();},'pf-danger')));
 body.append(list);
 function filtered(){return fonts.filter(f=>f.name.toLowerCase().includes(query.toLowerCase())).sort((a,b)=>sort==='name'?a.name.localeCompare(b.name,'zh'):sort==='favorite'?(Number(!!b.favorite)-Number(!!a.favorite)||b.created-a.created):b.created-a.created);}
 function drawList(){
  previewObserver?.disconnect();previewObserver=null;previewIds.clear();releaseFonts(activeIds());
  list.replaceChildren();
  const fs=filtered();if(!fs.length){list.append(el('p','pf-empty',fonts.length?'没有匹配字体':'导入第一款字体，开始自定义排版。'));return;}
  for(const f of fs){
   const card=el('article','pf-font-card');const header=row(el('strong','',f.name),el('small','pf-muted',(f.favorite?'★ · ':'')+f.type+' · '+f.source),btn('⋯',()=>fontActions(f),'pf-link'));
   if(multi){const c=el('input');c.type='checkbox';c.checked=marked.has(f.id);c.onchange=()=>c.checked?marked.add(f.id):marked.delete(f.id);header.prepend(c);}
   const sample=el('div','pf-preview',config.sample);const state=el('small','pf-muted',status(f));
   const actions=row(btn(config.global===f.id?'✓ 已全局启用':'全局启用',()=>setGlobal(f.id),config.global===f.id?'pf-primary':''),btn('局部应用',()=>localEditor(f)));
   card.append(header,sample,state,actions);list.append(card);previewFont(sample,f);
  }
 }
 drawList();
}
function typography(body){
 const zselect=optionSelect(zones.map(([id,n])=>[id,n]),selectedZone,v=>{selectedZone=v;refresh();});
 const fselect=optionSelect([['','继承全局 / 原美化'],...fonts.map(f=>[f.id,f.name])],config.local[selectedZone]||'',v=>{if(v)config.local[selectedZone]=v;else delete config.local[selectedZone];save();refresh();});
 const state=config.styles[selectedZone]||{};
 const p=group('模块排版',label('文字区域',zselect),label('指定字体',fselect));
 for(const [key,title,min,max,step] of [['size','字号 px',8,72,1],['weight','字重',100,900,100],['spacing','字间距 px',-2,12,0.1],['line','行高',0.8,4,0.1]]){
  const i=input('继承原美化',state[key]??'','number');i.min=min;i.max=max;i.step=step;
  i.oninput=()=>{(config.styles[selectedZone]||={})[key]=i.value;save();};
  p.append(label(title,i));
 }
 const color=input('#RRGGBB 或留空',state.color||'');color.onchange=()=>{if(color.value&&!/^#[a-f0-9]{6}$/i.test(color.value)){info('颜色请输入 #RRGGBB','warning');return;}(config.styles[selectedZone]||={}).color=color.value;save();};
 p.append(label('文字颜色',color),label('倾斜',optionSelect([['','跟随原美化'],['normal','正常'],['italic','斜体'],['oblique','倾斜']],state.slant||'',v=>{(config.styles[selectedZone]||={}).slant=v;save();})),btn('重置本区域',()=>{delete config.local[selectedZone];delete config.styles[selectedZone];save();refresh();},'pf-danger'));
 body.append(p);
 const sample=el('div','pf-preview',config.sample);const f=find(config.local[selectedZone]||config.global);if(f){previewIds.add(f.id);registerFont(f).then(()=>sample.style.setProperty('font-family',fontStack(cssFamily(f)),'important')).catch(()=>{});}
 body.append(group('字体预览',sample,el('small','pf-muted','参数即时应用到实际聊天。')));
}
function demoStyle(node,ids){
 const id=[...ids].reverse().map(z=>config.local[z]).find(x=>find(x))||config.global;
 if(config.enabled&&find(id)){
  previewIds.add(id);registerFont(find(id)).then(()=>{if(node.isConnected)node.style.setProperty('font-family',fontStack(cssFamily(find(id))),'important');}).catch(()=>{});
 }
 if(config.enabled)for(const z of ids)for(const part of declarations(z).split(';')){const i=part.indexOf(':');if(i>0)node.style.setProperty(part.slice(0,i),part.slice(i+1).replace('!important',''),'important');}
}
function fullPreview(body){
 const sample=input('自定义正文',config.sample);sample.onchange=()=>{config.sample=sample.value||'初雪那天，我们见面吧。 Aa 123';persist();refresh();};
 const preview=el('section','pf-group pf-demo');
 const add=(tag,text,ids,cls='')=>{const e=el(tag,'pf-preview '+cls,text);preview.append(e);demoStyle(e,ids);return e;};
 add('h1','第一章 · 初雪',['body','h1'],'pf-demo-heading');
 add('p',config.sample,['body']);
 add('q','“今天的雪，好漂亮。”',['body','quote']);
 add('blockquote','冬日的风，总比想象中温柔。',['body','block']);
 add('em','他轻轻笑了笑。',['body','italic']);
 add('strong','我们明天见。',['body','bold']);
 add('pre','Date: 12/25\nWeather: Snow',['body','code']);
 add('code','hello_world()',['body','inline']);
 add('small','顾珞琛 · 02:12 · 128 tokens',['meta']);
 body.append(label('预览文字',sample),preview,el('small','pf-muted','预览展示已设置的字体及模块属性；原美化的布局仍以实际聊天为准。'));
}
function schemes(body){
 body.append(btn('保存当前搭配',()=>createModal('保存搭配',(p,d)=>{const i=input('方案名称');p.append(i,btn('保存',()=>{if(!i.value.trim())return;config.schemes.push({name:i.value.trim(),global:config.global,local:{...config.local},styles:JSON.parse(JSON.stringify(config.styles)),extendedCoverage:config.extendedCoverage!==false,regexFirst:config.regexFirst===true});persist();d.close();refresh();},'pf-primary'));}),'pf-primary'));
 for(const [idx,s] of config.schemes.entries())body.append(group('',row(el('strong','',s.name),btn('应用',()=>{config.global=find(s.global)?s.global:'';config.local=Object.fromEntries(Object.entries(s.local||{}).filter(([,id])=>find(id)));config.styles=JSON.parse(JSON.stringify(s.styles||{}));if(typeof s.extendedCoverage==='boolean')config.extendedCoverage=s.extendedCoverage;if(typeof s.regexFirst==='boolean')config.regexFirst=s.regexFirst;save();refresh();},'pf-primary'),btn('删除',async()=>{if(await ask('删除此搭配方案？')){config.schemes.splice(idx,1);persist();refresh();}},'pf-danger'))));
 if(!config.schemes.length)body.append(el('p','pf-empty','还没有保存的搭配。'));
}
function render(){
 if(!dialog)return;
 closePreview();dialog.replaceChildren();
 const panel=el('section','pf-studio');const top=row(el('h2','pf-title','字体管理'),btn('外观',appearanceSettings,'pf-link'),btn('关闭',closeStudio,'pf-link'));top.classList.add('pf-header');
 const tabs=row(...[['library','字体库'],['type','排版'],['preview','预览'],['schemes','方案']].map(([id,n])=>btn(n,()=>{tab=id;refresh();},tab===id?'pf-primary':'')));tabs.classList.add('pf-tabs');
 const scroll=el('div','pf-scroll');const note=el('p','pf-notice pf-muted',notice);
 const sample=input('自定义预览文字',config.sample);sample.onchange=()=>{config.sample=sample.value||'初雪那天，我们见面吧。 Aa 123';persist();refresh();};
 panel.append(top,tabs,scroll);dialog.append(panel);scroll.append(note);
 if(tab==='library'){scroll.append(label('预览文字',sample));library(scroll);}
 else if(tab==='type')typography(scroll);else if(tab==='preview')fullPreview(scroll);else schemes(scroll);
}
function openStudio(){
 if(dialog)return;dialog=el('dialog','pf-root');palette(dialog);dialog.setAttribute('aria-label','Purr Font 字体管理');document.body.append(dialog);dialog.addEventListener('cancel',e=>{e.preventDefault();if(!protectStudio())closeStudio();});const studio=dialog;studio.addEventListener('close',()=>{if(dialog===studio&&!localPicker&&protectStudio())restoreStudio(studio);});render();dialog.showModal();
}
function syncEntry(){
 const status=document.querySelector('#pf-status');if(status)status.textContent='全局：'+globalName()+' · 局部 '+Object.keys(config.local).length+' 项';
 const appearance=document.querySelector('#pf-appearance');if(appearance)appearance.textContent='插件外观：'+(config.appearance==='apple'?'仿苹果':'跟随酒馆主题');
 const toggle=document.querySelector('#pf-enabled');if(toggle)toggle.checked=config.enabled;
}
const liveEntry=Symbol('purr-font-live');
function getLive(id,host){
 const nodes=[...document.querySelectorAll('#'+id)];
 if(nodes.length===1&&nodes[0][liveEntry]&&host.contains(nodes[0]))return nodes[0];
 for(const n of nodes)n.remove();
 return null;
}
function initEntries(){
 const host=document.getElementById('extensions_settings');
 if(host&&!getLive('pf-settings',host)){
  const box=el('div','extension_settings');box.id='pf-settings';
  const drawer=el('div','inline-drawer');const header=el('div','inline-drawer-toggle inline-drawer-header');header.append(el('b','','Purr Font · 字体管理'),el('div','inline-drawer-icon fa-solid fa-circle-chevron-down down'));
  const content=el('div','inline-drawer-content');
  const toggle=el('input');toggle.type='checkbox';toggle.id='pf-enabled';toggle.onchange=()=>{config.enabled=toggle.checked;save();};
  const state=el('p','');state.id='pf-status';const appearance=btn('',appearanceSettings,'menu_button');appearance.id='pf-appearance';
  content.append(label('启用字体美化',toggle),state,appearance,btn('渲染设置',renderingSettings,'menu_button'),btn('打开字体工作室',openStudio,'menu_button'),el('small','pf-muted','Purr Font · v0.1.9'));
  drawer.append(header,content);box.append(drawer);box[liveEntry]=true;host.prepend(box);
  syncEntry();
 }
 const menu=document.getElementById('extensionsMenu');
 if(menu&&!getLive('pf-menu',menu)){
  const item=el('div','list-group-item flex-container flexGap5 interactable');item.id='pf-menu';item.tabIndex=0;
  item.append(el('i','fa-solid fa-font'),el('span','','字体管理'));item.onclick=openStudio;item[liveEntry]=true;menu.appendChild(item);
 }
}
jQuery(async()=>{
 const ensureEntries=()=>{try{initEntries();}catch(e){console.warn('[Purr Font] entry mount',e);}};
 ensureEntries();
 document.addEventListener('click',e=>{if(e.target instanceof Element&&e.target.closest('#extensions-settings-button,#extensionsMenuButton')){ensureEntries();requestAnimationFrame(ensureEntries);}},true);
 const ctx=globalThis.SillyTavern?.getContext?.();
 const events=ctx?.eventTypes||{};
 for(const key of ['APP_READY','CHAT_CHANGED','MESSAGE_RECEIVED','CHARACTER_MESSAGE_RENDERED','USER_MESSAGE_RENDERED']){
  if(events[key])ctx.eventSource?.on(events[key],()=>{ensureEntries();if(key==='APP_READY'||key==='CHAT_CHANGED')renderer.rescan();});
 }
 if(!document.querySelector('#pf-settings')||!document.querySelector('#pf-menu')){
  const observer=new MutationObserver(()=>{ensureEntries();if(document.querySelector('#pf-settings')&&document.querySelector('#pf-menu'))observer.disconnect();});
  observer.observe(document.body,{childList:true,subtree:true});setTimeout(()=>observer.disconnect(),15000);
 }
 try{fonts=await readFonts();}catch(e){info('字体库读取失败：'+e.message,'error');}
 await apply();
});

