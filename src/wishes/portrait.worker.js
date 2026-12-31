// The loader owns these temporary blob URLs and revokes them when
// each texture arrives. Decode without blocking the driving clock.
self.onmessage=async({data:url})=>{
  let bitmap
  try{
    const blob=await (await fetch(url)).blob()
    bitmap=await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
    self.postMessage({url,bitmap},[bitmap])
  }catch{
    bitmap?.close()
    self.postMessage({url})
  }
}
