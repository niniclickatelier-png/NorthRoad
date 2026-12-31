"""Icefalls above the central trunk valley.

Fit two hanging glaciers to the high steps below the divide. Coordinates
are metres along the valley across the two lips and the flow descending
to the southwest. The broken rock below the tongues shares their relief.
"""
import numpy as np
from scipy.ndimage import gaussian_filter
from moraine import DX,DS,fade,settle
from divide import section

# Distance across the flow, position of the front.
CIRQUE=[
    (-1440,-206),(-1200,-141),(-987,-190),(-909,-171),
    (-782,-296),(-657,-163),(-537,-184),(-504,31),
    (-423,35),(-321,-292),(-277,-344),(-244,-402),
    (-161,-619),(-91,-723),(-57,-697),(24,-525),
    (143,-489),(180,-409),(307,-373),(493,-356),
    (627,-136),(861,87),
]


def shelf(h,ice,mask,x,s,field,fleck):
    row=slice(*np.searchsorted(s[:,0],[8.23,12.23]))
    col=slice(*np.searchsorted(x,[-2820.,1480.]))
    at=row,col
    X=x[col]+320.
    S=s[row]*1000.-10260.
    H=h[at]
    grit,chip=field[at],fleck[at]
    fold=3.14*gaussian_filter(grit,(47./DS,62./DX))
    warp=5.71*gaussian_filter(grit,(110./DS,141./DX))
    flow=.7*X+.714*S
    run=.714*X-.7*S
    cross=run+.041*flow+17.3*warp+9.6*fold+2.96*grit
    dist=section(CIRQUE,cross)
    up=flow-dist+22.*warp+12.7*fold+3.77*grit
    zone=fade(-1403.,-917.,run)*fade(900.,610.,run)*fade(645.,381.,flow)
    zone*=fade(-610.,-81.,up)
    # Retain angular buttresses beneath the ice and shallow cracks
    # between successive terraces in the upper basin.
    slot=.027*flow+.009*run+1.52*warp+.431*fold
    phase=np.sin(slot+.554*np.sin(.037*cross))
    joint=.117*cross+.015*up+.79*fold+.46*grit
    broken=fade(92.,-71.,up)
    relief=7.61*warp+4.61*fold+2.94*grit+1.19*chip
    relief+=broken*(7.93*grit+3.52*chip+8.61*np.cos(joint))
    # The break in slope retreats where thin fissures have coalesced.
    seam=run-.587*flow+11.*fold+27.*warp
    jointed=.397*np.sin(.023*seam)+.36*np.sin(.048*seam+.004*flow)
    roof=section([(-1280,2239),(-1092,2370),(-957,2404),(-879,2386),
       (-688,2424),(-539,2384),(-465,2321),(-357,2193),(-313,2103),(-176,2092),
       (-74,1998),(-11,2027),(73,2013),(173,1918),(217,1819),(359,1716),
       (478,1596),(596,1536),(793,1284)],cross)
    # A series of irregular steps, an exposed rock fin, then a sag in
    # the bed. Give the tongue room to disperse across the lip.
    base=roof+.187*flow+np.minimum(0.,up)*1.38
    bed=base+relief+11.9*phase-11.7*np.maximum(0.,phase)**9
    bed+=(-.118*flow+45.)*jointed*broken
    # Lower lip in the trough facing the valley, with hanging seracs.
    bar=X+10.*fold+24.*warp
    lip=section([(-1720,-356),(-1472,-514),(-1310,-819),(-1092,-921),
            (-966,-1189),(-812,-1087),(-692,-902),(-533,-993),(-424,-961),
            (-221,-697),(-19,-806),(90,-976),(307,-613),(593,-311)],bar)
    front=S-lip+.207*X+8.4*fold+2.3*grit
    tier=section([(-1820,1536),(-1448,1877),(-1253,1971),(-1074,1866),
         (-830,1861),(-685,1811),(-562,1928),(-397,1852),(-306,1813),(-201,1759),
         (-53,1653),(0,1615),(210,1457),(471,1145)],bar)
    low=tier+.227*front+.786*np.minimum(0.,front)
    low+=7.5*fold+6.14*warp+2.5*grit+1.56*chip+7.9*np.sin(.038*front+.02*X+fold)
    reach=fade(-1713.,-1261.,bar)*fade(413.,168.,bar)*fade(-734.,-114.,front)*fade(116.,-192.,S)
    reach*=fade(426.,883.,low)
    face=fade(85.,-131.,front)
    low+=face*(11.7*grit+5.1*chip+17.*fold+41.*jointed)
    ledge=S+.237*X+27.*warp+14.*fold+3.21*grit
    bedrock=np.sin(.037*ledge+1.251*warp)+.534*np.sin(.052*ledge-.021*X)
    low+=face*(41.*bedrock+16.1*grit)
    primary=np.maximum(bed-H,0.)*zone
    snout=np.maximum(low-H,0.)*reach
    lower=snout>primary
    up=np.where(lower,front,up)
    zone=np.where(lower,reach,zone)
    margin=fade(-2021.,-1851.,S)*fade(-2440.,-2280.,X)*fade(1811.,1500.,S)*fade(1720.,1500.,X)
    add=np.maximum(primary,snout)*margin
    # Broken bedrock supports the shelves. Extend a steep face below
    # the weak side of each lip before cutting through the buttresses.
    # Only the new, mapped icefields act as sources, keeping the nearby
    # original survey and its natural cliffs unchanged.
    factor=1.217/.747
    bed=np.where(add>16.,-(H+add)/factor,0.).astype('f')
    runout=-factor*settle(np.full_like(H,-5000.),bed)
    bank=fade(110.,357.,runout-H)*fade(44.,211.,runout-H-add)
    offset=.053*S+.047*X+.63*fold
    channel=X-.34*S+145.*warp+31.*fold+3.84*grit
    flute=abs(np.sin(.0217*channel+1.33*np.sin(.003*S)))**1.5
    rocks=33.*fold+17.*warp+14.61*grit+6.14*chip+16.*np.sin(offset)
    step=12.*np.tanh(2.8*np.sin(.058*runout+.04*X+fold))
    support=runout+bank*(rocks+step+67.*(flute-.78))
    root=fade(13.,49.,add)
    load=margin*np.maximum(0.,support-H)*(1.-.418*fade(-190.,562.,X))
    add=np.maximum(add,load)
    edge=fade(-84.,64.,H+add-runout)
    transition=fade(6.,65.,load)*fade(44.,-51.,up)
    add+=transition*edge*(9.3*grit+3.8*chip+7.1*fold)
    # Eroded rock ribs exposed between the two principal tongues.
    contact=fade(-191.,84.,up)*fade(339.,-87.,up)*fade(13.,96.,add)
    ravine=fade(.518,.95,flute)
    add-=np.minimum(add,contact*ravine*(19.6+11.7*fold))
    H+=gaussian_filter(add,(4.08/DS,4.08/DX))
    escaped=fade(28.,72.,add)*fade(-116.,-37.,up)*zone*root*(1.-.553*contact*ravine)
    ice[at]=np.maximum(ice[at],escaped*.974)
    mask[at]=np.maximum(mask[at],escaped)
