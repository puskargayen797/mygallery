/* Local encrypted previews and HEIC decoding. No photo data leaves the browser here. */
(function(){
 const DB="framevault-previews-v1",STORE="previews";
 let dbPromise=null,queue=Promise.resolve(),pending=0,worker=null,workerJob=null,workerChain=Promise.resolve();
 const thumbs=new WeakMap(),loads=new WeakMap(),displays=new WeakMap();
 const config=()=>state.config?JSON.stringify([state.config.owner.toLowerCase(),state.config.repo.toLowerCase(),state.config.branch]):"";
 function db(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   const r=indexedDB.open(DB,1);
   r.onupgradeneeded=()=>{const s=r.result.createObjectStore(STORE,{keyPath:["config","path"]});s.createIndex("config","config")};
   r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();dbPromise=null};resolve(r.result)};
   r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Preview storage is blocked."));
  }).catch(e=>{dbPromise=null;throw e});
  return dbPromise;
 }
 async function transaction(mode,fn){
  const d=await db();return new Promise((resolve,reject)=>{
   const t=d.transaction(STORE,mode),r=fn(t.objectStore(STORE));
   t.oncomplete=()=>resolve(r&&r.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error("Storage cancelled."));
  });
 }
 function isHeic(p){
  return /(?:^|\.)(?:heic|heif|hif)$/i.test(p.name||"")||/^image\/(?:heic|heif)(?:-sequence)?$/i.test(p.type||"");
 }
 function release(p){
  const urls=new Set([p.url,p.thumbUrl,p.displayUrl].filter(Boolean));
  for(const u of urls)try{URL.revokeObjectURL(u)}catch{}
 }
 function status(){
  const el=document.getElementById("fv-preview-status");if(!el)return;
  el.hidden=!pending;el.textContent=pending?"Preparing quick previews - "+pending+" remaining":"";
 }
 function heic(blob,max){
  const job=workerChain.catch(()=>{}).then(async()=>{
   const bytes=await blob.arrayBuffer();
   return new Promise((resolve,reject)=>{
    if(!worker){
     worker=new Worker(new URL("./heic/worker.js",document.baseURI));
     worker.onmessage=e=>{if(workerJob){const j=workerJob;workerJob=null;clearTimeout(j.timer);e.data.error?j.reject(Error(e.data.error)):j.resolve(e.data)}};
     worker.onerror=()=>{if(workerJob){clearTimeout(workerJob.timer);workerJob.reject(Error("HEIC decoder could not start. Check the heic folder."));workerJob=null}worker.terminate();worker=null};
    }
    const timer=setTimeout(()=>{workerJob=null;worker.terminate();worker=null;reject(Error("HEIC decoding timed out."))},120000);
    workerJob={resolve,reject,timer};worker.postMessage({bytes,max},[bytes]);
   });
  }).then(async result=>{
   if(result.blob)return {blob:result.blob,width:result.originalWidth,height:result.originalHeight};
   const raw=document.createElement("canvas");raw.width=result.width;raw.height=result.height;
   raw.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(result.pixels),result.width,result.height),0,0);
   const scale=Math.min(1,result.max/Math.max(result.width,result.height)),canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(result.width*scale));canvas.height=Math.max(1,Math.round(result.height*scale));
   canvas.getContext("2d").drawImage(raw,0,0,canvas.width,canvas.height);
   const blob=await canvasBlob(canvas);return {blob,width:result.originalWidth,height:result.originalHeight};
  });
  workerChain=job;return job;
 }
 function canvasBlob(canvas){
  return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Could not create preview.")),"image/webp",.82));
 }
 async function makeThumb(p){
  if(!p.blob)throw Error("Original file is not loaded.");
  if(isHeic(p))return heic(p.blob,384);
  if(fvKind(p)!=="image")return null;
  let image,cleanup=()=>{};
  try{
   if(typeof createImageBitmap==="function"){
    try{image=await createImageBitmap(p.blob);cleanup=()=>image.close()}catch{}
   }
   if(!image){
    const u=URL.createObjectURL(p.blob);cleanup=()=>URL.revokeObjectURL(u);
    image=new Image();image.src=u;await image.decode();
   }
   const width=image.width||image.naturalWidth,height=image.height||image.naturalHeight;
   if(!width||!height)throw Error("Invalid image dimensions.");
   const scale=Math.min(1,384/Math.max(width,height)),canvas=document.createElement("canvas");
   canvas.width=Math.max(1,Math.round(width*scale));canvas.height=Math.max(1,Math.round(height*scale));
   canvas.getContext("2d").drawImage(image,0,0,canvas.width,canvas.height);
   return {blob:await canvasBlob(canvas),width,height};
  }finally{cleanup()}
 }
 function thumb(p){
  if(p.thumbUrl)return Promise.resolve(p.thumbUrl);
  if(thumbs.has(p))return thumbs.get(p);
  const key=state.key;
  const task=makeThumb(p).then(result=>{
   if(state.key!==key)throw Error("Vault locked.");
   if(!result)return "";
   p.width=result.width;p.height=result.height;p.thumbBlob=result.blob;
   p.thumbUrl=URL.createObjectURL(result.blob);return p.thumbUrl;
  }).finally(()=>thumbs.delete(p));
  thumbs.set(p,task);return task;
 }
 function remember(key,p){
  if(!key||!p.blob||p.previewOnly)return Promise.resolve();
  const cfg=config();pending++;status();
  const task=queue.catch(()=>{}).then(async()=>{
   if(state.key!==key||config()!==cfg)return;
   let thumbnail="";
   if(isHeic(p)||fvKind(p)==="image"){
    await thumb(p);
    if(!p.thumbBlob&&p.thumbUrl){const r=await fetch(p.thumbUrl);p.thumbBlob=await r.blob()}
    if(!p.thumbBlob)return;
    thumbnail=b64(new Uint8Array(await p.thumbBlob.arrayBuffer()));
   }
   if(state.key!==key||!state.photos.some(x=>x.path===p.path&&x.sha===p.sha))return;
   const meta={version:1,name:p.name,type:p.type||"",date:p.date,album:p.album||"",size:p.blob.size,
    width:p.width||0,height:p.height||0,thumbType:p.thumbBlob?.type||"image/webp",thumbnail};
   const plain=enc.encode(JSON.stringify(meta));let cipher;
   try{cipher=await seal(key,plain)}finally{plain.fill(0)}
   if(state.key!==key)return;
   await transaction("readwrite",s=>s.put({config:cfg,path:p.path,sha:p.sha,cipher}));
  }).catch(()=>{}).finally(()=>{pending--;status()});
  queue=task;return task;
 }
 async function restore(key){
  const cfg=config();if(!cfg)return [];
  let rows;try{rows=await transaction("readonly",s=>s.index("config").getAll(cfg))}catch{return []}
  const result=[];let cursor=0;
  await Promise.all(Array.from({length:Math.min(24,rows.length)},async()=>{
   while(cursor<rows.length){
    const r=rows[cursor++];
    try{
     const m=JSON.parse(dec.decode(await openBytes(key,new Uint8Array(r.cipher))));
     if(m.version!==1||!m.name||!m.date||!/^vault-v1\/[a-f0-9-]+\.bin$/.test(r.path))continue;
     let u="";
     if(m.thumbnail)u=URL.createObjectURL(new Blob([un64(m.thumbnail)],{type:m.thumbType||"image/webp"}));
     result.push({...m,path:r.path,sha:r.sha,url:u,thumbUrl:u,blob:null,previewOnly:true});
    }catch{}
   }
  }));
  return result;
 }
 async function drop(path,cfg=config()){
  if(!cfg)return;try{await transaction("readwrite",s=>s.delete([cfg,path]))}catch{}
 }
 async function prune(entries){
  const cfg=config(),map=new Map(entries.map(x=>[x.path,x.sha]));if(!cfg)return;
  try{
   const d=await db();await new Promise((resolve,reject)=>{
    const t=d.transaction(STORE,"readwrite"),s=t.objectStore(STORE),r=s.index("config").openCursor(IDBKeyRange.only(cfg));
    r.onsuccess=()=>{const c=r.result;if(!c)return;if(map.get(c.value.path)!==c.value.sha)c.delete();c.continue()};
    t.oncomplete=resolve;t.onerror=()=>reject(t.error);
   });
  }catch{}
 }
 async function ensure(p){
  if(!p||!p.previewOnly)return p;
  if(loads.has(p))return loads.get(p);
  const key=state.key;
  const task=(async()=>{
   if(!key)throw Error("Unlock the vault first.");
   let bytes=null,cache=null,cacheUrl=location.origin+"/.framevault-encrypted-cache/"+encodeURIComponent(p.sha);
   try{if(typeof caches!=="undefined"){cache=await caches.open("framevault-encrypted-photos-v1");const hit=await cache.match(cacheUrl);if(hit)bytes=new Uint8Array(await hit.arrayBuffer())}}catch{}
   if(!bytes){
    const r=await window.frameVaultPhotoCache.timed(endpoint("/contents/"+p.path,true),{headers:{Accept:"application/vnd.github.raw+json"}});
    bytes=new Uint8Array(await r.arrayBuffer());
   }
   const full=unpack(await openBytes(key,bytes));
   if(state.key!==key){release(full);throw Error("Vault locked.")}
   if(cache)try{await cache.put(cacheUrl,new Response(bytes))}catch{}
   const old=p.thumbUrl||p.url;
   Object.assign(p,full,{thumbUrl:old,previewOnly:false,size:full.blob.size});
   return p;
  })().finally(()=>loads.delete(p));
  loads.set(p,task);return task;
 }
 async function ensureAll(list){
  let cursor=0,done=0;const key=state.key;
  await Promise.all(Array.from({length:Math.min(3,list.length)},async()=>{
   while(cursor<list.length){if(state.key!==key)throw Error("Vault locked.");await ensure(list[cursor++]);done++}
  }));
  return list;
 }
 async function display(p){
  await ensure(p);
  if(!isHeic(p))return p.url;
  if(p.displayUrl)return p.displayUrl;
  if(displays.has(p))return displays.get(p);
  const key=state.key;
  const job=heic(p.blob,4096).then(result=>{
   if(state.key!==key)throw Error("Vault locked.");
   p.displayUrl=URL.createObjectURL(result.blob);return p.displayUrl;
  }).finally(()=>displays.delete(p));
  displays.set(p,job);return job;
 }
 let observer=null;
 const observed=new WeakMap();
 function observeHeic(img,p,fail){
  if(!("IntersectionObserver" in window)){thumb(p).then(u=>{if(u)img.src=u;else fail()}).catch(fail);return}
  if(!observer)observer=new IntersectionObserver(entries=>{
   for(const entry of entries){
    const data=observed.get(entry.target);
    if(!data)continue;
    if(!entry.target.isConnected){observer.unobserve(entry.target);continue}
    if(!entry.isIntersecting)continue;
    observer.unobserve(entry.target);observed.delete(entry.target);
    thumb(data.p).then(u=>{if(u)entry.target.src=u;else data.fail()}).catch(data.fail);
   }
  },{rootMargin:"250px"});
  observed.set(img,{p,fail});observer.observe(img);
 }
 function tile(p,cover=false){
  if(!isHeic(p)&&fvKind(p)!=="image")return fvBadge(p);
  const img=document.createElement("img");img.alt=cover?"":p.name;img.loading="lazy";img.decoding="async";
  const fail=()=>{if(img.isConnected)img.replaceWith(fvBadge(p,"file"))};
  img.addEventListener("error",fail,{once:true});
  if(p.thumbUrl)img.src=p.thumbUrl;
  else if(!isHeic(p)&&p.url)img.src=p.url;
  else observeHeic(img,p,fail);
  return img;
 }
 async function rebuild(key,list){
  await prune([]);
  for(const p of list)remember(key,p);
 }
 window.fvPreviews={isHeic,release,thumb,remember,restore,drop,prune,ensure,ensureAll,display,tile,rebuild};
})();
