"""The western face of the east shoulder.

Use one survey for both the ground and the subalpine scrub. The stream
bed, angular scree and rock contact in the aerial mosaic then coincide
with the features facing the sun and casting shadows in the height field.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import map_coordinates, gaussian_filter
from sources import DEM
from moraine import fade,runoff


def registration(x,s):
    # EPSG 2193 offset in metres from the NW corner of BX15_5000_1009.
    # Rotate into the direction of the pass and open the runout beside
    # the river. The valley floor and the next cirque stay undisturbed.
    dx=x-410.
    dz=s-2300.
    east=144.+1.55*dx-.381*dz
    south=2380.-.815*dz-.468*dx
    limits=np.minimum(np.minimum(east,2400.-east),np.minimum(south,3600.-south))
    width=fade(294.,546.,x)*fade(1536.,1190.,x)
    length=fade(373.,1090.,s)*fade(3167.,2558.,s)
    weight=length*width*fade(3.,155.,limits)
    return east,south,weight


def arete(east,station):
    """Fit the measured divide above the scarp to the new valley floor."""
    # BX15 is filtered to 8 m by sources.relief. Register its two
    # summits in the gap between the east spur and the old headwall.
    dem=np.load(DEM/'BX15.npy',mmap_mode='r')
    x=(east-1170.)*(1.21/8)
    z=(station-2310.)*(1.21/8)
    angle=np.deg2rad(156.)
    c,s=np.cos(angle),np.sin(angle)
    row=694.+s*x+c*z
    col=2676.+c*x-s*z
    height=map_coordinates(dem,[row,col],order=1,mode='nearest')
    return (height-1416.)*.78


def spur(h,x,km,drain,gravel,vegetation,field,fleck):
    # The resampled LINZ terrain is 8 metres per post. Both grids are
    # area rasters, so move the query to the centre of each pixel.
    rows=slice(*np.searchsorted(km[:,0],(.32,3.23)))
    cols=slice(*np.searchsorted(x,(260.,1920.)))
    area=rows,cols
    s=km[rows]*1000
    e,n,w=registration(x[cols],s)
    dem=np.load(DEM/'BX15.npy',mmap_mode='r')
    rock=map_coordinates(dem,[4050+n/8-.5,2400+e/8-.5],order=1,mode='nearest')
    level=704.+125.*fade(2070.,2830.,s)
    survey=np.maximum(0.,rock-level)*(.413+.165*fade(1035.,2240.,s))
    # Fit the old valley floor and the exposed crest around the real
    # fan. Registration is preserved in plan, so the cliffs and plant
    # cover still follow the local relief through this vertical warp.
    lateral=x[cols]
    b=field[area]
    grain=fleck[area]
    fold=gaussian_filter(b,5.)
    # Chainage, foot, ridge, elevation, in metres. The down-valley
    # spur sits in front of a taller shoulder and a recessed saddle.
    profile=np.array([
        [100,821,1198,89],[565,680,1098,153],[925,511,979,217],
        [1196,437,901,282],[1340,432,923,281],[1545,427,1017,289],
        [1754,453,1114,319],[2070,511,1232,413],[2226,518,1207,438],
        [2384,443,1179,406],[2581,415,1127,432],[2746,420,1092,371],
        [2920,433,1118,268],[3174,534,1188,159],[3595,706,1206,89]])
    along=s+11.*fold+2.24*b
    curve=PchipInterpolator(profile[:,0],profile[:,1:])
    lower,crest,high=curve(np.clip(along,100.,3595.)).astype('f').transpose(2,0,1)
    crest+=12.1*fold+1.45*b
    width=crest-lower
    approach=np.clip((lateral-lower)/width,0.,1.)
    # Convex glacially trimmed foot, sharper bedrock crest. Keep
    # short spurs between incised gullies in the old schist beds.
    rake=along+.427*(crest-lateral)+1.6*b+.65*grain
    splits=np.sin(.0177*rake+.512*np.sin(.027*rake)+.39*fold)
    ribs=np.sin(.061*rake+1.06*np.sin(.013*rake)+.13*b)
    hollow=np.maximum(0.,.78*splits+.51*ribs)
    ribs=5.43*splits+2.13*ribs+10.6*fold+1.15*b+.64*grain
    face=high*(.19*approach+.81*approach**1.174)
    face+=fade(.017,.539,approach)*(ribs-7.4*hollow**2)
    face-=.632*np.maximum(0.,lateral-crest)
    roof=fade(195.,327.,face)*fade(1568.,1920.,s)*fade(3068.,2668.,s)
    face+=roof*(arete(lateral,s)-face)
    # Conserve the short ridges above the deposits and the edges of
    # the long ribs in the heights. Gradually hand the divide to the
    # northern survey, without burying the lower outcrops in the blend.
    rise=fade(161.,333.,face)*fade(1510.,1940.,s)
    keep=(.114+.103*fade(1580.,2150.,s))*(1.-rise)
    anomaly=survey-gaussian_filter(survey,3.92)
    cap=face+keep*(survey-face)+anomaly*(1.-keep)*(.43-.16*rise)
    # Incise a few gullies on the closest indurated rock. The streams
    # bend around the ledges and taper before the contact with the flats.
    for source,toe,start,end,amplitude in [
        (967,628,956,742,19),(984,493,1105,814,33),
        (886,502,1211,1067,24),(943,427,1298,1078,43),
        (945,592,1439,1362,16),(982,515,1635,1288,33),
        (934,489,1644,1551,11),(1115,556,1813,1626,25)]:
        progress=(lateral-source)/(toe-source)
        trace=s-start-(end-start)*progress+2.2*b+12.2*fold+.91*grain+.361*anomaly
        scale=21.+np.maximum(progress,0.)*29.3
        cut=fade(-.08,.341,progress)*fade(1.04,.76,progress)
        cut=cut*np.maximum(1.-abs(trace)/scale,0.)**1.49
        cap-=cut*amplitude
    # A chute opens into a broad fan of fine scree below the main
    # outcrop. The neighbouring creek leaves a smaller apron to its east.
    fan,channel=aprons(lateral,s,fold,b)
    apron=.579*(lateral-532.)+.123*(s-2234.)+7.*fold+.44*b+.631*grain
    contact=fade(7.,98.,cap)*fade(386.,261.,cap)
    gravelBed=apron+19.-31.7*channel
    cap+=fan*contact*np.clip(gravelBed-cap,-48.,39.)
    # Rock between avalanche chutes weathers at the foot of each
    # outcrop. Let small gullies join as the streams meet lower down.
    flow=runoff(gaussian_filter(cap.astype('f'),.723))
    cut=fade(1.25,7.34,np.log(np.maximum(1.,flow)))*(1.-.911*fan)
    niche=gaussian_filter(cut,1.71)
    cap-=(5.2*cut+14.1*niche+9.8*gaussian_filter(niche,6.3))*fade(0.,83.,cap)
    # Keep any established valley outside the mapped area.
    h[area]+=w*(np.maximum(cap,0.)-h[area])
    # Remove older fan deposits where the surveyed shoulder takes over.
    # Fine debris and plant cover are classified in the two-metre atlas.
    gravel[area]*=1.-w
    drain[area]+=w*(cut-drain[area])
    vegetation[area]*=1.-w


def aprons(x,s,fold,b):
    length=1130.-x
    run=fade(-26.,121.,length)*fade(645.,533.,length)
    axis=s+.423*length-2387.+11.*fold+3.26*b
    width=36.+np.clip(length*.305,0.,212.)
    offset=np.minimum(abs(axis)/width,abs(axis-313.+.161*length)/(width*.422))
    return run*fade(1.634,.436,offset),fade(1.106,.038,offset)


def outcrop(x,s,data):
    from icefields import CACHE,source
    key='BX15_5000_1009'
    CACHE.mkdir(exist_ok=True,parents=True)
    source(key)
    aerial=np.load(CACHE/(key+'.npy'),mmap_mode='r')
    rows=slice(*np.searchsorted(s[:,0],(280.,3240.)))
    cols=slice(*np.searchsorted(x[0],(218.,1992.)))
    target=data[rows,cols]
    east,south,weight=registration(x[:,cols],s[rows])
    grid=[south/1.2-.5,east/1.2-.5]
    red,green,blue=[map_coordinates(band.astype('f'),grid,order=1,mode='nearest') for band in aerial]
    lum=np.log(1.+.293*red+.587*green+.12*blue)
    mean=gaussian_filter(lum,8.34)
    detail=lum-gaussian_filter(lum,1.19)
    fold=lum-mean
    variance=gaussian_filter(abs(detail),2.73)
    neutral=fade(7.3,1.815,gaussian_filter(green-red,1.37))
    bare=fade(4.034,4.43,mean+.23*fold+.42*neutral)
    smooth=fade(.132,.029,variance)
    detritus=bare*neutral*smooth*fade(4.89,4.62,mean)*fade(1650.,2078.,s[rows])
    fan,channel=aprons(x[:,cols],s[rows],mean-4.,fold)
    wash=np.maximum(.486*detritus,fan*(.735+.26*channel+.223*detail+.137*fold))
    # Suppress bright snow patches above the vegetation line. Use local
    # reflectance variation instead of a second, fixed solar direction.
    contrast=.5+.496*np.tanh(2.61*detail+1.62*fold+.51*(mean-4.29))
    # Retain the downhill direction measured in the finished terrain.
    # The source image contributes shorter scale wear on the apron.
    rills=target[:,:,0]
    active=fade(.221,.652,wash)
    gravel=.47+.713*(rills-.502)+.36*(contrast-.483)
    weathered=contrast+active*(gravel-contrast)
    rills+=weight*(weathered-rills)
    target[:,:,1]+=weight*(wash-target[:,:,1])
    target[:,:,2]=weight
