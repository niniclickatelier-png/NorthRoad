// One stick spans four metres. Use the same test across chunk boundaries
// for placement, the flared terminal and the nearest sight post.
export function barrier(r,side){
  return r.tunnel<.02&&(
    side>0&&r.lake>.61&&r.shore<39||
    side<0&&r.coast>.46&&r.beach<.595||
    !!r.crossing&&r.d>=r.crossing.from-4&&r.d<r.crossing.to+4
  )
}
