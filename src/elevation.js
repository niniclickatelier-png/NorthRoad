// A lossless transport for 16-bit survey posts. Neighbouring heights
// (or corresponding axes of the cirque's XYZ triples) usually differ
// in only the low byte. Separate the byte planes before gzip.
export function packPosts(posts,stride){
  const count=posts.length,bytes=new Uint8Array(count*2)
  for(let i=0;i<count;i++){
    const diff=(posts[i]-(i<stride?0:posts[i-stride]))<<16>>16
    const code=(diff<<1)^(diff>>15)
    bytes[i]=code
    bytes[i+count]=code>>>8
  }
  return bytes
}

export function unpackPosts(bytes,stride){
  if(!bytes.length||bytes.length%(stride*2))throw new Error('Incomplete terrain survey.')
  const count=bytes.length/2,posts=new Uint16Array(count)
  for(let i=0;i<count;i++){
    const code=bytes[i]|(bytes[i+count]<<8)
    posts[i]=(i<stride?0:posts[i-stride])+((code>>>1)^-(code&1))
  }
  return posts
}
