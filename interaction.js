/* Viewer and keyboard interactions. */
(function(){
 const previousUpdate=updateViewer;
 function waiting(p){
  const v=$("viewer"),stage=v.querySelector(".viewer-image");
  $("viewer-name").textContent=p.name;$("viewer-date").textContent=dateLabel(p.date);
  let panel=$("fv-file-preview");if(!panel){panel=document.createElement("div");panel.id="fv-file-preview";panel.className="fv-file-preview";stage.append(panel)}
  panel.querySelectorAll("video,audio").forEach(m=>{m.pause();m.removeAttribute("src");m.load()});
  const label=document.createElement("strong");label.textContent="Loading file...";
  panel.replaceChildren(fvBadge(p),label);v.classList.add("fv-other");delete v.dataset.filePath;
  $("viewer-img").removeAttribute("src");
 }
 updateViewer=function(){
  const p=state.photos.find(x=>x.path===state.selected);
  if(!p||!p.previewOnly)return previousUpdate();
  if(fvKind(p)==="image")previousUpdate();else waiting(p);
  const path=p.path;
  fvPreviews.ensure(p).then(()=>{
   if(state.selected===path&&$("viewer").open){delete $("viewer").dataset.filePath;updateViewer()}
  }).catch(err=>{if(state.selected===path){toast(err.message);waiting(p);
   const panel=$("fv-file-preview"),retry=document.createElement("button");retry.textContent="Retry";retry.onclick=()=>updateViewer();panel.append(retry)}});
 };
 let ghost=null,animation=null,serial=0;
 function cleanup(){
  if(animation){animation.cancel();animation=null}
  if(ghost){ghost.remove();ghost=null}
  $("viewer-img").getAnimations().forEach(a=>a.cancel());
 }
 const previousStep=step;
 step=function(delta){
  const viewer=$("viewer"),img=$("viewer-img"),stage=viewer.querySelector(".viewer-image");
  const old=state.selected,can=viewer.open&&img.getAttribute("src")&&!viewer.classList.contains("fv-other")&&!matchMedia("(prefers-reduced-motion: reduce)").matches;
  cleanup();let snapshot=null;
  if(can){
   snapshot=img.cloneNode(false);snapshot.removeAttribute("id");snapshot.className="fv-slide-ghost";
   snapshot.style.pointerEvents="none";stage.append(snapshot);ghost=snapshot;
  }
  previousStep(delta);
  if(!snapshot||state.selected===old||viewer.classList.contains("fv-other")){cleanup();return}
  const token=++serial,dir=delta>0?1:-1;
  const play=()=>{
   if(token!==serial||!viewer.open||ghost!==snapshot||animation)return;
   img.removeEventListener("load",play);
   animation=snapshot.animate([{opacity:1,translate:"0 0"},{opacity:0,translate:(-dir*16)+"% 0"}],{duration:260,easing:"cubic-bezier(.2,.7,.2,1)",fill:"forwards"});
   img.animate([{opacity:0,translate:(dir*18)+"% 0"},{opacity:1,translate:"0 0"}],{duration:280,easing:"cubic-bezier(.2,.7,.2,1)"});
   animation.finished.catch(()=>{}).finally(()=>{snapshot.remove();if(ghost===snapshot){ghost=null;animation=null}});
  };
  img.addEventListener("load",play,{once:true});
  requestAnimationFrame(()=>{if(img.complete&&img.naturalWidth)play()});
  setTimeout(()=>{if(ghost===snapshot&&!animation)play()},900);
 };
 $("viewer").addEventListener("close",()=>{serial++;cleanup()});
})();
