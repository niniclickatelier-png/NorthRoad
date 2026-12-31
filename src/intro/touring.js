// Shared decimated shell. Coordinates are in chassis space, in metres.
// The arcade renderer expands each triangle. The other driver keeps the
// indexing and drops the removable roof and the lowered side window.
export function* panels(packed){
  const data=new DataView(packed),decoder=new TextDecoder()
  for(let base=0;base<data.byteLength;){
    const name=decoder.decode(new Uint8Array(packed,base,16)).replace(/\0/g,'')
    const n=data.getUint16(base+16,true),count=data.getUint16(base+18,true)
    const offset=base+20,idx=offset+10*n
    const vertices=new Float32Array(n*3),normals=new Float32Array(n*3)
    for(let j=0;j<n;j++){
      const p=offset+j*10
      for(let k=0;k<3;k++){
        vertices[3*j+k]=data.getInt16(p+k*2,true)/14000
        normals[3*j+k]=data.getInt8(p+6+k)/127
      }
    }
    yield {name,vertices,normals,indices:new Uint16Array(packed,idx,count)}
    base=idx+count*2
  }
}
