"""Moraine spurs and shingle at the foot of the far glacial cirque.

Horizontal distances are metres in the game survey. The approach has
been cut into a resampled glacier valley. Reconnect the ridges left
hanging at its edge, then run smaller deposits across their toes.
"""
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.interpolate import PchipInterpolator
from PIL import Image

def fade(a,b,x):
    q=np.clip((x-a)/(b-a),0.,1.)
    return q*q*(3.-2.*q)

def apron(h,gravel,vegetation,field,fleck,drain,pos,s,out):
    rows=np.flatnonzero((s[:,0]>3.42)&(s[:,0]<11.26))
    region=np.s_[rows[0]:rows[-1]+1,1040:2016]
    surface=h[region]
    deposits=gravel[region]
    cover=vegetation[region]
    x=pos[region]
    d=1000*s[region[0]]
    chip,grit,run=field[region],fleck[region],drain[region]
    def broad(scale):
        g=gaussian_filter(chip,scale)
        return g/g.std()
    fold,heave,grain=broad(31),broad(12),broad(5.41)
    jolt=.96*chip+.55*grit
    lake=fade(3510,4170,d)*fade(10940,10290,d)
    gap=fade(3400,5400,d)*fade(10900,9100,d)
    seam=201+1390*gap
    # How far the surviving valley spurs project into the trough.
    marks=np.array([
        [3470,0],[4100,34],[4380,260],[4690,150],[4860,58],
        [5205,192],[5417,454],[5630,319],[5810,79],[6430,23],
        [6695,118],[6950,312],[7180,352],[7420,166],[7690,34],
        [8140,137],[8395,419],[8674,338],[8830,132],[9107,46],
        [9530,299],[9855,104],[10210,195],[10535,16],[11100,0]])
    crest=PchipInterpolator(*marks.T)(d+.131*(x-seam)+35.*fold+27.*heave).astype('f')
    rim=fade(180.,.78*seam,x)*fade(3490,2120,x)*lake
    uplift=rim*fade(682.,35.,surface)*fade(1770.,850.,x-seam)
    reach=crest+38.*heave+41.*fold+11.*grain+3.71*jolt
    along=18.*fold+8.*heave+6.*grain-13.*run
    r,c=np.indices(surface.shape,dtype='f')
    face=map_coordinates(surface,[r+uplift*along/5.2734375,c+uplift*reach/7.03125],order=1,mode='nearest')
    match=fade(780,118,surface)
    prominence=fade(68.,344.,crest)
    slope=.76+.117*prominence+.077*fold
    mass=surface+match*(face-surface)*np.clip(slope,.51,1.03)
    land=mass+uplift*(.68*chip+.454*grit-3.017*run)
    # Low discontinuous terraces below the ridge. The shrub layer survives
    # on banks between the active tongues of loose material.
    base=x-seam+.861*crest+124.+64.*fold+35.*heave+14.*grain
    bench=.139*base-2.1+17.*fade(129.,316.,base)*(.39+.36*fold)
    bed=bench+1.19*jolt+1.86*heave-4.34*run
    def join(a,b,blend):
        k=np.maximum(0.,1.-abs(b-a)/blend)
        return np.maximum(a,b)+.25*blend*k*k
    land=join(land,bed,7.6)
    gravelFans=np.zeros_like(x)
    # Talus fans radiate from gully mouths. Their knickpoints, interior
    # slopes and directions vary independently of the old trough boundary.
    for station,runout,radius,grade,skew in (
        (4220,305,280,.414,.15),(4878,298,226,.523,-.413),
        (4960,230,251,.362,.31),(5717,332,184,.472,.692),
        (6036,422,394,.345,-.21),(6238,296,336,.431,-.17),
        (6554,387,247,.452,.285),(7421,484,381,.351,.397),
        (7623,354,311,.327,-.415),(8006,388,293,.437,.37),
        (8801,489,314,.381,.172),(9026,359,285,.459,-.347),
        (9629,382,377,.374,.61),(9940,345,271,.394,-.136)):
        cuts=np.flatnonzero(abs(d[:,0]-station)<2.5*(radius+runout))
        part=np.s_[cuts[0]:cuts[-1]+1,:]
        # The arc of each fan is centred high on the source wall.
        # A short virtual apex gives a gravel dome. Extend the ramp
        # beneath the bare rock until its surface cannot show through.
        ahead=seam[part]-x[part]
        along=374.+ahead
        axis=d[part]-station+skew*(ahead-141.)
        warp=axis+.061*(ahead**2)/radius+13.*heave[part]+8.*grain[part]+2.7*jolt[part]
        extent=runout+358.
        spread=radius*1.32
        length=np.hypot(along-.157*axis*skew,warp*extent/spread)
        cone=extent-length
        active=fade(-114.,164.,along)
        front=abs(warp)/(11.+np.maximum(0.,along)*spread/extent)
        leave=fade(1.39,.639,front+.044*grain[part])
        course=np.arctan2(warp,along+133.)
        gully=(np.sin(54.*course+1.33*grain[part]+.65*chip[part])
               +.42*np.cos(33.*course+.68*heave[part]+.4*grain[part]))
        main=.84*grade*cone
        high=main+1.193*jolt[part]+.546*gully+1.704*grain[part]+3.151*heave[part]
        high-=1.66*fade(-.516,-1.22,gully)*fade(71.,231.,along)
        delta=high-land[part]
        volume=fade(-29.,31.,delta)*leave*active
        gravelFans[part]=np.maximum(gravelFans[part],volume)
        land[part]+=np.maximum(.0,delta)*leave*active
    debris=fade(2.,14.,land)*fade(69.,6.,land)
    layer=np.maximum(gravelFans,fade(-.81,.438,heave+.36*chip)*.847*debris)
    brush=fade(4.,22.,land)*fade(382.,108.,land)*fade(.1,.53,.56+.21*heave+.26*chip+.128*grit)
    # The head of the lake. Several staggered flights of gravel occupy
    # the gap between the highway terrace and the rock. Small side channels
    # wander between flooded bars on the flat before climbing to the pass.
    t=d-9950.
    fore=fade(9460.,9940.,d)*fade(11215.,10698.,d)*fade(54.,128.,x)*fade(1215.,754.,x)
    edge=t+.146*(x-318.)+97.*fold+41.*heave+19.*grain+6.*chip
    lip=4.1+.021*edge+3.47*fade(112.,179.,edge)+6.774*fade(331.,415.,edge)
    islet=fade(6.,-82.,edge)*fade(-234.,-92.,edge)
    bed=lip+1.16*heave+.81*grain+.43*chip+.236*grit+3.2*islet
    braid=abs(x-309.-t*.257+52.*np.sin(.018*t)+15.*grain+47.*heave)
    bed-=fade(131.,26.,braid)*fade(537,164,t)*5.6
    # The inner face is a train of low bars, not a second steep bank.
    # Give the flooded channels a falling grade as they reach open water.
    wash=4.1+.0187*(d-10028.)+.82*chip+.36*grit+1.513*grain+1.037*heave
    bench=wash+1.92*fade(.18,.533,fold+.299*grain)*fade(9900.,10150.,d)
    bed+=fade(334.,189.,x)*(bench-bed)
    shelf=fade(296.,156.,x)*fade(9360.,9850.,d)*fade(10990.,10580.,d)
    land+=shelf*(np.minimum(land,bed)-land)
    toe=fade(-3.,5.,bed-land)*fore
    land+=fore*np.maximum(0.,bed-land)
    from outwash import braid
    braid(land,x,d,out)
    layer=np.maximum(layer,toe*fade(13.,4.,bed+.93*grain))
    brush=np.maximum(brush,toe*fade(3.,19.,bed)*fade(.36,-.51,fold+.36*chip))
    profile=fade(59.,236.-104.*fade(9650.,9940.,d),x)*fade(770.,281.,x-seam)*fade(720.,335.,surface)*lake
    fresh=fade(.6,7.,abs(land-surface))*profile
    surface+=profile*(land-surface)
    deposits+=fresh*(np.clip(layer+.154*run,0,1)-deposits)
    cover+=fresh*(np.clip(.16+.77*brush+.096*grain,0.,1.)-cover)
