// Fix all surveyed elevations in the world. Hide the next copy of
// the range in the marine layer and the outer border in the sky.
// The sun and all reflected views use the same centre of visibility.
export const marineVeil=/* wgsl */`
fn marineHaze(p:vec3f,axle:vec3f,chart:f32)->f32{
  let d=fract((chart-axle.z)/32400.)*32400.;
  let farSide=smoothstep(12950.,14700.,abs(p.z-axle.z));
  if(d<18420.||d>31900.||p.x>=2500.){return farSide;}
  let dist=distance(p.xz,axle.xz);
  let reach=smoothstep(1570.,8750.,dist);
  let turn=smoothstep(28800.,30000.,d);
  let sea=smoothstep(18420.,21180.,d)*(1.-smoothstep(29030.+140.*reach,30700.+920.*reach,d));
  let hood=smoothstep(635.+650.*turn,1350.+1020.*turn,dist);
  return max(farSide,sea*(1.-smoothstep(-372.,2500.,p.x))*hood);
}`
