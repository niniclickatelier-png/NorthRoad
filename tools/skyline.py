"""Fit a balanced quadtree to the rock visible from along the road.

Each leaf is a 32x64 cell cluster. Its fine side meets a coarse neighbor
at exactly every other vertex. Positions use integer survey coordinates
so boundaries also meet exactly in the reflection cameras.
"""
import numpy as np
from numba import njit
from scipy.ndimage import maximum_filter
@njit(cache=True)
def visible(h):
    # Move a high viewpoint along the valley and trace the maximum
    # vertical angle along each horizontal ray to locate visible rock.
    cnt=np.zeros((96,96),np.float32)
    ridge=np.zeros_like(cnt)
    count=3500
    for station in range(-8100,24300,320):
        d=station%32400.
        a=min(1.,max(0.,min((d-4600.)/9200.,(23400.-d)/8200.)))
        x0=3150*a*a*(3-2*a)
        b=min(1.,max(0.,min((d-8930.)/5370.,(20700.-d)/5e3)))
        cam=62.+144.*(b*b*(3-2*b))
        for k in range(count):
            angle=k*2*np.pi/count
            dx=np.sin(angle)/7.03125
            dz=np.cos(angle)/5.2734375
            focus=.94+max(0.,1.-abs(angle if angle<3.14 else 6.283-angle)*1.27)*1.7
            reach=136.
            high=-.006
            xi=-1
            while reach<14820.:
                i=int((station+8100.)/5.2734375+dz*reach+.5)%6144
                j=int(1536+x0/7.03125+dx*reach+.5)
                if j<0 or j>=3072:break
                y=h[i,j]
                slope=(y-cam)/reach
                if slope>high:
                    iz=i//64;ix=j//32;xi=ix
                    cnt[iz,ix]+=(slope-high)*focus
                    high=slope
                reach+=max(6.,reach*.00164)
            if xi>=0:
                ridge[iz,xi]+=focus*min(high*4.,1.)
    return cnt,ridge

def splits(score,goal):
    level=np.zeros_like(score,dtype='i')
    for n in range(3):
        stride=8>>n
        section=score.reshape(96//stride,stride,96//stride,stride)
        q=section.sum(axis=(1,3))
        extra=np.repeat(np.repeat(q>goal[n],stride,axis=0),stride,axis=1)
        level+=extra
    for _ in range(2):
        level=np.maximum(level,maximum_filter(level,size=3,mode='wrap')-1)
        for n in range(2,-1,-1):
            stride=8>>n
            largest=level.reshape(96//stride,stride,96//stride,stride).max(axis=(1,3))
            extra=np.repeat(np.repeat(largest>n,stride,axis=0),stride,axis=1)
            level=np.maximum(level,extra*(n+1))
    return level
# Store positions and pitch in quarter-post units. Most ridges still
# need only one sample every 7–56 m. The narrow river mouths and bars
# can locally reach 1.76 m across and 1.32 m along the valley.
UNITS=4

def inset(levels):
    q=UNITS
    level=np.repeat(np.repeat(levels,q,axis=0),q,axis=1)
    s=(np.arange(96*q)[:,None]+.5)*(337.5/q)-8100.
    east=(np.arange(96*q)+.5)*(225./q)-10800.
    u=np.clip((s-4600.)/9200.,0.,1.)
    x=east-3150.*u*u*(3.-2.*u)
    channel=np.abs(x-329.-.247*(s-9900.))
    level[(s>9570.)&(s<10550.)&(channel<243.)]=4
    level[(s>9670.)&(s<10475.)&(channel<127.)]=5
    # Reserve the finer pitch for the rounded terminal moraine, where
    # scrub cuts the skyline at the foot of the glacial basin.
    ridge=(s>6854.)&(s<7481.)&(x>618.)&(x<1105.)
    level[ridge]=4
    crest=7216.+.291*(x-965.)
    level[ridge&(abs(s-crest)<48.)&(x>833.)&(x<995.)]=5
    # Extend parent and neighbour splits to keep the 2:1 edge rule.
    for _ in range(5):
        level=np.maximum(level,maximum_filter(level,size=3,mode='wrap')-1)
        for n in range(4,-1,-1):
            stride=32>>n
            size=96*q//stride
            largest=level.reshape(size,stride,size,stride).max(axis=(1,3))
            refine=np.repeat(np.repeat(largest>n,stride,axis=0),stride,axis=1)
            level=np.maximum(level,refine*(n+1))
    return level

def quadtree(h,out):
    from scipy.ndimage import map_coordinates
    from outwash import refine
    from lakeside import refine as forest_edge
    cnt,ridge=visible(h)
    row=np.arange(96)[:,None]
    score=(1+1.46*((row>16)&(row<65)))*(cnt+ridge*.1)+ridge*.81
    levels=inset(splits(score,[282,780,1730]))
    q=UNITS
    samples=np.rint((h+128.)*16).astype('<u2')
    blocks=[]
    for i,j in np.ndindex(levels.shape):
        level=levels[i,j]
        step=32>>level
        if i%step or j%step:continue
        # Record the edges on which the next shell is one step coarser.
        assert np.all(levels[i:i+step,j:j+step]==level)
        neighbors=[(i-1,j),(i+step,j),(i,j-1),(i,j+step)]
        flags=0
        for bit,(z,x) in enumerate(neighbors):
            d=levels[z%(96*q),x%(96*q)]
            assert abs(d-level)<=1
            if d<level:flags|=1<<bit
        x0,z0=j*32,i*64
        z=(z0+np.arange(65)*step)%(6144*q)
        x=np.minimum(3071*q,x0+np.arange(33)*step)
        # Both sides of an edge must evaluate the same displacement
        # on the shared posts, including the coarser side of a join.
        bank=z[0]<2978*q and z[-1]>2804*q and x[0]<1834*q and x[-1]>1660*q
        if step<q or bank or (z0>3100*q and z0<3630*q and x0>1660*q and x0<2110*q):
            a,b=np.broadcast_arrays(z[:,None]/q,x/q)
            field=map_coordinates(h,(a,b),order=1,mode='nearest')
            fine=refine(field,b*7.03125-10800.,a*5.2734375-8100.)
            fine=forest_edge(fine,b*7.03125-10800.,a*5.2734375-8100.)
            data=np.rint((fine+128.)*16).astype('<u2').ravel()
        else:
            data=samples[z[:,None]//q,x//q].ravel()
        blocks.append(np.concatenate((np.array([x0,z0,step,flags],'<u2'),data)))
    print('Relief clusters:',len(blocks),flush=True)
    np.stack(blocks).tofile(out/'massif.bin')
