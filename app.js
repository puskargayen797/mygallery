"use strict";
const paths = {
 grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 heart:'<path d="M20.8 8.8c0 4.4-8.8 10.5-8.8 10.5S3.2 13.2 3.2 8.8a4.7 4.7 0 0 1 8.8-2.3 4.7 4.7 0 0 1 8.8 2.3z"/>',
 settings:'<path d="m9 3-.7 2.3-2 .9-2.2-.8-2 3.5 1.8 1.6v2.8l-1.8 1.6 2 3.5 2.2-.8 2 .9L9 21h4l.7-2.5 2-.9 2.2.8 2-3.5-1.8-1.6v-2.8l1.8-1.6-2-3.5-2.2.8-2-.9L13 3z"/><circle cx="11" cy="12" r="3"/>',
 shield:'<path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11z"/><path d="m8 12 3 3 5-6"/>',
 folder:'<path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
 lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
 unlock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.8-1.2m-3.8 9v2"/>',
 upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
 search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/>',
 list:'<path d="M9 6h12M9 12h12M9 18h12M3 6h1m-1 6h1m-1 6h1"/>',
 images:'<rect x="5" y="3" width="16" height="15" rx="2"/><path d="M17 21H4a2 2 0 0 1-2-2V7m4 8 4-4 3 3 3-4 5 6"/><circle cx="10" cy="7.5" r="1.2"/>',
 arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>'
};
function icon(name){return '<svg viewBox="0 0 24 24" aria-hidden="true">'+paths[name]+'</svg>'}
document.querySelectorAll("[data-icon]").forEach(el=>el.innerHTML=icon(el.dataset.icon));
const $=id=>document.getElementById(id);
const state={config:null,token:"",key:null,photos:[],favorites:new Set(),view:"grid",section:"all",selected:null,setup:null};
const configKey="framevault.connection.v1";
const vault="vault-v1";
const enc=new TextEncoder(), dec=new TextDecoder();
function b64(bytes){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s)}
function un64(s){return Uint8Array.from(atob(s.replace(/\s/g,"")),c=>c.charCodeAt(0))}
function random(n){return crypto.getRandomValues(new Uint8Array(n))}
function readConfig(){try{return JSON.parse(localStorage.getItem(configKey))}catch{return null}}
state.config=readConfig();
function favoriteKey(){return "framevault.favorites."+ (state.config?state.config.owner+"/"+state.config.repo+"/"+state.config.branch:"none")}
function loadFavorites(){try{state.favorites=new Set(JSON.parse(localStorage.getItem(favoriteKey())||"[]"))}catch{state.favorites=new Set()}}
loadFavorites();
function toast(msg){$("toast").textContent=msg;$("toast").classList.add("show");clearTimeout(toast.timer);toast.timer=setTimeout(()=>$("toast").classList.remove("show"),3800)}
function showDialog(id){if(!$(id).open)$(id).showModal()}
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>$(b.dataset.close).close()));
function endpoint(path,withRef=false){
 const c=state.config;
 const base="https://api.github.com/repos/"+encodeURIComponent(c.owner)+"/"+encodeURIComponent(c.repo);
 return base+path+(withRef?(path.includes("?")?"&":"?")+"ref="+encodeURIComponent(c.branch):"");
}
async function request(url,opts={}){
 const headers={"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28",...opts.headers};
 if(state.token)headers.Authorization="Bearer "+state.token;
 if(opts.body)headers["Content-Type"]="application/json";
 const response=await fetch(url,{...opts,headers,cache:"no-store"});
 if(!response.ok){
  let message="";try{message=(await response.json()).message||""}catch{}
  const err=new Error(response.status===401?"GitHub token is invalid.":response.status===403?"GitHub denied access or rate limit was reached. Check your token and repository permissions.":response.status===404?"Repository or file not found. Check the connection and token.":message||"GitHub request failed.");
  err.status=response.status;throw err;
 }
 return response;
}
async function content(path){return request(endpoint("/contents/"+path,true),{headers:{Accept:"application/vnd.github.raw+json"}})}
async function put(path,bytes,message){
 return request(endpoint("/contents/"+path),{method:"PUT",body:JSON.stringify({message,branch:state.config.branch,content:b64(bytes)})});
}
async function derive(password,salt,iterations){
 const material=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
async function seal(key,bytes){
 const iv=random(12), data=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,bytes));
 const out=new Uint8Array(12+data.length);out.set(iv);out.set(data,12);return out;
}
async function openBytes(key,bytes){if(bytes.length<28)throw new Error("Invalid encrypted file.");return new Uint8Array(await crypto.subtle.decrypt({name:"AES-GCM",iv:bytes.slice(0,12)},key,bytes.slice(12)))}
function resetUnlock(){
 $("password").value="";$("confirm-password").value="";$("confirm-wrap").hidden=true;
 $("unlock-token").value="";$("unlock-token-wrap").hidden=!!state.token;
 $("unlock-token-help").hidden=!!state.token;
 $("unlock-error").textContent="";$("unlock-submit").textContent="Unlock vault";state.setup=null;
}
function unlockPrompt(){
 if(state.key)return;
 if(!state.config){openSettings(true);return}
 resetUnlock();showDialog("unlock-dialog");
}
let returnToUnlock=false;
function openSettings(fromUnlock=false){
 if(uploading){toast("Wait for the current upload to finish.");return}
 returnToUnlock=fromUnlock;
 const c=state.config||{};
 $("owner").value=c.owner||"";$("repo").value=c.repo||"";$("branch").value=c.branch||"";
 $("token").value="";$("token").placeholder=state.token?"Leave blank to keep current token":"Fine-grained token";
 $("connect-error").textContent="";showDialog("connect-dialog");
}
$("connect-form").addEventListener("submit",async e=>{
 e.preventDefault();const btn=$("connect-submit");btn.disabled=true;$("connect-error").textContent="";
 const owner=$("owner").value.trim(),repo=$("repo").value.trim(),branch=$("branch").value.trim(),entered=$("token").value.trim();
 const oldToken=state.token,oldConfig=state.config;
 try{
  if(!/^[\w.-]+$/.test(owner)||!/^[\w.-]+$/.test(repo))throw new Error("Enter a valid GitHub owner and repository name.");
  const same=oldConfig&&oldConfig.owner.toLowerCase()===owner.toLowerCase()&&oldConfig.repo.toLowerCase()===repo.toLowerCase();
  state.token=entered||(same?oldToken:"");
  const r=await request("https://api.github.com/repos/"+encodeURIComponent(owner)+"/"+encodeURIComponent(repo));
  const data=await r.json(),chosen=branch||data.default_branch;
  if(!chosen)throw new Error("Create an initial branch in the repository first.");
  state.config={owner,repo,branch:chosen};
  await request(endpoint("/branches/"+encodeURIComponent(chosen)));
  if(state.key){const newToken=state.token;lockVault(false);state.token=newToken}
  localStorage.setItem(configKey,JSON.stringify(state.config));loadFavorites();
  $("token").value="";$("connect-dialog").close();toast("Repository connected.");
  if(returnToUnlock){resetUnlock();showDialog("unlock-dialog")}
 }catch(err){state.config=oldConfig;state.token=oldToken;$("connect-error").textContent=err.message}
 finally{btn.disabled=false}
});
$("change-repo").onclick=()=>{$("unlock-dialog").close();openSettings(true)};
$("unlock-dialog").addEventListener("close",resetUnlock);
$("unlock-form").addEventListener("submit",async e=>{
 e.preventDefault();const password=$("password").value,btn=$("unlock-submit");
 $("unlock-error").textContent="";btn.disabled=true;
 try{
  if($("unlock-token").value.trim())state.token=$("unlock-token").value.trim();
  if(!window.isSecureContext||!crypto.subtle)throw new Error("Use HTTPS or localhost to enable encryption.");
  let manifest;
  try{manifest=await (await content(vault+"/manifest.json")).json()}
  catch(err){if(err.status!==404)throw err;manifest=null}
  let key;
  if(!manifest){
   if(!state.setup){
    if(password.length<6)throw new Error("Use at least six characters for the vault password.");
    state.setup={password};$("confirm-wrap").hidden=false;$("confirm-password").focus();
    btn.textContent="Create vault";$("unlock-error").textContent="No vault was found. Confirm this password to create one.";return;
   }
   if(password!==state.setup.password||password!==$("confirm-password").value)throw new Error("Passwords do not match.");
   if(!state.token)throw new Error("A GitHub token with Contents write access is required. Change repository to add one.");
   const salt=random(16),iterations=600000;key=await derive(password,salt,iterations);
   const check=await seal(key,enc.encode("FrameVault verification v1"));
   manifest={version:1,salt:b64(salt),iterations,check:b64(check)};
   await put(vault+"/manifest.json",enc.encode(JSON.stringify(manifest)),"Initialize encrypted photo vault");
  }else{
   if(manifest.version!==1||manifest.iterations!==600000)throw new Error("Unsupported vault format.");
   key=await derive(password,un64(manifest.salt),manifest.iterations);
   let check;try{check=dec.decode(await openBytes(key,un64(manifest.check)))}catch{throw new Error("Incorrect password. Please try again.")}
   if(check!=="FrameVault verification v1")throw new Error("Invalid vault verification.");
  }
  const photos=await loadPhotos(key);
  state.key=key;state.photos=photos;$("unlock-dialog").close();render();toast("Vault unlocked.");
 }catch(err){$("unlock-error").textContent=err.message}
 finally{btn.disabled=false}
});
function unpack(bytes){
 const len=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0);
 if(len>bytes.length-4)throw new Error("Invalid photo metadata.");
 const meta=JSON.parse(dec.decode(bytes.slice(4,4+len)));
 const blob=new Blob([bytes.slice(4+len)],{type:meta.type});
 return {...meta,url:URL.createObjectURL(blob),blob};
}
async function pack(file,album="Camera roll"){
 const meta=enc.encode(JSON.stringify({name:file.name,type:file.type,album,date:new Date(file.lastModified||Date.now()).toISOString()}));
 const data=new Uint8Array(await file.arrayBuffer()),out=new Uint8Array(4+meta.length+data.length);
 new DataView(out.buffer).setUint32(0,meta.length);out.set(meta,4);out.set(data,4+meta.length);return out;
}
async function loadPhotos(key){
 const tree=await (await request(endpoint("/git/trees/"+encodeURIComponent(state.config.branch)+"?recursive=1"))).json();
 if(tree.truncated)throw new Error("Repository tree is too large to list completely.");
 const entries=tree.tree.filter(x=>x.type==="blob"&&/^vault-v1\/[a-f0-9-]+\.bin$/.test(x.path));
 const result=[];let cursor=0;
 try{
  await Promise.all(Array.from({length:Math.min(4,entries.length)},async()=>{
   while(cursor<entries.length){
    const entry=entries[cursor++];
    const bytes=new Uint8Array(await (await content(entry.path)).arrayBuffer());
    const p=unpack(await openBytes(key,bytes));result.push({...p,path:entry.path,sha:entry.sha});
   }
  }));
  return result;
 }catch(err){result.forEach(p=>URL.revokeObjectURL(p.url));throw err}
}
function lockVault(notify=true){
 if(uploading){toast("Wait for the current upload to finish.");return}
 state.key=null;state.photos.forEach(p=>URL.revokeObjectURL(p.url));state.photos=[];state.selected=null;state.token="";
 if($("viewer").open)$("viewer").close();render();if(notify)toast("Vault locked.");
}
function visible(){
 const q=$("search").value.toLowerCase().trim();
 return state.photos.filter(p=>(state.section==="fav"?state.favorites.has(p.path):state.section==="album"?albumOf(p)===currentAlbum:true)&&p.name.toLowerCase().includes(q)).sort((a,b)=>b.date.localeCompare(a.date));
}
function dateLabel(d){return new Date(d).toLocaleDateString(undefined,{year:"numeric",month:"short",day:"numeric"})}
function toggleFavorite(path){
 if(state.favorites.has(path))state.favorites.delete(path);else state.favorites.add(path);
 localStorage.setItem(favoriteKey(),JSON.stringify([...state.favorites]));render();if(state.selected)updateViewer();
}
let currentAlbum="";
function albumOf(p){return p.album||"Camera roll"}
function albums(){
 const groups=new Map();
 for(const p of [...state.photos].sort((a,b)=>b.date.localeCompare(a.date))){
  const name=albumOf(p);if(!groups.has(name))groups.set(name,[]);groups.get(name).push(p);
 }
 return groups;
}
function dateHeading(date){
 const d=new Date(date),now=new Date(),yesterday=new Date();yesterday.setDate(now.getDate()-1);
 if(d.toDateString()===now.toDateString())return "Today";
 if(d.toDateString()===yesterday.toDateString())return "Yesterday";
 return d.toLocaleDateString(undefined,{weekday:"short",month:"long",day:"numeric",...(d.getFullYear()!==now.getFullYear()?{year:"numeric"}:{})});
}
function photoCard(p){
 const card=document.createElement("article");card.className="photo-card";
 const b=document.createElement("button");b.className="open-photo";b.onclick=()=>openViewer(p.path);
 const img=document.createElement("img");img.src=p.url;img.alt=p.name;img.loading="lazy";
 const info=document.createElement("span");info.className="photo-info";
 const name=document.createElement("strong");name.textContent=p.name;
 const date=document.createElement("small");date.textContent=dateLabel(p.date);info.append(name,date);b.append(img,info);
 const f=document.createElement("button");f.className="fav-button"+(state.favorites.has(p.path)?" on":"");f.innerHTML=icon("heart");f.title="Toggle favorite";f.setAttribute("aria-label","Toggle favorite");f.onclick=()=>toggleFavorite(p.path);
 card.append(b,f);return card;
}
function albumCard(name,photos){
 const b=document.createElement("button");b.className="album-card";
 const cover=document.createElement("span");cover.className="album-cover";
 const img=document.createElement("img");img.src=photos[0].url;img.alt="";img.loading="lazy";cover.append(img);
 const caption=document.createElement("span");caption.className="album-caption";
 const title=document.createElement("strong");title.textContent=name;
 const count=document.createElement("small");count.textContent=photos.length+" photo"+(photos.length===1?"":"s");
 caption.append(title,count);b.append(cover,caption);
 b.onclick=()=>{currentAlbum=name;state.section="album";$("search").value="";render()};return b;
}
function render(){
 const open=!!state.key,fav=state.section==="fav",albumList=state.section==="albums",inAlbum=state.section==="album",albumNav=albumList||inAlbum;
 document.body.classList.toggle("vault-open",open);
 $("status").innerHTML="<i></i>"+(open?"Unlocked":"Locked");$("status").classList.toggle("open",open);
 $("top-lock").innerHTML=icon(open?"lock":"unlock");$("top-lock").title=open?"Lock vault":"Unlock vault";$("top-lock").setAttribute("aria-label",$("top-lock").title);
 $("nav-all").classList.toggle("active",!fav&&!albumNav);$("nav-fav").classList.toggle("active",fav);$("nav-albums").classList.toggle("active",albumNav);
 const title=fav?"Favorites":albumList?"Albums":inAlbum?currentAlbum:"Photos";
 $("page-title").textContent=title;$("crumb-current").textContent=title;
 $("page-subtitle").textContent=fav?"Your favorite moments, collected together.":albumList?"Browse your photos by album.":inAlbum?"Photos in this album.":"Your personal photo library, all in one place.";
 $("library-title").textContent=albumList?"Your albums":inAlbum?"Album photos":fav?"Favorite photos":"Photo library";
 $("hero-title").textContent=open?"Your vault is open.":"A home for your memories.";
 $("hero-text").textContent=open?"Add photos to your encrypted collection.":"Unlock your vault to view and add photos, securely stored in your GitHub repository.";
 $("hero-action").innerHTML=icon(open?"upload":"unlock")+(open?"Add photos":"Unlock vault");
 $("album-breadcrumb").hidden=!inAlbum;$("album-crumb").textContent=inAlbum?currentAlbum:"";
 $("grid-view").parentElement.hidden=albumList;
 $("grid-view").classList.toggle("selected",state.view==="grid");$("list-view").classList.toggle("selected",state.view==="list");
 const gallery=$("gallery");gallery.replaceChildren();gallery.className="gallery"+(albumList?" album-grid":state.view==="list"?" list":"");
 let count=0;
 if(albumList){
  const q=$("search").value.trim().toLowerCase();
  for(const [name,photos] of albums()){if(name.toLowerCase().includes(q)){gallery.append(albumCard(name,photos));count++}}
 }else{
  const list=visible(),groups=new Map();count=list.length;
  for(const p of list){const day=new Date(p.date).toDateString();if(!groups.has(day))groups.set(day,[]);groups.get(day).push(p)}
  for(const photos of groups.values()){
   const section=document.createElement("section");section.className="date-group";
   const heading=document.createElement("h3");heading.textContent=dateHeading(photos[0].date);
   const grid=document.createElement("div");grid.className="date-grid";
   photos.forEach(p=>grid.append(photoCard(p)));section.append(heading,grid);gallery.append(section);
  }
 }
 $("empty").hidden=count>0;
 const searching=!!$("search").value.trim();
 $("empty-title").textContent=!open?"Your library is locked":searching?"No matches":albumList?"No albums yet":fav?"No favorites yet":"Your library is ready";
 $("empty-text").textContent=!open?"Unlock your vault to see your saved photos here.":searching?"Try a different search.":albumList?"Upload photos and choose a new album to create one.":fav?"Mark a photo with the heart to see it here.":"Upload your first photos, or drag and drop them anywhere.";
 $("empty-action").hidden=open&&(fav||searching);
 $("empty-action").innerHTML=(open?"Upload photos":"Unlock vault")+icon("arrow");
}

function uploadPrompt(){if(!state.key){unlockPrompt();return}$("files").click()}
$("hero-action").onclick=uploadPrompt;$("upload-top").onclick=uploadPrompt;$("empty-action").onclick=uploadPrompt;
$("top-lock").onclick=()=>state.key?lockVault():unlockPrompt();
$("settings").onclick=()=>openSettings(false);
$("nav-all").onclick=()=>{state.section="all";currentAlbum="";$("search").value="";render()};
$("nav-fav").onclick=()=>{state.section="fav";currentAlbum="";$("search").value="";render()};
$("search").oninput=render;
$("nav-albums").onclick=()=>{state.section="albums";currentAlbum="";$("search").value="";render()};
$("back-albums").onclick=()=>{$("nav-albums").click()};
$("grid-view").onclick=()=>{state.view="grid";render()};
$("list-view").onclick=()=>{state.view="list";render()};
let uploading=false;
let writeAction=null;
function requireWrite(action){
 if(state.token){action();return}
 writeAction=action;$("write-token").value="";$("write-error").textContent="";showDialog("write-dialog");
}
$("write-dialog").addEventListener("close",()=>{$("write-token").value="";writeAction=null});
$("write-form").onsubmit=async e=>{
 e.preventDefault();const token=$("write-token").value.trim();
 if(!token)return;
 state.token=token;
 try{
  await request(endpoint(""));
  const action=writeAction;writeAction=null;$("write-dialog").close();if(action)action();
 }catch(err){state.token="";$("write-error").textContent=err.message}
};
async function uploadFiles(files,album){
 if(!state.key){unlockPrompt();return}
 if(uploading)return;
 if(!state.token){const selected=[...files];requireWrite(()=>uploadFiles(selected,album));return}
 const allowed=new Set(["image/jpeg","image/png","image/webp","image/gif","image/avif","image/bmp"]);
 const valid=[...files].filter(f=>allowed.has(f.type)&&f.size<=20*1024*1024);
 if(valid.length!==files.length)toast("Skipped unsupported images or files larger than 20 MiB.");
 if(!valid.length)return;
 if(!album){chooseAlbum(state.section==="album"?currentAlbum:"Camera roll","upload",chosen=>uploadFiles(valid,chosen),()=>{$("files").value=""});return}
 uploading=true;$("upload-top").disabled=true;let count=0;
 try{
  for(const f of valid){
   toast("Uploading "+(count+1)+" of "+valid.length+"…");
   const path=vault+"/"+crypto.randomUUID()+".bin";
   const bytes=await seal(state.key,await pack(f,album));
   const response=await put(path,bytes,"Add encrypted photo");const data=await response.json();
   const p=unpack(await pack(f,album));state.photos.push({...p,path,sha:data.content.sha});count++;
   render();
  }
  toast(count+" photo"+(count===1?"":"s")+" saved to GitHub.");
 }catch(err){toast(count+" saved. "+err.message)}
 finally{uploading=false;$("upload-top").disabled=false;$("files").value=""}
}
$("files").onchange=e=>uploadFiles(e.target.files);
let dragDepth=0;
document.addEventListener("dragenter",e=>{if(e.dataTransfer.types.includes("Files")){e.preventDefault();dragDepth++;document.body.classList.add("dragging")}});
document.addEventListener("dragover",e=>{if(e.dataTransfer.types.includes("Files"))e.preventDefault()});
document.addEventListener("dragleave",e=>{if(e.dataTransfer.types.includes("Files")){dragDepth=Math.max(0,dragDepth-1);if(!dragDepth)document.body.classList.remove("dragging")}});
document.addEventListener("drop",e=>{if(e.dataTransfer.files.length){e.preventDefault();dragDepth=0;document.body.classList.remove("dragging");uploadFiles(e.dataTransfer.files)}});
function openViewer(path){state.selected=path;updateViewer();showDialog("viewer")}
function updateViewer(){
 const p=state.photos.find(p=>p.path===state.selected);if(!p)return;
 $("viewer-name").textContent=p.name;$("viewer-date").textContent=dateLabel(p.date);
 $("viewer-img").src=p.url;$("viewer-img").alt=p.name;
 $("viewer-fav").textContent=state.favorites.has(p.path)?"Remove favorite":"Favorite";
}
function step(delta){const list=visible(),i=list.findIndex(p=>p.path===state.selected);if(list.length&&i>=0){state.selected=list[(i+delta+list.length)%list.length].path;updateViewer()}}
$("prev").onclick=()=>step(-1);$("next").onclick=()=>step(1);
$("viewer").addEventListener("close",()=>{state.selected=null;$("viewer-img").removeAttribute("src")});
document.addEventListener("keydown",e=>{if($("viewer").open){if(e.key==="ArrowLeft")step(-1);if(e.key==="ArrowRight")step(1)}});
$("viewer-fav").onclick=()=>toggleFavorite(state.selected);
$("download").onclick=()=>{const p=state.photos.find(p=>p.path===state.selected);if(!p)return;const a=document.createElement("a");a.href=p.url;a.download=p.name;a.click()};
$("delete").onclick=()=>requireWrite(()=>{$("delete-error").textContent="";showDialog("delete-dialog")});
$("delete-form").onsubmit=async e=>{
 e.preventDefault();const p=state.photos.find(p=>p.path===state.selected);if(!p)return;
 try{
  await request(endpoint("/contents/"+p.path),{method:"DELETE",body:JSON.stringify({message:"Delete encrypted photo",sha:p.sha,branch:state.config.branch})});
  URL.revokeObjectURL(p.url);state.photos=state.photos.filter(x=>x!==p);state.favorites.delete(p.path);
  localStorage.setItem(favoriteKey(),JSON.stringify([...state.favorites]));
  $("delete-dialog").close();$("viewer").close();render();toast("Photo deleted from the current branch.");
 }catch(err){$("delete-error").textContent=err.message}
};
render();
let albumTask=null,albumCancel=null,albumChoices=[];
function chooseAlbum(initial,mode,task,cancel){
 albumTask=task;albumCancel=cancel||null;
 albumChoices=[...new Set(["Camera roll",...albums().keys()])];
 if(initial&&!albumChoices.includes(initial))albumChoices.push(initial);
 const select=$("album-select");select.replaceChildren();
 albumChoices.forEach((name,i)=>{const opt=document.createElement("option");opt.value=String(i);opt.textContent=name;select.append(opt)});
 const opt=document.createElement("option");opt.value="new";opt.textContent="+ New album";select.append(opt);
 select.value=String(Math.max(0,albumChoices.indexOf(initial)));
 $("album-dialog-title").textContent=mode==="move"?"Move to album":"Choose an album";
 $("album-dialog-text").textContent=mode==="move"?"Choose where to keep this photo.":"Choose a collection for these photos, or create a new one.";
 $("album-submit").textContent=mode==="move"?"Save album":"Upload photos";
 $("new-album-name").value="";$("new-album-wrap").hidden=true;$("album-error").textContent="";
 showDialog("album-dialog");
}
$("album-select").onchange=()=>{$("new-album-wrap").hidden=$("album-select").value!=="new";if(!$("new-album-wrap").hidden)$("new-album-name").focus()};
$("album-dialog").addEventListener("close",()=>{if(albumCancel)albumCancel();albumTask=null;albumCancel=null});
$("album-form").onsubmit=e=>{
 e.preventDefault();const val=$("album-select").value;
 const name=val==="new"?$("new-album-name").value.trim():albumChoices[Number(val)];
 if(!name){$("album-error").textContent="Enter an album name.";return}
 const task=albumTask;albumTask=null;albumCancel=null;$("album-dialog").close();if(task)task(name);
};
$("move-album").onclick=()=>requireWrite(()=>{
 const p=state.photos.find(x=>x.path===state.selected);if(!p)return;
 chooseAlbum(albumOf(p),"move",async name=>{
  if(name===albumOf(p))return;
  uploading=true;
  try{
   const file=new File([p.blob],p.name,{type:p.type,lastModified:Date.parse(p.date)});
   const bytes=await seal(state.key,await pack(file,name));
   const response=await request(endpoint("/contents/"+p.path),{method:"PUT",body:JSON.stringify({message:"Organize encrypted photo",branch:state.config.branch,sha:p.sha,content:b64(bytes)})});
   const data=await response.json();p.album=name;p.sha=data.content.sha;if(state.section==="album"&&currentAlbum!==name)$("viewer").close();render();toast("Album updated.");
  }catch(err){toast(err.message)}finally{uploading=false}
 });
});
