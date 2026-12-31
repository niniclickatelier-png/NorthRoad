"""Measure depths against the triangle surface used by the lake.

The lower bank is sampled in the tile worker. The opposite bank and
the outwash at the head of the lake are in the survey, which has
variable resolution and collapsed boundary indices. Rasterise that
surface rather than interpolating a different elevation model.
"""
import numpy as np
from numba import njit
from skyline import UNITS
from pathlib import Path
from PIL import Image

# x -450...4950 m, longitudinal 3375...11475 m
X0,Z0=1472,2176
# Quarter-pitch detail around the head of the lake. These are the same
# survey coordinates as the red channel, with a different scale and crop.
DX0,DZ0=1744,3264
W,H=768,1536

@njit(cache=True)
def raster(blocks,x0,z0,resolution):
    out=np.full((H,W),np.float32(-500.))
    fixed=((0,1,2),(2,1,3))
    across=((0,1,3),(2,0,3))
    v=np.empty((4,3),np.float32)
    for block in blocks:
        a,b,pitch,flags=map_int(block)
        x=(a/UNITS-x0)*resolution
        z=(b/UNITS-z0)*resolution
        stride=pitch/UNITS*resolution
        if x>=W or z>=H or x+stride*32<=0 or z+stride*64<=0:continue
        for j in range(64):
            for i in range(32):
                for n in range(4):
                    u=i+n%2
                    w=j+n//2
                    if (w==0 and flags&1) or (w==64 and flags&2):u-=u&1
                    if (u==0 and flags&4) or (u==32 and flags&8):w-=w&1
                    v[n,0]=x+stride*u
                    v[n,1]=z+stride*w
                    v[n,2]=block[4+w*33+u]/16.-128.
                # Match ridgeLines() at full resolution. The folds on
                # neighbouring levels must keep their original diagonal.
                seam=((j==0 and flags&1) or (j==63 and flags&2) or
                      (i==0 and flags&4) or (i==31 and flags&8))
                other=abs(v[0,2]-v[3,2])<abs(v[1,2]-v[2,2])
                triangles=across if other and not seam else fixed
                for a,b,c in triangles:
                    ax,az,ay=v[a]
                    bx,bz,by=v[b]
                    cx,cz,cy=v[c]
                    det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az)
                    if det==0:continue
                    for q in range(max(0,int(min(az,bz,cz))),min(H,int(max(az,bz,cz))+1)):
                        for p in range(max(0,int(min(ax,bx,cx))),min(W,int(max(ax,bx,cx))+1)):
                            e=((p-ax)*(cz-az)-(q-az)*(cx-ax))/det
                            f=((q-az)*(bx-ax)-(p-ax)*(bz-az))/det
                            if min(e,f,1.-e-f)>=-1e-5:
                                out[q,p]=max(out[q,p],ay+e*(by-ay)+f*(cy-ay))
    return out

@njit(inline='always')
def map_int(block):
    return np.int32(block[0]),np.int32(block[1]),np.int32(block[2]),np.int32(block[3])

def build(out):
    blocks=np.fromfile(out/'massif.bin',dtype='<u2').reshape((-1,2149))
    lake=raster(blocks,X0,Z0,1)
    delta=raster(blocks,DX0,DZ0,UNITS)
    if min(lake.min(),delta.min())<-140:raise ValueError('Missing lakebed survey cells')
    def depth(bed):
        return np.sqrt(np.clip((4.1-bed)/40.,0.,1.))
    # A rough, shallow bed aerates the flow. Only the head of the lake
    # carries this extra channel. Keep the dry banks and deep water zero.
    y,x=np.gradient(delta,5.2734375/UNITS,7.03125/UNITS)
    steps=np.clip((np.hypot(x,y)-.045)*2.82,0.,1.)
    foam=steps*np.clip((delta-1.42)*1.35,0.,1.)*np.clip((4.79-delta)*2.,0.,1.)
    data=np.dstack([depth(lake),depth(delta),foam])
    Image.fromarray(np.rint(255*data).astype('uint8')).save(out/'soundings.webp',lossless=True,method=6)
if __name__=='__main__':
    build(Path(__file__).resolve().parents[1]/'public/terrain')
