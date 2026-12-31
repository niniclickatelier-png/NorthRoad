"""Hanging ice on the western arête, in game-survey metres.

The DEM contains the surface at acquisition, not ice depth. Describe a
set of perched ice bodies above the broken faces. A rock spur poking up
through one still divides the flow. The caps are part of the elevation
survey, so they cast into the gullies and have parallax in the mirrors.
"""
import numpy as np
from scipy.ndimage import gaussian_filter
from scipy.interpolate import PchipInterpolator

# Cross sections: flow coordinate, station of the lip, upper surface
# extrapolated to the reference station. The upper falls are separated
# by rock ribs breaking through between them and the long lower tongue.
WEST = [
    (-3530,6020,1662),(-3220,5955,1536),(-3090,5922,1447),
    (-2950,5942,1381),(-2860,5986,1353),(-2770,5885,1347),
    (-2675,5916,1314),(-2600,5930,1286),(-2550,5933,1241),
    (-2445,5866,1219),(-2320,5841,1187),(-2120,5802,1117),
    (-2040,5913,1074),(-1970,6036,1082),(-1825,6230,985),
]
UPPER = [
    (-3180,6188,1562),(-3055,6068,1509),(-2910,6023,1452),
    (-2810,5933,1416),(-2740,5963,1437),(-2680,6002,1463),
    (-2610,6127,1508),(-2537,6152,1475),(-2480,6106,1457),
    (-2380,6182,1358),(-2260,6309,1268),
]
SHOULDER = [
    (-2100,6598,998),(-1940,6270,1116),(-1820,6207,1097),
    (-1700,6421,1091),(-1560,6381,913),(-1450,6444,883),
    (-1290,6962,809),(-1160,7180,694),(-910,7224,551),
]
# Rock benches cut across the bedding. Thin caps on these two benches
# have a much shorter run than the tongues draped over the lower cliffs.
CROWN = [
    (-3760,6052,1796),(-3662,6094,1836),(-3530,6109,1826),
    (-3382,6129,1841),(-3200,6150,1817),(-3128,6220,1793),
    (-3027,6266,1717),(-2974,6296,1674),(-2874,6331,1649),
    (-2790,6405,1624),(-2621,6446,1601),
]
EAST = [
    (-2676,6334,1497),(-2527,6279,1561),(-2403,6282,1552),
    (-2294,6387,1510),(-2180,6451,1488),(-2071,6559,1465),
    (-1963,6663,1442),(-1879,6766,1409),(-1814,6808,1397),
    (-1756,6877,1334),(-1582,7075,1290),(-1440,7128,1260)
]
# Upper catchment of the shoulder. The surface height in this section
# refers to station 6800. The lip follows two cirques either side of
# a narrow spur above the lower fall.
NEVE = [
    (-1940,6690,1360),(-1870,6615,1398),(-1770,6630,1352),
    (-1725,6572,1340),(-1650,6680,1309),(-1590,6750,1299),
    (-1533,6870,1282),(-1450,6962,1249),(-1397,7008,1228),
    (-1320,7060,1160),(-1260,7100,1030)
]


def fade(a,b,x):
    f=np.clip((x-a)/(b-a),0.,1.)
    return f*f*(3.-2.*f)


def divide(x,z,bed,chisel,ripple,roll):
    # Follow the surveyed divide. A modest tilt of the western block
    # lifts the overhanging headwall away from the upper glacier.
    # Coordinates and relief changes in metres.
    controls=np.array([
        [-3780,6215,0],[-3560,6255,26],[-3448,6269,78],
        [-3360,6301,112],[-3249,6320,127],[-3190,6329,113],
        [-3020,6410,-47],[-2897,6480,-138],[-2777,6544,-102],
        [-2537,6611,19],[-2370,6702,91],[-2271,6771,122],
        [-2115,6850,142],[-2011,6929,172],[-1946,6982,196],
        [-1857,7041,78],[-1745,7147,-26],[-1580,7201,0],
        [-1405,7362,41],[-1316,7402,58],[-1120,7482,31],[-721,7710,0]])
    crest,throw=PchipInterpolator(controls[:,0],controls[:,1:])(x).transpose(2,0,1)
    crest=crest+36.*roll+1.7*chisel
    distance=z-crest
    # Resistant layers produce narrow rock ridges. Carve into freshly
    # exposed facets where they intersect the older sloping beds.
    broad=gaussian_filter(bed,7.34)
    tight=gaussian_filter(bed,1.82)
    fault=x+.546*distance+19.*roll+1.613*chisel
    beds=fault*.021+.0071*bed+.61*np.sin(.018*x+.0085*z)
    pitch=fault*.083-.0117*bed+.34*chisel+.17*ripple
    strata=np.abs(np.sin(beds))+.31*np.sin(pitch)
    line=1.-np.abs(np.sin(.573*beds+.261*pitch))
    peak=fade(168.,12.,np.abs(distance))
    facets=13.9*(strata-.597)-21.*line**3
    residual=.878*np.clip(bed-tight,-24.,23.)+.168*np.clip(tight-broad,-62.,62.)
    width=fade(-523.,-31.,distance)*fade(433.,95.,distance)
    strength=fade(-3790.,-3560.,x)*fade(-720.,-1155.,x)
    shoulder=fade(1170.,1635.,bed)*fade(-476.,-217.,distance)*fade(601.,256.,distance)
    body=throw*width+peak*(2.4*chisel+3.47*ripple)+shoulder*(facets+residual)
    bed+=strength*body

    # The surviving eastern arête is cut in oblique blocks. The skyline
    # follows the intersections of successive planes, so that a high
    # point can have both a short sheer end and a long dip slope.
    rake=x+.28*distance+16.2*roll+2.9*chisel
    blocks=np.interp(rake,
        [-2150,-1958,-1911,-1852,-1817,-1784,-1740,-1729,-1685,-1631,
         -1612,-1586,-1537,-1495,-1477,-1418,-1381,-1317,-1263,-1237,-1124,-1090,-904],
        [0,19,-27,48,15,-6,27,0,-21,24,5,26,92,12,34,-23,28,9,-35,16,-9,21,0])
    block=fade(174.,26.,np.abs(distance-21.))*fade(1340.,1470.,bed)
    rake+=.119*(bed-1450.)+11.*roll+1.86*ripple
    faces=12.1*np.abs(np.sin(.048*rake))-8.4
    cuts=fade(.33,.027,np.abs(np.sin(.084*rake-.013*z)))
    bed+=block*(blocks+faces-10.6*cuts)


def icefalls(h,ice,snow,gravel,field,fleck,east,km):
    ix=np.flatnonzero((east>-3810.)&(east< -635.))
    iz=np.flatnonzero((km[:,0]>5.22)&(km[:,0]<8.03))
    patch=np.s_[iz[0]:iz[-1]+1,ix[0]:ix[-1]+1]
    x=east[ix][None,:]
    z=km[iz]*1000.
    bed=h[patch]
    ripple=fleck[patch]
    chisel=field[patch]
    roll=gaussian_filter(chisel,7.6)
    ribs=gaussian_filter(ripple,(2.3,.36))
    edge=2.16*chisel+.65*ripple+43.*roll
    divide(x,z,bed,chisel,ripple,roll)

    # Ribs in the bed cut through the lower ice. A rock nose splits a
    # falling tongue into two narrow streams, then disappears upstream
    # under the accumulating firn. Let the boundary follow the outcrop
    # instead of clipping a strip out of a projected texture.
    def spur(toe,head,south,north,width):
        up=(z-south)/(north-south)
        foot=toe+(head-toe)*up+12.7*roll+3.71*chisel+1.22*ripple
        flank=width*(1.-.91*np.clip(up,.0,1.))+6.3*roll
        end=fade(-.18,.41,up)*fade(1.072,.911,up)
        side=np.abs(x-foot)/np.maximum(7.,flank)
        return fade(1.37,.342,side)*end
    rock=np.maximum.reduce([
        spur(-2441.,-2258.,5608.,6236.,157.),
        spur(-1997.,-2101.,5723.,6112.,107.),
        spur(-1805.,-1662.,5896.,6601.,178.),
        spur(-2643.,-2737.,5571.,5935.,106.),
    ])

    # Sharp interfluves project out of the face in front of the
    # glacier. In cross section the ice banks against the hard ridge
    # and spills through the lower col on its lee side.
    def rib(sections,west,east):
        stations,trace,relief=np.array(sections).T
        k=np.clip(z+13.*roll+.871*chisel,stations[0],stations[-1])
        dx=x-PchipInterpolator(stations,trace)(k)+18.*roll+2.77*chisel
        dip=dx*(.174*roll+np.where(dx>0.,east,-west))
        inside=fade(stations[0],stations[0]+117.,k)*fade(stations[-1],stations[-1]-82.,k)
        beds=dx+.238*z-.063*bed+13.*roll+1.53*chisel
        slabs=8.37*np.sin(.061*beds)+5.97*np.sin(.157*beds-.0267*bed)
        height=PchipInterpolator(stations,relief)(k)-dip+16.*roll+2.3*chisel+1.96*ripple+slabs
        above=height-bed
        rise=fade(-21.,21.,above)
        amount=inside*rise*(above+18.*(1.-rise))
        protrusion=fade(8.,93.,amount)
        bed[:]+=np.maximum(0.,amount)
        return protrusion
    rib1=rib([(5150,-2457,629),(5460,-2373,872),(5641,-2314,1014),
              (5785,-2243,1117),(5892,-2195,1252),(5934,-2186,1303),
              (6065,-2202,1214),(6230,-2182,1165)],.861,1.24)
    rib2=rib([(5581,-1827,471),(5948,-1804,804),(6090,-1740,938),
              (6210,-1690,1090),(6337,-1650,1167),(6520,-1652,1041),
              (6730,-1687,983)],1.06,.89)
    rock=np.maximum(rock,np.maximum(rib1,rib2))
    original=bed.copy()

    lift=np.zeros_like(bed)
    flow=np.zeros_like(bed)
    def cap(section,pitch,skew,reach,grain):
        # Lateral coordinate along a slowly spreading flow line. Margins
        # curl back into rock. Stop upstream before the drainage divide.
        rest=z-6100.
        u=x+rest*skew+13.*roll+2.86*chisel
        a,z0,y0=np.array(section).T
        sample=np.clip(u,a[0],a[-1])
        start=PchipInterpolator(a,z0)(sample)
        elevation=PchipInterpolator(a,y0)(sample)
        across=np.minimum(u-a[0],a[-1]-u)
        front=z-start+edge+1.79*ribs
        body=fade(-289.,-66.,front)*fade(-5.,125.,across)*fade(reach,reach-151.,front)

        # The surface rolls over the lip into a steep fractured snout.
        # The break in gradient opens transverse crevasses. Keep the
        # larger undulations from the underlying bed, but fill the gullies.
        strain=fade(76.,-83.,front)
        basal=np.minimum(0.,front-38.-12.*roll)
        cliff=(.606+.017*ribs)*basal
        slope=rest*pitch+10.4*roll+(.61+.6*strain)*chisel
        convex=np.minimum(0.,front-110.)*.083
        # Upstream folds are broadly perpendicular to the downslope
        # flow. Extend bands across the slope and vary their spacing.
        cap_height=elevation+slope+convex+cliff
        level=cap_height-.139*u+23.73*roll+1.803*chisel
        wave=np.sin(.0248*level+.0073*z+.23*chisel)
        bands=level*.127+1.171*wave+grain
        shear=np.abs(np.sin(u*.098+.034*z+1.58*chisel+.37*ripple))
        across_cracks=1.-fade(.05,.52,np.abs(np.sin((bands+.24)*.5)))
        along_cracks=(1.-fade(.08,.42,shear))*fade(152.,-5.,front)
        ragged=fade(-1.04,.87,chisel+.47*ripple+.81*roll)
        gouges=(across_cracks*(.28+.72*ragged)+along_cracks*.796)*(.126+1.03*strain)
        rough=(ripple+chisel*.46+ribs*.94)*(.459+2.91*strain)
        # A short steep riser followed by a broad shelf. Unlike a
        # sawtooth this rounded step has no discontinuity at the break.
        smooth=fade(-78.,54.,front)*fade(15.,89.,cap_height-original)
        slab=13.21*np.arctan2(.632*np.sin(bands),1.-.632*np.cos(bands))*smooth
        breakage=fade(-1.,.55,chisel+.32*ripple+1.5*roll)
        split=(.106+.894*fade(138.,-51.,front))*(.331+.669*breakage)
        surface=cap_height+rough-12.9*gouges*(.36+.64*smooth)+slab*split
        # Thicken the underlying rock shoulder gradually, leaving only
        # a short lip of blue ice over the outcrop.
        target=np.maximum(surface-original,0.)*body*(1.-.952*rock)
        bank=gaussian_filter(target,(4.68,3.16))
        base=np.maximum(bank-21.,0.)*fade(-261.,-37.,front)
        top=np.minimum(target,base+88.)
        weight=fade(-157.,-49.,front)*fade(-4.,24.,top)
        base+=.372*chisel*fade(.5,17.,base)
        height=np.maximum(.8*base,top)
        exposed=height>lift
        flow[exposed]=weight[exposed]
        lift[exposed]=height[exposed]

    cap(WEST,.517,.12,493.,.38)
    cap(UPPER,.42,.13,427.,1.71)
    cap(SHOULDER,.392,.14,563.,4.73)
    def shelf(section,slope,phase):
        x0,s0,y0=np.array(section).T
        u=x+24.*roll+2.1*chisel+1.17*ripple
        t=np.clip(u,x0[0],x0[-1])
        lip=PchipInterpolator(x0,s0)(t)
        depth=z-lip
        centre=PchipInterpolator(x0,y0)(t)+14.*roll-67.
        across=fade(.0,104.,np.minimum(u-x0[0],x0[-1]-u))
        front=depth+edge+.834*ribs
        strength=fade(-54.,8.,front)*fade(208.,106.,front)*across
        step=fade(51.,-29.,front)
        # At the edge the layer falls away in facets and breaks into
        # blocks. Leave the higher spurs protruding above the snow.
        slash=np.sin(x*.091+z*.027+phase+2.6*chisel)
        side=1.-fade(.09,.307,np.abs(slash))
        level=centre+slope*depth+.457*chisel+.701*ripple
        level+=.781*np.minimum(front,0.)+step*(2.4*ribs-8.39*side)
        height=level-original-lift
        margin=fade(-74.,-11.,height)*fade(251.,173.,height)
        col=fade(43.,177.,np.abs(u+2116.+.46*(z-6679.)+19.*roll))
        cliff=fade(18.,126.,np.abs(u+3339.-.32*(z-6145.)+17.*roll))
        branch=fade(24.,100.,np.abs(u+1637.+.09*(z-6824.)-39.*roll))
        flowPath=col*cliff*branch
        fit=margin*strength*flowPath
        lift[:]+=height*fit
        cover=fade(-69.,-6.,front)*fade(218.,87.,front)*across
        flow[:]=np.maximum(flow,cover*flowPath*fade(-22.,.0,height))
    shelf(CROWN,.965,.31)
    shelf(EAST,.843,.72)

    # Fill the high basin upstream of the two narrow outlets. Exposed
    # ribs divide the toe. The ice joins up again behind the rib before
    # blending into the surveyed crest. Only add ice above the rock.
    lateral,lip,height=np.array(NEVE).T
    u=x+14.*roll+2.86*chisel+1.73*ribs
    t=np.clip(u,lateral[0],lateral[-1])
    lip=PchipInterpolator(lateral,lip)(t)
    depth=z-lip+edge
    end=fade(-215.,-30.,depth)*fade(7300.,7090.,z)
    width=fade(-1940.,-1810.,u)*fade(-1260.,-1400.,u)
    cleft=np.abs(u+1619.+.115*(z-6810.)+6.*np.sin(.019*z))
    gap=.884*(1.-fade(8.,44.,cleft))*fade(6830.,7050.,z)
    fit=width*end*(1.-gap)
    level=PchipInterpolator(lateral,height)(t)-18.+.48*(z-6800.)
    level+=1.02*np.minimum(0.,depth-8.)+6.1*roll+1.74*chisel
    # The rim fractures in a fan as it stretches round the outcrop.
    ridge=.056*(z-.51*x)+.76*np.cos(.048*x+.009*z)+2.33*roll+.48*chisel
    slot=.38*np.cos(.151*x+.06*z)+.63*chisel
    level+=2.6*np.sin(ridge)+1.4*np.sin(.096*x-.023*z+slot)
    level-=6.7*fade(150.,-50.,depth)*np.maximum(0.,np.sin(.08*z-.05*x+slot))**6
    add=fit*np.maximum(0.,level-original-lift)
    # A buried rock step prevents the entire new face from filling up
    # with ice. Flat ledges hold firn, the steeper lip finds its way
    # through the two couloirs and leaves bedrock between them exposed.
    rake=x-.196*(z-6750.)+.063*(original-1100.)+11.2*roll+3.8*chisel
    gorge=fade(59.,13.,np.abs(rake+1673.))
    chute=fade(47.,7.,np.abs(rake+1507.))*fade(6680.,6820.,z)
    clear=fade(36.,-20.,depth-4.71*ribs-2.29*chisel)
    vertical=clear*(1.-np.maximum(gorge,.87*chute))
    steep=fit*vertical*fade(4.,39.,add)
    # Expose darker greywacke below the rim and cleave it on the dip.
    beds=x*.648-z*.11-level+.86*ribs+5.*roll
    escarpment=14.9*np.sin(.082*beds)+7.1*np.sin(.142*beds+.048*x)
    lift[:]+=np.maximum(0.,add*(1.-.312*vertical)+steep*(escarpment+4.2*chisel))
    flow[:]=np.maximum(flow,fit*fade(1.,18.,add)*(1.-.988*vertical))
    rock[:]=np.maximum(rock,steep)

    # The eastern margin of the western tongue rolls over a buried
    # step. It pulls apart transversely first, then into narrow towers
    # where the ice accelerates at the lip. Bend successive fissures
    # across the flow, letting individual slots close before the next.
    along=z-6793.-.691*(x+1558.)
    across=x+1558.+.413*(z-6793.)
    reach=fade(-1830.,-1690.,x)*fade(-1275.,-1450.,x)
    region=fade(-221.,-74.,along)*fade(301.,172.,along)*reach
    strain=region*fade(.22,.86,flow)*fade(9.,47.,lift)
    front=along+20.6*roll+4.12*chisel+.732*ripple
    # Change the wavelength and orientation where neighbouring streams
    # converge on the rock step. Leave quieter areas of compressed firn
    # between fractures.
    upper=fit*fade(-105.,56.,depth)
    arc=upper*(2.51*np.sin(.034*across+1.06*roll)+.93*np.sin(.071*along+.021*z))
    wave=.143*front+1.83*np.sin(.025*front+.44*chisel)+.483*ribs+arc
    breakage=.129*across+.022*front+1.38*chisel+.54*ripple
    gash=1.-fade(.126,.498,np.abs(np.sin(.5*wave)))
    joint=1.-fade(.084,.412,np.abs(np.sin(breakage)))
    cracks=gash*(.816+.21*roll)+1.18*joint*fade(186.,32.,along)
    # Creep closes the slots on flatter ice. Retain the lip and the
    # firn of the upper shelf. Exposed crests and bedrock stay put.
    fracture=fade(-.89,.81,.334*roll+.46*ripple+chisel+.41*ribs)
    slip=(.482+.675*fracture)*(.724+.417*fade(171.,-3.,front))
    step=8.46*np.arctan2(.676*np.sin(wave),1.-.676*np.cos(wave))
    relief=(step-13.6*cracks+2.18*ribs+2.47*ripple)*slip+2.76*chisel
    lift[:]=np.maximum(0.,lift+strain*relief)
    # Creep at the new junction closes the sharpest notches at the
    # foot of the ice. Leave the deep cleft between streams alone.
    surface=original+lift
    chord=.5*(np.roll(surface,1,axis=1)+np.roll(surface,-1,axis=1))
    fill=np.maximum(0.,chord-surface-10.)
    lift+=fill*.72*region*fit*fade(0.,18.,lift)
    # Leave the low talus field unchanged. Ice depth is also available
    # to the material, including where the face is too steep to hold snow.
    bed[:]=original+lift
    mantle=flow*fade(.52,21.,lift)*(1.-fade(.27,.792,rock))
    gravel[patch]*=1.-mantle
    snow[patch]=np.maximum(snow[patch]*(1.-rock),mantle)
    core=fade(-3770.,-3380.,x)*fade(-975.,-1392.,x)*fade(5350.,5640.,z)*fade(7650.,7150.,z)
    ice[patch]=np.maximum(ice[patch]*(1.-.421*core)*(1.-rock),mantle)
