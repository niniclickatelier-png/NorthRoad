"""Sunward shoulders, hanging ice and truncated spurs on the lake divide.

In the backlit view from the lake, only the shelves which project past
a steeper cliff can see both the sky over the lake and the sun. Retain
the change in the terrain itself, so the result turns in parallax and
casts into the gullies.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter
from moraine import fade,DX,DS,settle


def section(points,coordinate):
    marks=np.asarray(points, dtype='f')
    along=np.clip(coordinate,marks[0,0],marks[-1,0])
    return PchipInterpolator(marks[:,0],marks[:,1])(along).astype('f')


# Across the ice, from the eastern saddle to the western arête.
CROWN=[
    (-1330,879),(-887,1177),(-743,1341),(-687,1288),(-575,1359),
    (-417,1251),(-263,1448),(-234,1398),(-168,1465),(-105,1507),(-79,1444),(54,1590),(146,1688),
    (216,1610),(299,1594),(476,1408),(598,1413),(1000,1135),
]
LIP=[
    (-1450,-48),(-1030,-64),(-788,-206),(-645,-544),(-471,-437),
    (-397,-276),(-303,-394),(-126,-496),(-33,-344),(101,-390),
    (254,-243),(396,-306),(714,87),(1064,183),
]


def divide(h,ice,mask,x,s,field,fleck):
    row=slice(*np.searchsorted(s[:,0],[13.19,18.59]))
    col=slice(*np.searchsorted(x,[3065.,6992.]))
    at=np.s_[row,col]
    X=x[col]
    Z=s[row]*1000.
    H=h[at]
    a,b=field[at],fleck[at]
    cut=.700*(Z-16000.)-.714*(X-4650.)
    up=.714*(Z-16000.)+.700*(X-4650.)
    rough=gaussian_filter(a,(53./DS,62./DX))*3.4
    warp=gaussian_filter(a,(149./DS,107./DX))*5.1
    bed=cut+17.4*warp+10.3*rough+3.1*a
    u=up-section(LIP,bed)+6.82*a+3.*b
    margin=fade(-1289.,-735.,cut)*fade(938.,526.,cut)
    margin*=fade(1047.,537.,up)*fade(-387.,-19.,u)
    lip=fade(73.,-86.,u)
    y=section(CROWN,bed)+.237*up+np.minimum(u,0.)*.623
    # Break the arête into facets between deep seams in the rock.
    joint=cut+.417*up+7.14*rough
    teeth=np.abs(np.sin(.019*joint-.0071*up+.52*warp))
    y+=31.*(teeth-.57)-16.*(1.-teeth)**4+5.19*np.sin(joint*.089+.041*up)
    # Long crevasses turn into icefalls where the top crosses a lip.
    y+=6.14*warp+3.17*rough
    y-=16.2*np.exp(-((bed+71.)/23.)**2)+19.7*np.exp(-((bed-197.)/33.)**2)
    y+=lip*(15.*rough+7.9*np.sin(.067*cut+.0054*up+1.84*warp))
    y+=(2.12+10.1*lip)*a+(1.47+4.1*lip)*b
    # An oblique bench of persistent ice spilling out on the opposite
    # side of a protruding blade of bedrock.
    run=bed-.073*up-52.
    tip=section([(-896,-320),(-609,-728),(-514,-783),(-413,-614),(-252,-697),
                 (-180,-983),(0,-789),(149,-526),(234,-612),(446,-371)],run)
    front=up-tip+32.*rough+10.1*a
    tongue=fade(-876.,-581.,run)*fade(431.,237.,run)*fade(-366.,21.,front)
    tongue*=fade(-64.,-241.,up)*fade(3597.,3832.,X)
    slant=section([(-890,974),(-606,1189),(-439,1253),(-371,1163),(-247,1259),
                   (-98,1396),(-38,1358),(153,1455),(318,1255),(455,1179)],run)
    tier=slant+108.+.279*(up+381.)+.686*np.minimum(front,0.)
    tier+=9.62*rough+4.51*a+2.1*b
    shoulder=tongue*np.maximum(0.,tier-H)
    overlap=fade(-14.,53.,shoulder-margin*np.maximum(0.,y-H))
    cap=gaussian_filter(np.maximum(shoulder,margin*np.maximum(y-H,0.)),(4.74/DS,4.74/DX))
    # Broad hanging basin with a stream projected beyond the buttresses.
    # Break the lower ablation zone on the lip of the second step.
    across=cut-.084*(up+1083.)+8.96*rough+29.63*warp+3.56*a
    edge=section([(-1390,-629),(-1060,-829),(-896,-1458),(-826,-1498),(-747,-1811),
                  (-653,-2136),(-580,-1971),(-479,-1793),(-413,-1729),(-304,-1728),
                  (-186,-1589),(-131,-1563),(-72,-1233),(127,-732),(612,-276)],across)
    down=up-edge+11.*rough+4.37*a
    apron=fade(-1467.,-927.,across)*fade(195.,-58.,across)
    apron*=fade(-369.,-9.,down)*fade(181.,-163.,up)
    cross=section([(-1214,949),(-1005,1009),(-923,1071),(-833,1059),(-796,1104),(-709,1089),(-661,1118),(-541,1142),
                   (-433,1194),(-373,1174),(-263,1188),(-142,1234),(-9,1251),(104,1188)],across)
    mantle=cross+.274*(up+1121.)+.813*np.minimum(down,0.)
    vein=up+.129*cut+91.*warp+31.*rough+4.8*a
    strain=fade(-822.,-1604.,vein)
    mantle+=24.*fade(-947.,-797.,vein)-21.*fade(-1216.,-1315.,vein)
    mantle-=fade(-408.,-699.,across)*(61.*fade(-956.,-1096.,vein)+56.*fade(-1201.,-1337.,vein))
    mantle+=5.16*warp+2.15*rough+(1.18+2.37*strain)*a+(.82+2.41*strain)*b
    # A resistant rib running through the shelf. Its shoulders split
    # the ice into a projecting tongue and a shallower hanging lobe.
    joint=across+.087*(up+809.)+623.+6.84*a+32.46*rough+43.2*warp
    reach=fade(-2088.,-1371.,up)*fade(-492.,-963.,up)
    width=31.+143.*fade(-582.,-1246.,up)
    rock=reach*fade(1.237,.576,np.abs(joint)/width)
    ribs=9.03*np.abs(np.sin(.121*joint+.042*up+.39*b))+4.57*a
    outcrop=np.maximum(0.,91.-np.abs(joint)*.763)
    mantle+=rock*(outcrop+21.+ribs)
    # The smaller western tributary runs down a fault between two
    # bare ribs before it turns into an ice cliff.
    spurline=across+257.-.231*(up+1269.)+7.62*rough+14.3*warp
    groove=fade(-1816.,-1632.,up)*fade(-471.,-925.,up)
    hollow=fade(258.,27.,np.abs(spurline))*groove
    mantle-=84.*hollow
    rim=fade(116.,52.,np.abs(spurline-138.))*groove
    rock=np.maximum(rock,rim)
    mantle+=rim*(58.+3.77*a+7.85*rough)
    # Shadowed breaks at the front of the icefall propagate into
    # transverse crevasses, oblique across the outside of the bend.
    bedline=.039*up+.011*cut+.217*a+.934*rough-.41*warp
    cracks=1.-np.abs(np.sin(bedline+.39*np.sin(.036*across)))
    mantle-=(2.+14.9*strain)*cracks**4
    mantle+=strain*(6.31*np.abs(np.sin(.061*across-.018*up+1.217*a))-2.43)
    apronRise=apron*np.maximum(0.,mantle-H)
    shelfIce=apron*fade(-81.,4.,down)*fade(-23.,13.,apronRise-cap)
    cap=np.maximum(gaussian_filter(apronRise,(3.47/DS,3.47/DX)),cap)
    # On its east side the bed drops into a lower transverse trough.
    # Several steps here hold ice below the main glacier terminus.
    trough=cut-.233*(up+1952.)+19.*rough+11.7*warp+4.9*a
    ledge=section([(-1270,-1667),(-1090,-1762),(-972,-1981),(-861,-2192),
                   (-766,-2102),(-673,-2234),(-551,-2137),(-466,-1787),(-231,-1521)],trough)
    slope=section([(-1283,553),(-1062,634),(-992,628),(-891,713),(-757,746),
                   (-681,732),(-604,785),(-516,841),(-406,825),(-241,891)],trough)
    lower=up-ledge+8.1*a+35.*warp
    step=fade(-1277.,-986.,trough)*fade(-361.,-541.,trough)
    step*=fade(-1303.,-1621.,up)*fade(-317.,-27.,lower)*fade(3450.,3682.,X)
    troughline=up+.186*cut+32.16*rough+.72*b
    face=slope+.273*(up+1991.)+1.08*np.minimum(0.,lower)
    face+=.71*ribs+2.89*b+5.16*rough+2.16*a+24.*fade(-2136.,-2057.,troughline)
    face-=19.1*cracks**4
    bench=step*np.maximum(0.,face-H)
    cap=np.maximum(cap,gaussian_filter(bench,(3.36/DS,3.36/DX)))
    ledgeIce=step*fade(-63.,17.,lower)*fade(-72.,2.,bench-cap)*fade(715.,818.,face+19.*a+4.32*b)
    # Match the feet of the new hanging valleys to jointed bedrock,
    # extending buttresses beneath the upper ice. Propagate a cone
    # envelope with a 49-degree face along axes and diagonals.
    relief=H+cap
    cutover=fade(3306.,3728.,X+36.*rough+19.8*warp+9.4*a)*fade(13.24,13.88,s[row])*fade(18.51,17.63,s[row])
    level=fade(24.,106.,cap)
    seed=np.where(level>.02,relief,0.)
    gain=1.142/.747
    flank=-gain*settle(np.full_like(seed,-12000.),-seed/gain)
    expand=np.maximum(0.,flank-relief)
    step=fade(14.,147.,expand)
    # Flute the exposed front along the dip of the local beds.
    planes=cut-.542*up+21.*warp+3.7*rough+1.57*a
    strike=planes*.0164+.314*np.sin(.0094*up)+.27*a
    broad=np.abs(np.sin(strike))-.571
    joints=np.abs(np.sin(.048*planes-.023*up+1.643*np.sin(strike)))-.45
    fold=53.21*broad+22.34*joints+9.67*rough+7.62*a+6.146*b+14.4*warp
    ribs=step*fold
    dark=cutover*np.maximum(0.,expand+ribs)
    H[:]=relief+dark
    spread=margin*fade(-67.,41.,y-H+cap)*fade(790.,1200.,H)
    frost=spread*fade(.052,.773,1.-lip+.17*a+.082*b)
    frost=np.maximum(frost,tongue*overlap*fade(-.16,.39,front*.0042+.18*a+.09*b))
    frost=np.maximum(frost,shelfIce)
    frost*=1.-rock
    frost*=fade(-64.,145.,down+42.*rough+10.31*a+117.*(1.-apron))
    frost=np.maximum(frost,ledgeIce)
    mask[at]=np.maximum(mask[at],.803*frost)
    ice[at]=np.maximum(ice[at],.91*frost)

    spur(h,x,s,field,fleck)


# The truncated end of the nearer wall is low and free of snow.
SHOULDER=[
    (-882,256),(-739,362),(-600,373),(-537,403),(-475,424),
    (-409,387),(-346,429),(-262,443),(-192,414),(-121,475),
    (-63,512),(24,533),(79,547),(149,621),(207,575),
    (271,522),(343,493),(449,447),(537,471),(659,363),(825,305)
]
TIP=[
    (-860,-63),(-677,-33),(-538,-121),(-407,-63),(-297,-128),
    (-174,-184),(-107,-156),(-56,-237),(69,-191),(156,-285),
    (291,-93),(362,84),(467,51),(674,-142),(897,66)
]


def spur(h,x,s,field,fleck):
    row=slice(*np.searchsorted(s[:,0],[9.08,11.672]))
    col=slice(*np.searchsorted(x,[2391.,4351.]))
    at=np.s_[row,col]
    X=x[col]
    Z=s[row]*1000.
    H=h[at]
    a,b=field[at],fleck[at]
    cut=.700*(Z-10250.)-.714*(X-3150.)
    up=.714*(Z-10250.)+.700*(X-3150.)
    bed=cut+10.8*np.sin(up*.014-.003*cut)+1.8*a
    u=up-section(TIP,bed)+6.2*a+1.9*b
    margin=fade(-862.,-466.,cut)*fade(791.,551.,cut)
    margin*=fade(692.,203.,up)*fade(-303.,-9.,u)*fade(136.,287.,H)*fade(2762.,3089.,X)
    face=fade(12.,-139.,u)
    y=section(SHOULDER,bed)+.228*up+np.minimum(u,0.)*.512
    y+=(1.52+3.27*face)*a+(1.33+1.98*face)*b
    y+=face*(7.43*np.sin(.065*cut+.011*up)+5.34*np.sin(.142*bed-.005*up))
    cap=gaussian_filter(margin*np.maximum(y-H,0.),(3.91/DS,3.91/DX))
    H+=cap
