// Estimate the high-water line at each section from the actual shore.
// Smooth along the coast before projecting surf onto it. A boulder in
// one section must not steer an entire breaker by ninety degrees.
export function shoreline(steps,rows,pitch,offset,bed,signed){
  const n=steps.length
  const beach=new Float32Array(rows+1)
  for(let i=0;i<=rows;i++){
    const base=offset+i*n
    let edge=30
    for(let j=1;j<n&&steps[j]>=-245;j++){
      if(steps[j]>-5)continue
      const a=bed[base+j-1],b=bed[base+j]
      if(a<=0&&b>0)edge=-steps[j-1]+(steps[j-1]-steps[j])*(-a)/(b-a)
    }
    beach[i]=edge
  }
  const extent=Math.ceil(38/pitch)
  for(let i=0;i<=rows;i++){
    let sum=0,weight=0
    for(let j=Math.max(0,i-extent);j<=Math.min(rows,i+extent);j++){
      const w=Math.exp(-.5*((i-j)*pitch/14)**2)
      sum+=w*beach[j];weight+=w
    }
    const shore=sum/weight
    for(let k=0;k<n;k++){
      signed[offset+i*n+k]=-steps[k]-shore
    }
  }
}
