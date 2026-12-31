"""Resample the Sassolungo survey for a ridge on the Glacier Pass.
DTM 2.5 m, Provincia Autonoma di Bolzano – Alto Adige, CC0.
https://data.civis.bz.it/it/dataset/modello-digitale-del-terreno-dtm-25m
Source EPSG:25832. The route and its altitude datum are fictional.
"""
import numpy as np
import rasterio
from PIL import Image
from numba import njit, prange
from scipy.ndimage import gaussian_filter, map_coordinates
from sources import DAYLIGHT, ROOT, fetch

URL='https://geoservices9.civis.bz.it/geoserver/ows?service=WCS&version=2.0.1&request=GetCoverage&coverageId=p_bz-Elevation__DigitalTerrainModel-2.5m&format=image/tiff&subset=E(707700,711300)&subset=N(5154100,5158000)'
OUT=ROOT/'public/terrain'
OUT.mkdir(parents=True,exist_ok=True)
RAW=ROOT/'.cache/tyrol/sass.tif'
RAW.parent.mkdir(exist_ok=True,parents=True)
fetch(URL,RAW)
M=1792
res=1.1

def fade(a,b,x):
    f=np.clip((x-a)/(b-a),0,1)
    return f*f*(3-2*f)

@njit(cache=True,parallel=True)
def shade(height,angle=DAYLIGHT['azimuth'],elevation=DAYLIGHT['elevation']):
    """Sunward ray plus 12 azimuths of sky up to 300 m from each site."""
    out=np.zeros((M,M,2),dtype=np.float32)
    solar=np.tan(elevation)
    for i in prange(M):
        for j in range(M):
            if height[i,j]<0:continue
            sky=0.
            for k in range(13):
                t=k*np.pi/6 if k!=12 else -angle
                di,dj=np.sin(t),np.cos(t)
                step=1.5 if k!=12 else 2.75
                horizon=0.
                while step<(244 if k!=12 else 970):
                    ia=i+int(round(step*di))
                    ja=j+int(round(step*dj))
                    if not 0<=ia<M or not 0<=ja<M:break
                    dif=height[ia,ja]-height[i,j]
                    horizon=max(horizon,(dif-1.43)/(.001+step*res))
                    if k==12 and horizon>solar+.143:break
                    step*=1.43 if k!=12 else 1.13
                if k!=12:sky+=1.-horizon/(horizon*horizon+1.)**.5
                else:out[i,j,1]=max(0,min(1,.5+(solar-horizon)*4.37))
            out[i,j,0]=sky/12.
    return out

def terrain():
    # Upper Langkofel, the Five Fingers and Grohmannspitze. Rotate the
    # valley so the eastern face catches the sun from the side of the road.
    x=1000.+res*np.arange(M,dtype='f')[None,:]
    s=14930.+res*np.arange(M,dtype='f')[:,None]
    right=(x.astype("d")-2395)/.69
    along=(s.astype("d")-15990)/.69
    e=709785.-.535*right-.84485*along
    n=5156010.+.84485*right-.535*along
    with rasterio.open(RAW) as src:
        col,row=~src.transform*(e.astype('d'),n.astype('d'))
        z=map_coordinates(src.read(1),[row-.5,col-.5],order=3,mode='nearest')
    shoulder=fade(0,200,x-1000)*fade(0,172,2970-x)*fade(0,238,s-14930)*fade(0,247,16900-s)
    easting=fade(3030,2700,x+178*fade(15800,16600,s))
    # Fade out the edge of the footprint where the source survey ends.
    shoulder*=fade(0,80,col)*fade(1440,1360,col)*fade(1560,1480,row)*fade(0,80,row)
    bed=(z-2085)*.634+96
    # Let the outer apron disappear beneath the valley. Blend the steeper
    # west side into the New Zealand relief, keeping the rim of both peaks.
    h=-83+np.maximum(0,bed+83)*shoulder*easting
    return h.astype('f')


# Very steep faces have few returns in an airborne survey. Keep the
# measured crest, but erode the interpolated faces in three dimensions.
# Deform along the face normal, not along Y, so that a fracture can break
# the silhouette, including on near-vertical rock.
@njit(inline='always')
def field(a,x,y):
    i,j=int(np.floor(x)),int(np.floor(y))
    u,v=x-i,y-j
    u=u*u*(3.-2.*u); v=v*v*(3.-2.*v)
    x0,x1=i&511,(i+1)&511
    y0,y1=j&511,(j+1)&511
    return (a[y0,x0]*(1-u)+a[y0,x1]*u)*(1-v)+(a[y1,x0]*(1-u)+a[y1,x1]*u)*v

@njit(cache=True,parallel=True)
def joints(h,fractal,seed):
    f=np.zeros_like(h)
    for i in prange(M):
        for j in range(M):
            y=h[i,j]
            if y<1:continue
            x=j*res;s=i*res
            # A small dip, interrupted by subvertical cooling joints
            # and two intersecting sets of oblique thrust fractures.
            u=x+.73*s-.31*y
            v=y+.23*x-.136*s
            d=s-.36*x+.12*y
            shift=field(fractal,u*.0048,d*.0083)*33
            q=field(fractal,d*.055,v*.039)*5.
            v+=shift+q*.46
            layer=field(fractal,u*.008,v*.047)
            fault=field(fractal,(u+q-shift)*.048,(v-.43*d)*.012)
            weather=field(fractal,(d+shift*.67)*.023,(v-1.1*u)*.006)
            erode=5.3*np.tanh(4.*layer)+5.1*np.tanh(3.*weather)-6.8*max(0.,1.-9.*abs(fault+.12))
            u+=shift-q*.68
            scale=.011;weight=18.7
            for k in range(7):
                across=field(fractal,u*scale,(d+v*.67)*scale)
                bed=field(fractal,(v+.156*u)*scale*1.8,d*scale*.64)
                ridge=abs(across+.32*bed)
                erode+=weight*(.19-ridge+.28*bed+.47*across)
                scale*=2.14;weight*=.497
                v,d,u=.916*v+.401*d,.916*d-.401*v,.984*u+.19*v
            f[i,j]=erode*seed[i,j]
    return f

def new_surface(h):
    dn,de=np.gradient(gaussian_filter(h,8),res)
    grade=np.hypot(dn,de)
    nx=-de/(grade+.07)
    ns=-dn/(grade+.07)
    f=joints(h,np.random.default_rng(177).uniform(-.5,.5,(512,512)).astype('f'),
             fade(25,265,h)*(.11+.89*fade(.31,1.17,grade)))
    # Let a little of the rock step forward along the massive joints.
    # Keep offsets continuous and small enough not to fold a fissure over
    # the neighbouring face. Bake the same displacements into the mesh.
    dx=.69*nx*f
    ds=.69*ns*f
    hm=h+.61*f
    # Cross the two derivatives in (east, height, -station).
    dz,de=np.gradient(hm,res)
    zs,ze=np.gradient(ds,res)
    xs,xe=np.gradient(dx,res)
    nx=ze*dz-(zs+1)*de
    ny=(1+xe)*(1+zs)-xs*ze
    nz=(1+xe)*dz-de*xs
    length=np.maximum(.001,np.sqrt(nx**2+ny**2+nz**2))
    slope=np.dstack([nx/length,ny/length,nz/length])
    # Store the vertical component explicitly. Reconstructing Y after
    # mip filtering makes vertical ledges face upward and fills them with snow.
    return hm,dx,ds,gaussian_filter(slope,(.54,.54,0))


def bake():
    h=terrain()
    print('Range',h.min(),h.max())
    # Height at 4.4 m, with a 1.1 m surface loaded as two linear maps.
    hm,dx,ds,slope=new_surface(h)
    coarse=lambda v:gaussian_filter(v,.68)[::4,::4]
    mesh=np.dstack([coarse(hm),coarse(dx),coarse(ds)])
    np.rint((mesh+128)*32).astype('<u2').tofile(OUT/'needles.bin')
    gradient=.5+.5*slope
    horizon=shade(hm)
    shadow=np.dstack([horizon,np.full_like(h,.5)])
    Image.fromarray(np.rint(gradient*255).astype('uint8')).save(OUT/'karst.jpg',quality=94,subsampling=0,optimize=True)
    Image.fromarray(np.rint(shadow*255).astype('uint8')).save(OUT/'gorge.jpg',quality=94,subsampling=0,optimize=True)
    nx,ny,nz=slope.transpose(2,0,1)
    preview=(.413*ny+.86*nx+.32*nz)*horizon[:,:,1]+.27*horizon[:,:,0]
    Image.fromarray(np.uint8(np.clip(preview,0,1)*255)[::-1]).save(RAW.parent/'pass.png')

if __name__=='__main__':
    bake()
