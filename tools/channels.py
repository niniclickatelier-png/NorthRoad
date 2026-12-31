"""Follow the fall line on the exposed approach to the icefields.

High-frequency streaks on the scree come from runoff and rockfall. They
diverge on convex aprons, collect in the hollows and cross older channels.
Build the flow field from the finished topography, including the toes of
the landslides. No lighting or camera-dependent features are baked here.
"""
import numpy as np
from numba import njit, prange
from scipy.ndimage import gaussian_filter, map_coordinates
from PIL import Image
from moraine import DX, DS


@njit(inline='always')
def sample(a,u,v):
    j,i=int(u),int(v)
    x,y=u-j,v-i
    p=a[i,j]*(1.-x)+a[i,j+1]*x
    q=a[i+1,j]*(1.-x)+a[i+1,j+1]*x
    return p+(q-p)*y


@njit(parallel=True,cache=True)
def transport(dx,dy,grit,streak):
    """Filter two scales of sediment along curved streamlines."""
    small=np.zeros_like(grit)
    large=np.zeros_like(streak)
    rows,cols=grit.shape
    for i in prange(1,rows-1):
        for j in range(1,cols-1):
            fine=grit[i,j]
            coarse=streak[i,j]
            for sign in (-1.,1.):
                u,v=float(j),float(i)
                for k in range(1,43):
                    distance=sign*(.943+.016*k)
                    x,y=sample(dx,u,v),sample(dy,u,v)
                    u+=distance*x
                    v+=distance*y
                    if u<0 or v<0 or u>=cols-1 or v>=rows-1:break
                    if k<19:fine+=sample(grit,u,v)*(1.-k/19.)
                    coarse+=sample(streak,u,v)*(1.-k/43.)
            small[i,j]=fine
            large[i,j]=coarse
    return small,large


def bake(h,out):
    # Two metres per texel across the lower glacier valley. The lighting
    # shader feathers the border and samples the result only on slopes.
    i,j=np.ogrid[:3072,:2048]
    coords=np.broadcast_arrays((8100.-384.+i*2.+1.)/DS,1536.+(j*2.+1.-2048.)/DX)
    rock=map_coordinates(h,coords,order=1)
    random=np.random.default_rng(662391)
    def grains(radius):
        a=gaussian_filter(random.standard_normal(rock.shape,dtype='f'),radius)
        return a/a.std()
    floor=gaussian_filter(rock,6.51)+grains(13.)*.787+grains(4.81)*.163
    y,x=np.gradient(floor)
    n=np.sqrt(x*x+y*y+.033)
    dx=x/n
    dy=y/n
    a,b=transport(dx,dy,grains(.39),grains(2.09))
    # Emphasise the narrow traces of new slumps within the wider,
    # weathered wash. A few boulder rails pick out the boundaries.
    veins=.68*a/(a.std()+.01)+.87*b/(b.std()+.01)
    rim=.78*(gaussian_filter(veins,1.84)-veins)
    seams=np.exp(-np.square(veins*2.61+.28*rim))
    r=.5+.386*np.tanh(.69*veins+.33*rim-.49*seams)
    rough=gaussian_filter(rock,12.67)-gaussian_filter(rock,1.8)
    g=.5+.446*np.tanh(rough*.071+.25*b/(b.std()+.01)+.21*grains(4.13))
    data=np.stack([r,g,.36*r+.64*g],axis=-1)
    from eastern import outcrop
    outcrop(j*2.+1.-2048.,i*2.+1.-384.,data)
    from terminal import foothills
    foothills(j*2.+1.-2048.,i*2.+1.-384.,data)
    # Separate survey window around the far bank, also two metres
    # per sample. Share the same three-channel texture and sampler.
    from lakeside import surface_map
    shore=surface_map(704.+j*2.+1.,5680.+i[:2048]*2.+1.)
    data=np.concatenate([data,shore])
    Image.fromarray(np.uint8(np.clip(data*255,0,255))).save(
        out/'channels.jpg',quality=89,subsampling=0,optimize=True)
