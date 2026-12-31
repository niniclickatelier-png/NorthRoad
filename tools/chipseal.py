"""Cast a periodic patch of rolled, fractured greywacke into bitumen.
The working surface is 3.584 m square, worn down to a 1.848 m repeat
on the fine road course. R is exposed stone/occlusion,
G and B are the two tangent slopes. No camera lighting baked into R.
"""
from pathlib import Path
import numpy as np
from numba import njit
from scipy.ndimage import gaussian_filter
from PIL import Image

N=2048
MM=1.75
ROOT=Path(__file__).resolve().parents[1]


@njit(cache=True)
def mill(n):
    np.random.seed(618403)
    rand=np.random.random
    heights=np.zeros((n,n),np.float32)
    colour=np.full((n,n),.183,np.float32)
    # Smaller chips settle into the spaces left between the big ones.
    for count,radius,exposure in ((236000,3.39,1.),(469000,2.05,.836),(691000,1.26,.53)):
        for i in range(count):
            cx,cy=n*rand(),n*rand()
            az=rand()*np.pi
            c,s=np.cos(az),np.sin(az)
            a=radius*(.673+rand()*.699)
            b=a*(.45+.56*rand())
            x1,x2,y1,y2=.66+rand()*.53,.68+rand()*.56,.62+rand()*.61,.63+rand()*.58
            # Two fresh fracture surfaces on each chip, no smooth pebbles.
            u,v=rand()-.5,rand()-.5
            m,k,f=.41+rand()*.42,rand()-.5,rand()-.5
            h=(1.19+rand()*.99)*exposure
            albedo=.34+.41*rand()+.19*rand()**4
            bound=int(a*1.36+1)
            for y in range(int(cy)-bound,int(cy)+bound+1):
                for x in range(int(cx)-bound,int(cx)+bound+1):
                    dx,dy=x-cx,y-cy
                    xx=(dx*c+dy*s)/a
                    yy=(dy*c-dx*s)/b
                    edge=max(xx*x1,-xx*x2,yy*y1,-yy*y2,.69*abs(xx+.73*yy),.785*abs(yy-.684*xx))
                    if edge>1.09: continue
                    l=min(1+u*xx+v*yy,1.18+f*yy+k*xx,(1.09-edge)*4.36)
                    plane=exposure*m*(l-.665)-.211*edge
                    z=h+plane+.147*(rand()-.53)
                    row,col=y%n,x%n
                    if z>heights[row,col]:
                        heights[row,col]=z
                        colour[row,col]=albedo*min(1.,.72+.36*l)
    return heights,colour


def bake():
    h,albedo=mill(N)
    def soft(x,sigma):
        return gaussian_filter(x,sigma,mode='wrap')
    rng=np.random.default_rng(6370)
    h=soft(h,.449)+rng.normal(0,.062,h.shape).astype('float32')
    cavity=np.maximum(0,soft(h,1.07)-h)*.57+np.maximum(0,soft(h,4)-h)*.264
    # Expose mineral grains through the thin darker film of binder.
    level=albedo*np.exp(-cavity*.71)*np.clip(.956+rng.normal(0,.178,h.shape),.426,1.59)
    level+=.46*(level-soft(level,1.042))
    level=.5+(level-np.mean(level))*.982
    h=soft(h,.487)
    dx=(np.roll(h,1,axis=1)-np.roll(h,-1,axis=1))*.5
    dy=(np.roll(h,-1,axis=0)-np.roll(h,1,axis=0))*.5
    scale=.5/np.sqrt(1+dx*dx+dy*dy)
    surface=np.stack([level,.5+dx*scale,.5+dy*scale],axis=2)
    print('Height range (mm)',np.percentile(h,[5,95])*MM)
    print('Levels',np.percentile(level,[5,25,50,75,95]),np.std(dx))
    packed=np.clip(np.rint(surface*255.),0,255).astype(np.uint8)
    Image.fromarray(packed).save(ROOT/'public/textures/seal.webp',quality=95,method=5)

if __name__=='__main__':
    bake()
