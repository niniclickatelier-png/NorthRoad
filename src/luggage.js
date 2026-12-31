// Measured in metres after fitting the two scans to the roof rack.
// Handles and feet affect the overall bounds. Each leather half has
// its own outline, measured across the straight part of its seam.
export const claret={
  width:.883,height:.173,depth:.596,x:-.006,y:1.37,z:.273,yaw:-.022,
  centre:.028,base:[.417,.25,.011],lip:[.427,.259,.127],lid:[.427,.259,.159]
}
export const honey={
  width:.715,height:.159,depth:.474,x:.041,y:claret.y+.165-.004,z:.312,yaw:.049,
  // Measured bow along the right side of the bottom seam. The case
  // tapers in at the middle and again under the brass corner guards.
  bow:[0,.00476,.00453,.00284,.00163,.00276,.00399,.00381,0],
  centre:-.0116,base:[.349,.216,.012],lip:[.353,.219,.109],lid:[.353,.218,.14]
}
export const ties=[-.256,.253]

// The two cases are slightly skew to each other. Calculate the depth at
// the strap's actual x rather than measuring it from the centre of the car.
export function faceAt(load,x,side,radius){
  return load.z+(load.centre+side*radius-Math.sin(load.yaw)*(x-load.x))/Math.cos(load.yaw)
}
export function strap(x,side){
  const foot=side===1?.664:-.067
  const low=faceAt(claret,x,side,claret.lip[1]+.007)
  const high=faceAt(honey,x,side,honey.lip[1]+.01)
  // Keep tension between the rack, the lower lid and the upper shoulder.
  // A belt that would run through the corner rides up on its bead.
  const start=foot-side*.014
  const shoulder=honey.y+.134
  const ledge=claret.y+.158
  const straight=y=>start+(high-start)*(y-1.385)/(shoulder-1.385)
  const hip=side*Math.max(side*low,side*straight(ledge))
  function line(y){
    const t=y<ledge?(y-1.385)/(ledge-1.385):(y-ledge)/(shoulder-ledge)
    const a=y<ledge?start:hip,b=y<ledge?hip:high
    return a+(b-a)*t+side*.0014*Math.sin(Math.PI*t)
  }
  // The belt wraps under the front and rear crossbars. Both halves
  // meet on the top case with a flat tangent.
  // The near belt lies over the raised tabs of the scanned case.
  // The other crosses the flatter panel next to the tabs.
  const left=x<0
  const end=honey.y+(left?.155:side<0?.158:.151)
  const middle=honey.y+(left?.153:.152)
  const points=[
    [1.358,foot-side*.021],[1.35,foot-side*.016],[1.34,foot-side*.014],
    [1.333,foot],[1.34,foot+side*.013],[1.355,foot+side*.015],
    [1.37,foot+side*.012],[1.378,foot+side*.004],[1.385,start],
    ...[1.416,1.463,1.5,ledge,1.583,1.617,shoulder-.016,shoulder].map(y=>[y,line(y)]),
    [end-.011,high-side*.004],[end-.004,high-side*.01],[end,high-side*.021],
    [end,high-side*.042],
    [honey.y+(left?.1545:side<0?.1598:.154),high-side*.091],
    [middle+.0005,.3+side*.042],[middle,.3]
  ].map(([y,z])=>[x,y,z])
  return {points,line}
}

// Chord controls keep the long edges straight. Catmull-Rom curves on
// four short corner arcs alone would bow away from the leather panels.
export function edging(load,section){
  const [x,z,y]=section
  const points=[]
  const radius=load===claret?.024:.017
  for(const [a,b] of [[-1,-1],[-1,1],[1,1],[1,-1]]){
    points.push([a*(x-radius),y,load.centre+b*(z-radius)])
  }
  const rail=[]
  for(let i=0;i<4;i++){
    const [cx,cy,cz]=points[i]
    for(let k=0;k<=4;k++){
      const t=-Math.PI*(.5+i*.5+k*.125)
      rail.push([cx+radius*Math.cos(t),cy,cz+radius*Math.sin(t)])
    }
    const [nx,,nz]=points[(i+1)%4]
    const bow=i===2&&section===load.base&&load.bow
    const n=bow?bow.length-1:i%2?13:8
    const [sx,,sz]=rail[rail.length-1]
    for(let k=1;k<n;k++)rail.push([sx+(nx-cx)*k/n+(bow?bow[k]:0),y,sz+(nz-cz)*k/n])
  }
  return rail
}
