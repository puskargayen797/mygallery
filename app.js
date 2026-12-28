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
