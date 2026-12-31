"""Low channels in gravel at the head of the lake.

Extract the pattern of active channels, bars and vegetated banks from
Canterbury Rural Aerial Photos (2015–16), AAM NZ for CAI, via LINZ,
CC BY 4.0. Warp it to the footprint of the fictional valley. None of
the original pixel colours are used to light the resulting surface.
"""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt
from functools import lru_cache
from icefields import source,CACHE
from relief import fade


@lru_cache(maxsize=1)
def classification():
    tile='BX15_5000_1010'
    source(tile)
    r,g,b=np.load(CACHE/(tile+'.npy')).astype('f')
    # Bright silt distinguishes moving water. Separate coarse grey beds
    # from the yellower dry tussock even in the shade of the side valley.
    water=fade(141.,166.,g)*fade(3.,12.,g-r)
    grey=fade(-3.,3.,g-r)*fade(14.,6.,r-b)
    turf=fade(2.,14.,r-b)*fade(7.,0.,g-r)
    scrub=fade(97.,57.,g)*fade(2.,8.,g-r)
    bare=fade(73.,114.,g)*grey
    gravel=fade(63.,103.,g)*fade(17.,8.,r-b)
    grass=np.clip(.84*turf+scrub,0.,1.)
    tone=.54*r+.46*g
    broken=(tone-gaussian_filter(tone,5.2))+.56*(gaussian_filter(tone,5.2)-gaussian_filter(tone,42.))
    dry=.5+.45*np.tanh(broken*.094)
    # The narrow grey service road in the western part of BX15 is
    # neither a scree train nor a stream bed. Trace the outside of the
    # *natural* flood plain in metres along our cross-sections. On that
    # terrace infer the sward from the opposite dry bank. Keep the fine
    # material independent of the network of tracks.
    rows=np.arange(len(g),dtype='f')[:,None]
    cols=np.arange(g.shape[1],dtype='f')
    station,east=10760.-.4*rows,.4*cols-53.
    bound=np.interp(station[:,0],
                    [9730,9850,9940,10008,10055,10137,10212,10301,10368,10620],
                    [72,124,123,145,195,261,299,369,473,555])[:,None].astype('f')
    inner=fade(14.,-13.,east-bound)
    donor=np.broadcast_arrays(2677.-rows*.428-54.*np.sin(cols*.0042),
                               1981.-cols*.274-15.*np.sin(rows*.0132))
    turf=map_coordinates(grass,donor,order=1)
    texture=map_coordinates(dry,donor,order=1)
    density=gaussian_filter(turf,11.)
    grass+=inner*(np.clip(.16+.84*turf+.153*density,0.,1.)-grass)
    gravel+=inner*(.694*(1.-turf)-gravel)
    bare+=inner*(.921*(1.-turf)-bare)
    dry+=inner*(texture-dry)

    # Feed a second distributary with the braided reach lower down the
    # river. A bend through the shelf narrows as it leaves the main stem.
    # Let the fine and coarse elevation fields see the same water edges.
    fork=fade(10235.,10376.,station)
    low=station-9865.
    neck=239.+.091*low+22.6*np.sin(low*.015)+6.9*np.sin(low*.037+.86)
    centre=neck+(456.-neck)*fork
    along=2394.-1.39*low
    across=(east-centre)*3.76+868.+.366*low
    spill=map_coordinates(water,np.broadcast_arrays(along,across),order=1,mode='constant')
    spill=gaussian_filter(spill,3.27)
    spill*=fade(10366.,10305.,station)
    water=np.maximum(water,fade(.059,.612,spill))
    halo=fade(.027,.29,gaussian_filter(spill,29.))
    gravel=np.maximum(gravel,.87*halo)
    bare=np.maximum(bare,.76*halo)
    grass*=1.-.92*halo
    return water,bare,gravel,grass,dry


@lru_cache(maxsize=2)
def layers(fine):
    water,bare,_,grass,dry=classification()
    # The broad shoulders are the same at both resolutions. Erode
    # narrow channels and individual shingle shelves on the finer grid.
    return (gaussian_filter(water,3.81 if fine else 10.),*shelves(),
            gaussian_filter(dry,1.85 if fine else 5.))


@lru_cache(maxsize=1)
def shelves():
    water,bare,_,grass,_=classification()
    # Distance in metres from the thread of each channel. Each bar is
    # built up from its edges, not cut vertically from a flat terrace.
    channels=gaussian_filter(water,3.27)>.314
    radius=distance_transform_edt(~channels).astype('f')*.4
    return (gaussian_filter(water,39.),gaussian_filter(bare,7.),
            gaussian_filter(grass,18.),gaussian_filter(radius,4.3))


def deposit(distance,off,fine):
    # In the valley coordinates used by piedmont, x follows the glacial
    # trough. Each input pixel projects to 0.4 m. Take the water surface
    # as datum, without raising submerged sills at the outlet.
    px=1000.+(off-347.)*2.5
    py=3000.-(distance-9560.)*2.5
    coordinates=np.broadcast_arrays(py,px)
    def sample(mask):
        return map_coordinates(mask,coordinates,order=1,mode='nearest')
    flood,shoal,sand,tread,radius,texture=map(sample,layers(fine))
    melt=fade(.109 if fine else .087,.786,flood+.137*shoal)
    terrace=2.73*fade(.214,.766,tread)+1.84*fade(.667,.071,sand)
    mouth=fade(9883.,9620.,distance+59.*(texture-.5)+61.*(tread-.42))
    bar=5.68+terrace+.0018*(distance-9910.)+2.66*(texture-.531)-1.53*shoal
    rake=.118+.074*tread+.054*np.sin(distance*.046+off*.023)
    bench=4.22+rake*radius+.896*(texture-.53)+.336*(tread-.65)
    beach=np.minimum(bench,bar)-.39*fade(1.86,0.,abs(bench-bar))
    wetted=3.98-1.856*flood-.866*shoal+.263*(texture-.5)
    return beach+(wetted-beach)*melt-6.97*mouth


def braid(land,x,d,output):
    _,bare,gravel,grass,dry=classification()
    color=np.dstack([np.maximum(gravel,bare),grass,dry])
    im=Image.fromarray(np.uint8(np.clip(color,0,1)*255.))
    im.resize((1024,1536),Image.Resampling.LANCZOS).save(output/'bars.jpg',quality=85,subsampling=0)
    rows=np.flatnonzero((d[:,0]>=9580)&(d[:,0]<=10690))
    z=slice(rows[0],rows[-1]+1)
    distance=d[z]
    off=x[z]
    bed=land[z]
    influence=fade(9605.,9827.,distance)*fade(10664.,10385.,distance)*fade(114.,227.,off)*fade(719.,598.,off)
    reach=fade(49.,19.,bed)*influence
    bed+=reach*(deposit(distance,off,False)-bed)


def refine(elevation,east,distance):
    # Replace the surveyed apron only on its flat, active portion.
    # Evaluate every shared vertex from the same source coordinates so
    # a fine edge and the adjacent coarse edge encode identical heights.
    off=east-3150.*fade(4600.,13800.,distance)
    reach=fade(9650.,9834.,distance)*fade(10585.,10372.,distance)*fade(145.,215.,off)*fade(643.,539.,off)
    reach*=fade(18.,11.,elevation)*fade(-5.,-.2,elevation)
    if np.any(reach):
        return elevation+reach*(deposit(distance,off,True)-elevation)
    return elevation
