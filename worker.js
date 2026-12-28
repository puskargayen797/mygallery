/* FrameVault local HEIC decoder worker. */
importScripts("libheif-bundle.js");
let codec=null;
self.onmessage=async e=>{
 let images=[];
 try{
  const {bytes,max}=e.data;
  if(!codec)codec=libheif();
  const decoder=new codec.HeifDecoder();
  images=decoder.decode(new Uint8Array(bytes));
  if(!images||!images.length)throw Error("No image found in HEIC.");
  const image=images.find(x=>x.is_primary())||images[0];
  const width=image.get_width(),height=image.get_height();
  if(!width||!height||width*height>64000000)throw Error("HEIC image exceeds the preview size limit.");
  const data=await new Promise((resolve,reject)=>{
   image.display({data:new Uint8ClampedArray(width*height*4),width,height},d=>d?resolve(d):reject(Error("HEIC decoding failed.")));
  });
  if(typeof OffscreenCanvas!=="undefined"){
   const raw=new OffscreenCanvas(width,height);
   raw.getContext("2d").putImageData(new ImageData(data.data,width,height),0,0);
   const scale=Math.min(1,max/Math.max(width,height)),w=Math.max(1,Math.round(width*scale)),h=Math.max(1,Math.round(height*scale));
   const canvas=new OffscreenCanvas(w,h);canvas.getContext("2d").drawImage(raw,0,0,w,h);
   const blob=await canvas.convertToBlob({type:"image/webp",quality:.86});
   self.postMessage({blob,width,height,originalWidth:width,originalHeight:height});
  }else{
   const pixels=data.data.buffer;
   self.postMessage({pixels,width,height,originalWidth:width,originalHeight:height,max},[pixels]);
  }
 }catch(err){self.postMessage({error:err.message||"HEIC decoding failed."})}
 finally{for(const image of images||[])try{image.free()}catch{}}
};
