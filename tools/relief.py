"""Bakes the long shot. Reshapes two real glacier valleys around a fictional route.

The binary grid is the geometry, not a photo backdrop. The RGB textures store
high-frequency tangent slopes, visibility and surface masks in linear space.
"""
from pathlib import Path
import numpy as np, rasterio, time
from scipy.ndimage import map_coordinates, gaussian_filter, zoom
from scipy.interpolate import PchipInterpolator
from PIL import Image
from sources import DAYLIGHT, RAW, DEM, ROOT, fetch, relief

OUT=ROOT/'public/terrain'
OUT.mkdir(exist_ok=True,parents=True)
W,H=3072,6144
DX,DS=21600/W,32400/H
def clamp(x):return np.clip(x,0.,1.)
def fade(a,b,x):
    f=clamp((x-a)/(b-a));return f*f*(3-2*f)
def field(points):
    x,y=zip(*points)
    return PchipInterpolator(x,y)
def source():
    ts=['BX15','BX16','BY15','BY16']
    for tile in ts:
        relief(tile)
        fetch(f'https://nz-imagery.s3.ap-southeast-2.amazonaws.com/new-zealand/new-zealand_2025-2026_10m/rgb/2193/{tile}.tiff',DEM/(tile+'-rgb.tiff'))
    elev=np.block([[np.load(DEM/(t+'.npy')) for t in ts[i:i+2]] for i in (0,2)])
    with rasterio.Env():
        surface=np.concatenate([np.concatenate([rasterio.open(DEM/(t+'-rgb.tiff')).read([1,2,3]) for t in ts[i:i+2]],axis=2) for i in (0,2)],axis=1)
    return elev,surface
# s is distance driven in km. The lateral transform gives the village,
# the long glacial valley and the summit a common sight line.
axis=field([(-9,23.9),(-6,22),(-2,20.3),(0,20.55),(2.7,19.71),(5.1,18.68),(7,18.72),(9,19.45),(10.3,20.84),(11.65,21.65),(13,22.6),(15,23.3),(17,24.4),(19.5,24),(22,24),(25,23)])
extent=field([(-9,.44),(-5,.5),(0,.63),(4,.77),(8,.88),(11.6,.93),(16,.78),(20,.56),(25,.52)])
def sample(x,s,dem,rgb):
    north=42000-s*1830
    east=axis(s)*1000+x/extent(s)
    # Where the road must pass to one side of the summit, bias the
    # glacier towards the outer shoulder and keep the summit in place.
    north=np.broadcast_to(north,east.shape)
    grid=np.stack([north,east]).astype('f')
    h=map_coordinates(dem,grid/8-.5,order=1,mode='reflect')
    color=np.stack([map_coordinates(rgb[i],grid/10-.5,order=1,mode='reflect') for i in range(3)],axis=-1).astype('f')/255
    return np.maximum(h,0),color


# Keep the texture coordinates of the original valley, then fill the
# previously planar cut faces with aligned folds, gullies and small talus
# fans. Direction-preserving noise makes channels taper down the incline.
from numba import njit,prange

@njit(inline='always')
def mix(a,b,c):return a+(b-a)*c

@njit(inline='always')
def fractal(field,x,y):
    i=int(np.floor(x));j=int(np.floor(y))
    a=x-i;b=y-j
    a=a*a*(3-2*a);b=b*b*(3-2*b)
    c=mix(field[j%512,i%512],field[j%512,(i+1)%512],a)
    d=mix(field[(j+1)%512,i%512],field[(j+1)%512,(i+1)%512],a)
    return mix(c,d,b)

@njit(parallel=True,cache=True)
def erode(h,limit,field):
    for i in prange(h.shape[0]):
        for j in range(h.shape[1]):
            y=h[i,j]
            if y<2:continue
            f=limit[i,j]
            east=j*7.03125
            north=i*5.27344
            rise=.18+.82*f
            w1=fractal(field,east*.0021,north*.0023)*136.
            w2=fractal(field,east*.005,north*.0038)*46.
            detail=fractal(field,east*.021,north*.021)*9.
            u=east+.22*north+w1-w2
            v=north+.035*east+detail+w2*.62+w1*.379
            s=1/323.
            amp=51.
            deep=0.
            for k in range(7):
                ridge=fractal(field,u*s*.54,v*s)
                gully=.64-abs(ridge)
                deep+=amp*(gully*.73+.31*ridge)
                s*=2.08; amp*=.495
                u,v=u*.93+v*.286,v*.93-u*.286
            base=fractal(field,east*.00115,north*.001065)*71
            a=min((y-2)/345,1)
            h[i,j]+=a*(deep*rise+base*f+detail*.5*rise)
    return h

@njit(parallel=True,cache=True)
def sun_visibility(h,angle=DAYLIGHT['azimuth'],altitude=DAYLIGHT['elevation']):
    # Sample terrain under the highland sun. Encode the horizon slope for
    # direct illumination and a fractional penumbra over distant receivers.
    out=np.empty_like(h)
    dx,dz=np.cos(angle)/DX,-np.sin(angle)/DS
    slope=np.tan(altitude)
    for i in prange(h.shape[0]):
        for j in range(h.shape[1]):
            y=h[i,j];distance=18.;mx=0.
            while distance<10700.:
                x=j+int(round(distance*dx))
                if x>=h.shape[1] or x<0:break
                z=i+int(round(distance*dz))
                hill=h[z%h.shape[0],x]
                mx=max(mx,(hill-y-3.4)/distance)
                if mx>slope+.16:break
                distance*=1.16
            out[i,j]=max(0,min(1,.5+(mx-slope)*6.45))
    return out

def bake():
    dem,rgb=source()
    h=np.empty((H,W),'f')
    limit=np.zeros_like(h)
    masks=np.empty((H,W,3),'f')
    x=((np.arange(W,dtype='f')/W-.5)*21600)[None,:]
    for start in range(0,H,192):
        rows=slice(start,start+192)
        s=((np.arange(start,start+192,dtype='f')/H)*32.4-8.1)[:,None]
        height,color=sample(x,s,dem,rgb)
        if s[-1]>20:
            blend=fade(20.15,24.3,s)
            h2,c2=sample(x,s-32.4,dem,rgb)
            height+=(h2-height)*blend
            color+=(c2-color)*blend[:,:,None]
        # Vertical scale, weather and vegetation. Pull the foreground moraine
        # down so that it doesn't mask the hanging glaciers.
        scale=(.44+.56*fade(-5,0,s))*(1-.73*fade(15,20.7,s))
        center=3150*fade(4.6,13.8,s)*fade(23.4,15.2,s)
        dx=x-center
        h0=height-645
        peak=fade(1540,2450,height)
        scale=scale*(.79+.115*peak)
        gap=fade(3.4,5.4,s)*fade(10.9,9.1,s)
        gapWidth=np.where(dx>0,80+1390*gap,65)
        offset=np.maximum(0,np.abs(dx)-gapWidth)
        coast=fade(19,22.2,s)+fade(-1.3,-2.7,s)
        shore=1-np.where(dx<0,coast,0)
        value=(np.maximum(h0*scale,0)+47)
        # Keep ridges intact. Cut the pass to follow a shallow glacial trough.
        # Nearby uphill walls are a scaled copy of the same rough relief.
        grade=.22+.000215*value+.145*fade(0,800,offset)
        disturbance=1+.1*np.sin(.006*offset+s*3.73)+.092*np.sin(.004*offset-s*5.85)
        bound=offset*grade*disturbance+15*fade(90,350,offset)
        bound+=22*fade(0,offset+1,40)
        limit[rows]=fade(-76,157,value-bound)
        # Smooth minimum across a 95m vertical blend avoids diagonal ledges.
        f=clamp(.5+.5*(value-bound)/95)
        value=(value+(bound-value)*f-95*f*(1-f))*shore
        # A folded moraine screens the glacier toe. The road stays on its
        # exposed flat floor; the shoulders of the valley are steeper.
        buttress=fade(-3,.3,s)*fade(7.9,4.7,s)*fade(255,1280,offset)*fade(2670,920,offset)
        value+=buttress*(105+65*np.sin(4.3*s+offset*.003)+29*np.sin(s*11.5-offset*.002))
        limit[rows]=np.maximum(limit[rows],buttress*.88)

        # Open the high bowl around the separate South Tyrol survey.
        # Recompute horizon occlusion, slopes and ice on the modified
        # surface as well as the coarser geometry.
        gap=fade(12.4,14.71,s)*fade(17.96,16.28,s)
        carve=gap*fade(-875,1580,x)*fade(3040,2670,x)
        value-=np.maximum(0,value-131)*carve*.807
        limit[rows]=np.maximum(limit[rows],carve*.82)
        edge=fade(10800,9400,abs(x))
        h[rows]=np.maximum(-80,(value*edge)-51)
        # Sentinel colours supply the snow extent, outcrops and local vegetation
        # variation. Lighting for each rock face is evaluated separately.
        r,g,b=color.transpose(2,0,1)
        snow=fade(.44,.82,np.minimum(b*1.11,g))*fade(1650,2170,height)*fade(630,1320,value)
        gold=(2*g-r-b)
        cover=fade(-.045,.14,gold)*fade(1730,900,height)
        masks[rows]=np.stack([clamp(.09+r*.78),snow,cover],axis=-1)
    del dem,rgb
    h=erode(h,limit,np.random.default_rng(241).standard_normal((512,512),dtype='f'))
    del limit
    # Repeat exactly on the longitudinal join.
    for i in range(18):
        k=i/18
        for a in (h,masks):a[-18+i]=a[-18+i]*(1-k)+a[0]*k
    from moraine import basins
    basins(h,masks,OUT)
    from channels import bake
    bake(h,OUT)
    from icefields import generate
    generate(OUT,h)
    export(h,masks)

def export(h,masks):
    print('elevations:',np.percentile(h,[0,15,35,65,99,100]),flush=True)
    # Keep the AO survey uniform and key the geometry density to the view.
    from skyline import quadtree
    quadtree(h,OUT)
    from sightlines import build as visibility_table
    visibility_table(OUT)
    from soundings import build as soundings
    soundings(OUT)
    gh=gaussian_filter(h,.64,mode='wrap')[::4,::4]
    # Smoothed horizon AO and steepness-dependent accumulation. A local sky
    # horizon scan samples 16 azimuths and 8 elevation bins.
    vis=np.zeros_like(gh)
    horizon=sun_visibility(h)
    for a in range(16):
        theta=a*np.pi/8
        maxs=np.zeros_like(gh)
        for r in (1,2,4,7,10,15,21,29,43,62,90,125,190):
            ix,iz=round(r*np.cos(theta)),round(r*np.sin(theta)*DX/DS)
            sample=np.roll(gh,(-iz,-ix),axis=(0,1))
            maxs=np.maximum(maxs,(sample-gh)/(r*DX*4))
        angle=np.arctan(maxs)
        for elev in np.arange(8)+.5:vis+=clamp((elev*np.pi/16-angle)*10+.5)/128.

    dy,dx=np.gradient(h,DS,DX)
    steep=1/np.sqrt(1+dy*dy+dx*dx)
    # Fine topographic curvature for crevices in ice, scree and channels.
    local=np.clip((h-gaussian_filter(h,2.1))*.127,-.39,.43)
    lit=clamp(zoom(vis,4,order=1)-.01+.56*local)
    slope=np.stack([.5-dx*steep*.5,.5+dy*steep*.5,lit],2)
    # Sun occlusion neutral until blocked higher than 20 degrees

    snow=clamp(masks[:,:,1]*(.39+.61*fade(.28,.71,steep)) + local*-.18 + fade(1440,2490,h)*fade(.48,.92,steep)*.65)
    surface=np.stack([clamp(masks[:,:,0]*.68+.12+.33*local),snow,clamp(masks[:,:,2]*.75+.13-.23*local)],2)
    def write(name,img,q):
        img=np.round(clamp(img)*255).astype('uint8')
        Image.fromarray(img).save(OUT/(name+'.jpg'),quality=q,optimize=True,subsampling=0)
    Image.fromarray(np.uint8(255*horizon)).save(OUT/'horizon.webp',quality=90)
    write('slopes',slope,94)
    write('ice',surface,91)
    Image.fromarray(np.uint8(gaussian_filter(clamp(h*.00045),2)[::5,::5]*255)).save(ROOT/'.cache/shots/heights.png')
    print('total',sum(p.stat().st_size for p in OUT.iterdir())//1024,'KiB',flush=True)

if __name__=='__main__':bake()
