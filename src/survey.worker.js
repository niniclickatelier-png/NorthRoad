// Uploading a single 19 megapixel ImageBitmap can block the driving
// thread for several exposures. Decode away from it and transfer at
// most one small, tightly packed strip per request.
let image,context,y=0
self.onmessage=async({data})=>{
  try{
    if(!image){
      image=await createImageBitmap(data,{premultiplyAlpha:'none',colorSpaceConversion:'none'})
      const rows=Math.max(1,Math.floor(524288/image.width))
      context=new OffscreenCanvas(image.width,rows).getContext('2d',{willReadFrequently:true})
    }
    const {width,height}=image
    const rows=Math.min(context.canvas.height,height-y)
    context.drawImage(image,0,y,width,rows,0,0,width,rows)
    const pixels=context.getImageData(0,0,width,rows).data
    self.postMessage({width,height,y,rows,pixels},[pixels.buffer])
    y+=rows
    if(y===height)image.close()
  }catch(error){
    self.postMessage({error:error.message})
  }
}
