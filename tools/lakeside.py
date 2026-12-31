"""Reconstruct the far shore from a paired Canterbury height and colour survey.

The lake floor is close to 866 m in the source. Keep its exposed moraine,
drainage and shrub boundaries together through the change of datum. The two
ends of this shoreline still meet the hand-shaped fans at the river mouths.
"""
from functools import lru_cache
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter, map_coordinates
from sources import DEM
from moraine import fade,runoff

_toe=np.array([
    [5280,45],[6195,120],[6370,28],[6575,-9],[6775,131],
    [6950,168],[7165,42],[7400,-44],[7495,-8],[7750,183],
    [8007,20],[8241,105],[8495,-31],[8660,57],[9100,31],[9900,15]])
_reach=PchipInterpolator(*_toe.T)


def registration(x,s):
    # NW corner of BX15_5000_0908. Face its western bank into the drive.
    toe=_reach(np.clip(s,5280.,9900.)).astype('f')
    dx=x-1232.-toe*fade(2147.,1351.,x)
    along=s-7440.
    e=1743.-1.013*dx-.421*along
    n=1578.+1.026*along-.233*dx
    margin=np.minimum(np.minimum(e,2400.-e),np.minimum(n,3600.-n))
    weight=fade(7.,153.,margin)*fade(6050.,6670.,s)*fade(8750.,8060.,s)
    weight*=fade(675.,1100.,x)*fade(2490.,1820.,x)
    return e,n,weight


def fans(x,s):
    # Small depositional cones infill three of the re-entrants.
    # Their margins are stable enough for scrub. Finer debris
    # follows the steepest channel running down the exposed face.
    peak=np.full(np.broadcast_shapes(x.shape,s.shape),-400.,'f')
    channel=np.zeros_like(peak)
    for station,start,reach,width,grade,drift in (
        (6630.,1098.,541.,191.,.428,.16),
        (7368.,1033.,592.,302.,.459,.25),
        (7481.,1155.,393.,202.,.446,-.14),
        (8005.,1135.,489.,243.,.461,-.06)):
        radius=start+reach-x
        lateral=s-station-drift*radius
        u=lateral+4.1*np.sin(.025*radius+.013*lateral)+2.4*np.cos(.043*lateral+.02*radius)
        body=np.hypot(radius,u*1.274)
        t=fade(1.112,.546,abs(u)/(13.+np.maximum(0.,radius)*width/reach))
        span=fade(-34.,135.,radius)*fade(reach+41.,reach-81.,body)
        scar=fade(.681,.115,abs(u/(37.+.23*np.maximum(0.,radius))))
        tongue=span*t
        height=.781*grade*(reach-body)+4.1+1.718*np.sin(.041*u+.011*radius)
        peak=np.maximum(peak,height)
        channel=np.maximum(channel,tongue*(.582+.418*scar))
    return peak,channel


def ridge(x,s):
    # The terminal moraine forms a lower spur in front of the trough.
    # As the crest turns into the lake its exposed southern slope is
    # scoured into a V. The gentler western shoulder shelters scrub.
    u=x+.148*(s-7220.)
    distance=7216.-s+.291*(x-965.)+11.4*np.sin(.016*u)+3.6*np.sin(.063*u)
    high=PchipInterpolator(
        [300,502,607,701,783,886,939,971,1033,1117,1207,1363,1594],
        [-109,-27,7,42,91,137,172,186,175,152,122,71,-83])
    crest=high(np.clip(u,300.,1594.)).astype('f')
    crest+=1.32*np.sin(.082*u)+.89*np.sin(.227*u)
    q=distance+8.1*np.sin(u*.032+.021*distance)+4.54*np.sin(.054*u+.012*distance)
    south=fade(-83.,109.,q)
    grade=.429+.071*south+.023*np.cos(.027*u)
    shoulder=crest-grade*(np.hypot(q,38.)-38.)
    fall=np.maximum(0.,distance)
    axis=x-955.+.393*distance+.473*(q-distance)+9.*np.sin(.044*q)
    # Thin runnels bypass the vegetated islands on the west edge.
    axis+=16.31*np.sin(.029*distance+.007*u)+7.26*np.cos(.084*u-.061*q)
    cut=fade(1.123,.681,abs(axis)/(32.+.61*fall))*fade(-9.,86.,q)
    talus=cut*fade(1190.,991.,u-.08*q)
    shoulder+=talus*np.clip(.501*(348.-distance)-shoulder,-16.,8.)
    # A sliding tongue of older blocks leads back to the far shore,
    # fringing the southern edge with a low, gently stepped shelf.
    toe=24.+.043*(x-1085.)-.116*abs(s-6960.-.21*(x-950.))
    collar=fade(438.,941.,x)*fade(1630.,1320.,x)
    shoulder+=collar*np.maximum(0.,toe-shoulder)
    # A lower arm of compacted gravel wraps into the lake. Successive
    # deposits leave scalloped terraces underneath the western scrub.
    knot=5.74*np.sin(x*.067)+15.42*np.cos(x*.027)
    inner=7106.-.69*(x-653.)+knot
    base=32.-.071*abs(x-684.)-.216*abs(s-inner+17.)
    outer=18.3-.078*abs(x-708.)-.167*abs(s-inner+121.+knot)
    reach=fade(418.,576.,x)*fade(930.,801.,x)
    shoulder+=np.maximum(0.,np.maximum(base,outer)-shoulder)*reach
    talus*=1.-.65*reach*fade(-.31,11.,outer)*fade(26.,14.,shoulder)
    return shoulder,talus


@lru_cache(maxsize=1)
def thickets():
    # Generate one metre samples in the moving valley frame. Larger
    # colonies and small satellites both favour sheltered pockets.
    # The same crowns displace the skyline and modulate the
    # two-metre survey, including between the coarser elevation posts.
    rng=np.random.default_rng(801567)
    u=np.arange(1064,dtype='f')[None,:]+485.
    v=np.arange(1312,dtype='f')[:,None]+6528.
    shelf,bare=ridge(u,v)
    field=rng.normal(size=shelf.shape).astype('f')
    sheltered=gaussian_filter(field,27.)
    sheltered/=sheltered.std()
    clumps=gaussian_filter(field,9.)
    pocket=sheltered*.69+clumps*(.43/clumps.std())
    margin=fade(3.,26.,shelf)*fade(1264.,960.,u)
    margin*=fade(6544.,6800.,v)*fade(7792.,7512.,v)
    margin*=fade(.96,.096,bare-.137*pocket)
    density=margin*fade(-.81,.773,pocket)
    heights=np.zeros_like(shelf)
    for pitch,radius,ht in ((382.,12.1,5.3),(119.,6.9,3.7),(41.,3.15,1.96)):
        iy,ix=np.nonzero(rng.random(shelf.shape)<density/pitch)
        cut=round(radius*1.6)+1
        yg,xg=np.ogrid[-cut:cut+1,-cut:cut+1]
        rx=radius*rng.uniform(.49,1.34,len(ix))
        ry=rx*rng.uniform(.691,1.17,len(ix))
        h=ht*rng.uniform(.42,1.14,len(ix))
        for i,j,a,b,c in zip(iy,ix,rx,ry,h):
            if i<cut or j<cut or i+cut>=shelf.shape[0] or j+cut>=shelf.shape[1]:continue
            tile=heights[i-cut:i+cut+1,j-cut:j+cut+1]
            # Round the shoulders on compact crowns. A hemisphere
            # has a vertical wall at its equator on a height field.
            rise=np.maximum(0.,1.-xg*xg/(a*a)-yg*yg/(b*b))
            np.maximum(tile,c*rise*(1.45-.45*rise),out=tile)
    return heights*margin


def canopy(x,s,spread):
    return map_coordinates(gaussian_filter(thickets(),spread),np.broadcast_arrays(s-6528.,x-485.),order=1)


@lru_cache(maxsize=1)
def detail():
    # Only add frequencies absent from the 7.03 by 5.27 m parent.
    # Fade all displacement away before the last band of fine posts.
    return gaussian_filter(thickets(),.924)-gaussian_filter(thickets(),2.67)


def refine(height,x,s):
    if np.max(s)<6640. or np.min(s)>7660.:return height
    u=x-3150.*fade(4600.,13800.,s)
    k=fade(553.,671.,u)*fade(1193.,1023.,u)*fade(6720.,6950.,s)*fade(7565.,7312.,s)
    if not k.any():return height
    relief=map_coordinates(detail(),(s-6528.,u-485.),order=1)
    return height+k*relief*1.31


def escarpment(surface,gravel,vegetation,drain,pos,s,field,fleck):
    rows=slice(*np.searchsorted(s[:,0],(5.89,9.13)))
    region=np.s_[rows,1172:1956]
    x,d=pos[region],s[rows]*1000.
    e,n,w=registration(x,d)
    rock=np.load(DEM/'BX15.npy',mmap_mode='r')
    grid=[3600.+n/8.-.5,2100.+e/8.-.5]
    measured=map_coordinates(rock,grid,order=1,mode='nearest')-866.25
    # Preserve the short incised creeks and blocks as the new shore
    # takes over from the long, shallow deposits below the cirque.
    land=surface[region]
    fm=field[region]
    fine=fleck[region]
    slope=measured-gaussian_filter(measured,3.11)
    bank=measured*.754+.521*slope+1.22*fm+.583*fine
    wet=fade(-1.5,16.,measured)
    bank-=fade(6.,-.9,measured)*11.
    amount=w*fade(521.,263.,land)*fade(-184.,-35.,bank-land)
    # A bank of loose scree shelters patches of contrasting, stable
    # ground. The freshly disturbed ribs carry very little vegetation.
    flow=np.log(np.maximum(1.,runoff(np.maximum(bank,0.).astype('f'))))
    gully=fade(1.21,6.3,flow)
    bank-=2.9*wet*gully
    coarse=gaussian_filter(fm,3.97)
    band=fade(-.25,.42,coarse+.17*fm-.084*fine)
    raked=fade(167.,42.,bank)
    lobes=fade(.077,.53,band+.37*gully+.112*fm)
    blocks=fade(1.05,1.78,.84*fine+.42*fm)
    bank+=wet*blocks*(3.8+2.03*band)*(.42+.58*raked)
    cones,chutes=fans(x,d)
    cones+=.738*slope+1.764*coarse+.83*fm+.42*fine+4.45*blocks
    poured=fade(-12.,23.,cones-bank)
    bank+=poured*(cones-bank)
    # Low debris shelves and incised creeks are retained where the old
    # survey has already been submerged by the advancing ice.
    land+=amount*(bank-land)
    g=gravel[region]
    v=vegetation[region]
    r=drain[region]
    g+=amount*(np.clip(.083+.42*raked+.24*lobes+.27*gully-.31*band+.46*chutes,0.,1.)-g)
    v+=amount*(wet*(.29+.47*band+.11*fm)*(1.-.83*raked)*(1.-.82*gully)-v)
    r+=amount*(gully-r)
    rise,talus=ridge(x,d)
    rise+=2.64*coarse+1.13*fm+.63*fine+5.31*blocks
    rise+=canopy(x,d,1.83)*1.37
    lip=np.maximum(0.,rise-land)
    high=fade(-7.,8.,rise-land)
    land+=lip*fade(0.,9.,lip)
    g+=high*(talus-g)
    v+=high*(np.clip(.832+.23*band-.823*talus,0.,1.)-v)
    r+=high*(talus-r)


def surface_map(x,s):
    from icefields import CACHE,source
    key='BX15_5000_0908'
    CACHE.mkdir(exist_ok=True,parents=True)
    source(key)
    aerial=np.load(CACHE/(key+'.npy'),mmap_mode='r')
    distance=x-3150.*fade(4600.,13800.,s)
    east,south,weight=registration(distance,s)
    coord=[south/1.2-.5,east/1.2-.5]
    r,g,b=[map_coordinates(ch.astype('f'),coord,order=1,mode='nearest') for ch in aerial]
    lum=np.log(1.+.29*r+.58*g+.13*b)
    mean=gaussian_filter(lum,8.3)
    detail=lum-gaussian_filter(lum,1.48)
    form=lum-mean
    noise=gaussian_filter(abs(detail),1.96)
    # Classify greys and quiet, loose material separately from the
    # neighbouring dark evergreen crowns and outcrops of bedrock.
    neutral=fade(10.,2.,gaussian_filter(g-b,1.57))
    muted=fade(7.,.6,gaussian_filter(g-r,2.6))
    exposed=fade(.12,.035,noise)
    gravel=fade(3.84,4.48,mean+.32*muted+.184*neutral+.24*form)
    _,chutes=fans(distance,s)
    shingle=np.maximum(chutes,gravel*(.58+.21*exposed+.21*muted))
    contrast=.5+.49*np.tanh(2.64*detail+1.38*form+.59*(mean-4.11))
    shoulder,talus=ridge(distance,s)
    bench=fade(-7.,16.,shoulder)*fade(1490.,1048.,distance)
    weight=np.maximum(weight,bench)
    shingle+=bench*(talus-shingle)
    # Encode separate, uneven domes and the dark gaps at their base.
    crown=canopy(distance,s,.647)
    penumbra=canopy(distance,s,2.14)
    halo=fade(.09,.89,penumbra)
    screen=fade(.81,.023,talus)
    contrast+=bench*screen*(.692-.231*halo-.541*fade(.0,4.41,crown)-.763*contrast)
    shingle-=bench*halo*.386
    return np.stack([contrast,shingle,weight],axis=-1)
