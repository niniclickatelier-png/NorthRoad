"""Derive surface masks and short-range contrast from aerial orthophotos.

Source: Canterbury 0.3m Rural Aerial Photos (2015-2016), AAM NZ for the
Canterbury Aerial Imagery Consortium, via LINZ, CC BY 4.0. Use 1.2 m
overviews of the cloud-optimised tiles. Only the classified and filtered
fields go to the GPU. The sun, terrain normals and sky supply the lighting.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import rasterio
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from relief import axis,extent,fade,OUT,ROOT

CACHE=ROOT/'.cache/fans'
URL='https://nz-imagery.s3.ap-southeast-2.amazonaws.com/canterbury/canterbury_2015-2016_0.3m/rgb/2193/'
# Limit the source survey to the two high, glaciated sections of the road.
# (first atlas column, columns, horizontal pitch, west edge, southern edge)
WINDOWS=[(0,3072,2.,-4224.,5040.),(3072,1024,4.,2304.,12832.)]
FIRST={1:20,2:18,3:13,4:11,5:9,6:8,7:8,8:7,9:5,10:5}


def source(tile):
    dst=CACHE/(tile+'.npy')
    if dst.exists():return
    tif=CACHE/(tile+'.tiff')
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tiff',
                      GDAL_HTTP_MAX_RETRY='3',GDAL_HTTP_RETRY_DELAY='1'):
        with rasterio.open(str(tif) if tif.exists() else URL+tile+'.tiff') as ds:
            rgb=ds.read([1,2,3],out_shape=(3,3000,2000))
            np.save(dst,rgb)
    print('Surveyed',tile,flush=True)


def mosaic(width,dx,x0,s0,h):
    x=x0+(np.arange(width,dtype='f')+.5)*dx
    s=(s0+(np.arange(4096,dtype='f')[:,None]+.5)*2.)*.001
    # Use precisely the transverse scale and glacier axis of the DEM bake.
    e=axis(s).astype('f')*1000+x/extent(s).astype('f')
    n=42000-s*1830
    heights=map_coordinates(h,np.broadcast_arrays((s*1000+8100)/5.2734375,(x/7.03125)+1536),order=1)
    data=np.zeros((*e.shape,3),'f')
    grid=[]
    for row,first in FIRST.items():
        y=n/3600+1-row
        if y.max()<0 or y.min()>=1:continue
        for col in range(first,18):
            mask=(y>=0)&(y<1)&(e>=2400*(col-1))&(e<2400*col)&(heights>425)
            if np.count_nonzero(mask)<200:continue
            name=f'BX{15+(col-1)//10}_5000_{row:02}{(col-1)%10+1:02}'
            grid.append((name,row,col))
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(source,[name for name,_,_ in grid]))
    for name,row,col in grid:
        y=n/3600+1-row
        inside=(y>=0)&(y<1)&(e>=2400*(col-1))&(e<2400*col)&(heights>424)
        u=(e[inside]-2400*(col-1))/1.2-.5
        v=np.broadcast_to(y,e.shape)[inside]*3000-.5
        rgb=np.load(CACHE/(name+'.npy'),mmap_mode='r')
        for c in range(3):
            data[:,:,c][inside]=map_coordinates(rgb[c],[v,u],order=1,mode='nearest')
    data/=255.
    return data,heights


def surface(image,h):
    valid=gaussian_filter((image[:,:,1]>.041).astype('f'),4.4)
    valid=fade(.93,.9998,valid)*fade(495.,877.,h)
    # Gradual transition at the survey boundary. Finer areas remain in
    # register with the older, 10 m land-cover classification immediately
    # outside it. Extract local contrast independently of camera exposure.
    rows,cols=h.shape
    i,j=np.ogrid[:rows,:cols]
    valid*=fade(9,127,np.minimum(np.minimum(j,cols-1-j),np.minimum(i,rows-1-i))).astype('f')
    red,green,blue=image.transpose(2,0,1)
    lum=.29*red+.51*green+.20*blue
    sky=np.clip(1.+3.14*(blue-red),.31,1.74)
    raw=np.log(.107+lum)
    medium=gaussian_filter(raw,1.46)
    broad=gaussian_filter(medium,8.3)
    fine=raw-medium
    relief=medium-broad
    contrast=.5+1.028*fine+.518*relief
    snow=fade(.347,.702,lum*sky**.37+.046*relief+.157*(blue-green))
    # High ice has a blue tint along shadowed fissures. Filamentary
    # breaks in the snow line expose dark greywacke underneath.
    snow=fade(.062,.86,snow+.384*fade(.921,1.214,sky)*fade(.243,.605,lum))
    data=np.stack((snow,contrast,valid),axis=-1)
    data[valid<.01]=[.0,.5,0.]
    return data


def generate(out=OUT,terrain=None):
    CACHE.mkdir(exist_ok=True,parents=True)
    if terrain is None:terrain=np.load(ROOT/'.cache/moraine/landform.npy')
    atlas=np.zeros((4096,4096,3),'uint8')
    for offset,width,dx,x0,s0 in WINDOWS:
        rgb,height=mosaic(width,dx,x0,s0,terrain)
        data=surface(rgb,height)
        print('Mapped',offset,'coverage',np.mean(data[:,:,2]),'ice',np.mean(data[:,:,0]),flush=True)
        atlas[:,offset:offset+width]=np.rint(255*np.clip(data,0,1)).astype('uint8')
    Image.fromarray(atlas).save(out/'firn.jpg',quality=90,subsampling=0,optimize=True)


if __name__=='__main__':generate()
