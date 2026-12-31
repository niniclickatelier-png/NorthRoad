"""Conservative visibility from the road through the actual triangle survey.

An 8 x 8 group of quads can be rejected if ALL lines from a camera box to
the group pass below the continuous height field at some common fraction t.
A failed proof simply leaves the group in the draw. See mountain-grid.js
for the eye guard and massif.js for the GPU mask compaction.
"""
from pathlib import Path
import gzip
import json
import subprocess
import numpy as np
from skyline import UNITS
from numba import njit, prange

WIDTH, HEIGHT = 3072, 6144
DX, DS = 21600 / WIDTH, 32400 / HEIGHT
STOPS = 324
CELLS = 32

@njit(cache=True)
def bounds(blocks):
    # The fine/coarse stitch folds odd boundary vertices to even indices
    # inside the same 2 x 2 cell. Taking all nine samples, including the
    # unused ones, encloses every triangle, even at the corners of seams.
    low = np.full((HEIGHT//2, WIDTH//2), np.float32(-500.))
    high = np.empty_like(low)
    targets = np.empty((len(blocks), CELLS, 5), np.float32)
    for n, block in enumerate(blocks):
        x, z, pitch = int(block[0]), int(block[1]), int(block[2])
        elev = block[4:].astype(np.float32).reshape((65, 33))/16.-128.
        size = max(2,(2*UNITS)//pitch)
        width = max(1,pitch//UNITS)
        for j in range(0,64,size):
            for i in range(0,32,size):
                a, b = (x+i*pitch)//(2*UNITS), (z+j*pitch)//(2*UNITS)
                cover = elev[j:j+size+1,i:i+size+1]
                low[b:b+width,a:a+width] = cover.min()
                high[b:b+width,a:a+width] = cover.max()
        for m in range(CELLS):
            j, i = m//4*8, m%4*8
            targets[n,m,0] = (x+i*pitch)*DX/UNITS-10800.
            targets[n,m,1] = (x+(i+8)*pitch)*DX/UNITS-10800.
            targets[n,m,2] = (z+j*pitch)*DS/UNITS-8100.
            targets[n,m,3] = (z+(j+8)*pitch)*DS/UNITS-8100.
            targets[n,m,4] = elev[j:j+9,i:i+9].max()
    return low, high, targets

def lower_bound(low):
    # Hierarchical minimum for small conservative rectangle queries.
    grids = [low]
    for i in range(6):
        z,x = grids[-1].shape
        grids.append(grids[-1].reshape(z//2,2,x//2,2).min(axis=(1,3)))
    offsets = np.cumsum([0]+[g.size for g in grids],dtype='i')
    return np.concatenate([g.ravel() for g in grids]), offsets

@njit(inline='always')
def covers(pyramid, starts, x0,x1,s0,s1, top):
    a = int((x0+10800.-.125)/(2.*DX))
    b = int((x1+10800.+.125)/(2.*DX))
    if a<0 or b>=WIDTH//2:return False
    c = int(np.floor((s0+8100.-.125)/(2.*DS)))
    d = int(np.floor((s1+8100.+.125)/(2.*DS)))
    level = 0
    while (b-a>5 or d-c>5) and level<6:
        a,b,c,d,level = a>>1,b>>1,c>>1,d>>1,level+1
    width, height = WIDTH>>(1+level), HEIGHT>>(1+level)
    start = starts[level]
    for j in range(c,d+1):
        idx = start+(j%height)*width
        for i in range(a,b+1):
            if pyramid[idx+i] <= top:return False
    return True

@njit(cache=True,parallel=True)
def masks(eyes, targets, terrain, starts):
    result = np.zeros((len(eyes),len(targets)), np.uint32)
    for r in prange(len(eyes)):
        left,right,_,eye,begin,end = eyes[r]
        centre = (begin+end)*.5
        # The draw can omit whole patches west of -490 m once the
        # offshore layer is fully opaque. Include the maximum eye
        # offset of 90 m and leave one extra metre for rounding.
        sea = end>=21090. and begin<=29120.
        for n in range(len(targets)):
            mid = (targets[n,0,2]+targets[n,-1,3])*.5
            dz = -32400.*np.floor((mid-centre)/32400.+.5)
            # The wrapping copy might change during a shot. Leave both
            # ends alone when its centre is near the wrapping threshold.
            if abs(mid+dz-centre)>15940.:continue
            flags = 0
            for m in range(CELLS):
                x0,x1,s0,s1,top = targets[n,m]
                s0+=dz
                s1+=dz
                width = max(abs(x1-left),abs(x0-right),abs(s1-begin),abs(s0-end))
                if width<320.:continue
                # Bias the first samples towards nearby ridges. The far
                # edge of a test rectangle stays inside the undeformed
                # survey, including the coarsest possible boundary cell.
                steps = min(74, int(width/145.)+6)
                for k in range(1,steps):
                    t = k/steps
                    z0 = begin+(s0-begin)*t
                    z1 = end+(s1-end)*t
                    if max(abs(z1-centre),abs(z0-centre))>12400.:break
                    west = left+(x0-left)*t
                    if sea and min(west,left)<-480.:break
                    if covers(terrain,starts,west,right+(x1-right)*t,
                              z0,z1,eye+(top-eye)*t+1.):
                        flags |= 1<<m
                        break
            result[r,n]=flags
    return result

def camera_bounds(ground):
    boxes=[]
    script=Path(__file__).with_name('camera-volumes.mjs')
    volumes=json.loads(subprocess.check_output(['node',str(script),str(STOPS)]))
    for left,right,high,lo,hi in volumes:
        a,b=int((left+10800.)/(2.*DX)),int((right+10800.)/(2.*DX))
        c,e=int((lo+8100.)/(2.*DS)),int((hi+8100.)/(2.*DS))
        limit = np.max(ground[np.arange(c-1,e+2)%(HEIGHT//2),a-1:b+2])+1.
        boxes.append([left,right,limit,high,lo,hi])
    return np.array(boxes,dtype='<f4')

def build(out):
    blocks=np.fromfile(out/'massif.bin',dtype='<u2').reshape(-1,2149)
    low, high, targets = bounds(blocks)
    assert low.min()>-500.
    eyes=camera_bounds(high)
    print('Sightline volumes',len(eyes),'above ground',np.sum(eyes[:,2]<eyes[:,3]),flush=True)
    pyramid,starts=lower_bound(low)
    # All elevations are fixed throughout a lap. The same continuous
    # lower bound works up to the conservative guards in masks().
    hidden=masks(eyes.astype('d'),targets,pyramid,starts)
    f=out/'sight.bin'
    data=np.array([0x4c574f33,len(blocks),len(eyes),6],'<u4').tobytes()+eyes.tobytes()+hidden.astype('<u4').tobytes()
    f.write_bytes(gzip.compress(data,mtime=0))
    print(f.stat().st_size,'bytes;',round(100*np.unpackbits(hidden.view(np.uint8)).mean(),1),'% hidden',flush=True)
if __name__=='__main__':
    build(Path(__file__).resolve().parents[1]/'public/terrain')
