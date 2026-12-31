"""Make seamless talus and subalpine scrub detail from Canterbury orthos.

AAM NZ for the Canterbury Aerial Imagery Consortium, via LINZ, CC BY 4.0.
The sampled footprints are ~200 m across, at native 30 cm resolution.
"""
import rasterio
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from sources import TEX,fetch
from icefields import CACHE,URL


def footprint(tile,centre,angle,width,height):
    path=CACHE/(tile+'.tiff')
    fetch(URL+tile+'.tiff',path)
    with rasterio.open(path) as photo:
        i,j=np.ogrid[-384:384,-384:384]
        a=np.cos(angle)
        b=np.sin(angle)
        x0,y0=np.array(centre)*4
        x=x0+(j*width*a-i*height*b)*4/768
        y=y0+(i*height*a+j*width*b)*4/768
        u,v=int(x.min()),int(y.min())
        window=rasterio.windows.Window(u,v,int(x.max())-u+2,int(y.max())-v+2)
        data=photo.read([1,2,3],window=window).astype('f')
        lum=data[0]*.31+data[1]*.58+data[2]*.11
        return np.log(map_coordinates(lum,[y-v,x-u],order=3)+.1)


def join(a):
    # A two-sided overlap preserves variance across each join.
    ramp=np.linspace(.0,1.,128,dtype='f')[:,None]
    w=ramp*ramp*(3.-2.*ramp)
    for _ in (0,1):
        blend=(w*a[:128]+(1.-w)*a[-128:])/np.sqrt(w*w+(1.-w)*(1.-w))
        a=np.concatenate([blend,a[128:-128]],axis=0).T
    return a


def detail(a,energy):
    coarse=gaussian_filter(a,25.)
    mid=gaussian_filter(a,3.7)
    field=join((a-mid)+.56*(mid-coarse))
    # Keep the dark rocks in the body of the fan without baking a
    # direction for sunlight into the map.
    return .5+.51*np.tanh(energy*(field-np.median(field)))


def bake():
    CACHE.mkdir(exist_ok=True,parents=True)
    gravel=footprint('BX15_5000_1009',(953,1778),.853,166,273)
    shrub=footprint('BX15_5000_0908',(1152,1617),.276,223,221)
    g=detail(gravel,9.8)
    s=detail(shrub,3.9)
    data=np.stack([g,s,g*.26+s*.74],axis=-1)
    for scale in [1,3,7,16,32]:
        print(scale,np.std(gaussian_filter(data,[scale,scale,0]),axis=(0,1)).round(3))
    Image.fromarray(np.uint8(255*np.clip(data,0,1))).save(
        TEX/'talus.webp',lossless=True,method=4)

    # A road-free patch of the fan below the Hooker and Mueller outlets.
    # Preserve the broad meanders. These change the colour of the pasture
    # over tens of metres while individual hummocks still catch the light.
    flats=footprint('BX15_5000_1008',(1635,2346),.164,203,202)
    hummocks=flats-gaussian_filter(flats,4.)
    wash=gaussian_filter(flats,4.)-gaussian_filter(flats,37.)
    broad=gaussian_filter(flats,37.)-gaussian_filter(flats,121.)
    field=join(hummocks+.932*wash+.864*broad)
    level=.5+.419*np.tanh(6.74*(field-np.median(field)))
    Image.fromarray(np.uint8(255*level)).resize((1024,1024),
        resample=Image.Resampling.BICUBIC).save(CACHE/'hummocks.png')


if __name__=='__main__':bake()
