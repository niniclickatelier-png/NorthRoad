"""The outer moraine at the mouth of the valley.

Fit a piece of the BX15 survey below the approach to the lake. A single
transform maps both elevation and vegetation, even where the original
lake bed and the river cut have been replaced by the game valley.
"""
import numpy as np
from scipy.ndimage import map_coordinates, gaussian_filter
from sources import DEM
from moraine import fade, runoff


def register(x,s):
    # Metres east and south of the NW corner of BX15_5000_1008.
    # Turn the crest into the trough and compress it across the flats.
    a=x+429.
    b=s-3439.
    east=756.+1.073*a+.829*b
    south=1788.+.598*a-.773*b
    weight=fade(-937.,-598.,x)*fade(-71.,-123.,x)
    weight=weight*fade(2798.,3073.,s)*fade(4100.,3776.,s)
    return east,south,weight*fade(5.,143.,east)


def terminal(h,x,km,drain,gravel,vegetation,field,fleck):
    rows=slice(*np.searchsorted(km[:,0],(2.71,4.19)))
    cols=slice(*np.searchsorted(x,(-990.,-48.)))
    area=rows,cols
    s=km[rows]*1000.
    east,south,extent=register(x[cols],s)
    dem=np.load(DEM/'BX15.npy',mmap_mode='r')
    source=map_coordinates(dem,[4050+south/8-.5,2100+east/8-.5],order=1,mode='nearest')
    grit=1.94*field[area]+1.03*fleck[area]
    fold=gaussian_filter(field[area],4.31)
    reach=x[cols]+.172*(3510.-s)+25.*fold+1.76*grit
    spur=fade(-56.,-387.,reach)
    col=fade(-252.,-105.,x[cols])*fade(3197.,3463.,s)
    ledge=fade(158.,61.,abs(s-3629.+28.*fold))
    toe=fade(-68.,-174.,x[cols])
    # The outer bend of the river pared down the end of the ridge.
    # Leave a lower spur of glacial debris between the two outlets.
    rock=(source-743.)*(.217+.739*spur)+grit
    rock+=14.1*fold+7.6*gaussian_filter(fleck[area],1.86)
    rock+=col*(17.+32.*ledge+4.6*fold)
    rock-=fade(128.,24.,abs(reach+575.))*21.
    bank=-x[cols]-62.-.057*(3712.-s)+10.*fold
    repose=.43*bank+6.47*fold+1.3*grit
    cap=repose+.25*np.maximum(0.,bank-86.)
    mix=fade(-33.,29.,rock-cap)
    rock+=mix*(cap-rock)
    rock-=11.*(1.-toe)
    face=np.maximum(rock,h[area])
    mask=extent*fade(-13.,21.,rock-h[area])
    flux=runoff(gaussian_filter(face,.811))
    gullies=fade(1.23,6.42,np.log(np.maximum(1.,flux)))
    attack=3.57*gullies+13.8*gaussian_filter(gullies,2.84)
    h[area]+=mask*np.maximum(0.,face-attack-h[area])
    gravel[area]*=1.-mask
    drain[area]+=mask*(gullies-drain[area])
    vegetation[area]+=mask*(.681-vegetation[area])


def register_spur(x,s):
    # The next headland beyond the crossing. Carry the fall line of
    # BX15_5000_1010 across the slumped toe facing this part of the road.
    south=815.-.998*(s-4850.)-.616*(x+193.)
    east=1180.+1.48*x-.392*(south-568.)
    extent=fade(-873.,-569.,x)*fade(-71.,-207.,x)
    extent=extent*fade(4066.,4557.,s)*fade(5690.,5330.,s)
    extent*=fade(5.,196.,east)*fade(5.,132.,south)
    return east,south,extent


def bank(h,x,km,drain,gravel,vegetation,field,fleck):
    rows=slice(*np.searchsorted(km[:,0],(4.02,5.75)))
    cols=slice(*np.searchsorted(x,(-980.,-14.)))
    area=rows,cols
    s=km[rows]*1000.
    east,south,extent=register_spur(x[cols],s)
    dem=np.load(DEM/'BX15.npy',mmap_mode='r')
    sample=map_coordinates(dem,[4050+south/8-.5,2700+east/8-.5],order=1,mode='nearest')
    datum=715.-24.*fade(570.,1722.,south)
    debris=np.maximum(sample-datum,0.)
    rough=2.13*field[area]+1.04*fleck[area]
    spur=x[cols]
    rib=field[area]
    fold=gaussian_filter(rib,4.18)
    edge=fade(-123.,-307.,spur-.12*(s-4716.)+21.*fold)
    exposure=fade(5409.,5001.,s)*fade(4178.,4485.,s)
    height=(.358+.197*edge)*exposure+.469*(1.-exposure)
    shoulder=debris*height+14.+rough+6.31*fold
    # Two chutes carve the crest before spreading loose material
    # down the older, rounded shoulder.
    length=spur+476.
    bend=s+length*.587-4927.+34.*fold+3.44*rib
    width=43.+.231*np.maximum(0.,length)
    fall=fade(-134.,47.,length)*fade(419.,303.,length)
    split=fade(1.28,.074,np.minimum(abs(bend)/width,abs(bend-211.-.07*length)/(.644*width)))
    shoulder-=fall*split*(36.+7.4*fold)
    flux=runoff(gaussian_filter(shoulder,.824))
    gully=fade(1.1,6.72,np.log(np.maximum(1.,flux)))
    weathered=shoulder-4.3*gully-14.8*gaussian_filter(gully,2.39)
    weight=extent*fade(-36.,11.,weathered-h[area])
    h[area]+=weight*np.maximum(weathered-h[area],0.)
    gravel[area]*=1.-weight
    drain[area]+=weight*(gully-drain[area])
    vegetation[area]+=weight*(.676-vegetation[area])


def foothills(x,s,data):
    # B is reserved for the confidence of the two surface surveys.
    rows=slice(*np.searchsorted(s[:,0],(2680.,5744.)))
    cols=slice(*np.searchsorted(x[0],(-2048.,-17.)))
    data[rows,cols,2]=0.
    register_cover(x,s,data,'BX15_5000_1008',register,(2680.,4200.))
    register_cover(x,s,data,'BX15_5000_1010',register_spur,(4020.,5744.))


def register_cover(x,s,data,key,projection,limits):
    from icefields import CACHE,source
    source(key)
    aerial=np.load(CACHE/(key+'.npy'),mmap_mode='r')
    rows=slice(*np.searchsorted(s[:,0],limits))
    cols=slice(*np.searchsorted(x[0],(-1010.,-22.)))
    east,south,weight=projection(x[:,cols],s[rows])
    grid=[south/1.2-.5,east/1.2-.5]
    red,green,blue=[map_coordinates(band.astype('f'),grid,order=1,mode='nearest') for band in aerial]
    # Remove the lighting in the orthophoto. Keep local crown contrast,
    # breaks in the scrub where shingle shows through and the footprint.
    density=np.log(1.+.29*red+.58*green+.13*blue)
    mean=gaussian_filter(density,8.3)
    detail=density-gaussian_filter(density,1.47)
    fold=density-mean
    neutral=fade(14.,3.,gaussian_filter(green-blue,1.62))
    pale=fade(4.16,4.77,mean+.21*neutral+.21*fold)
    contrast=.5+.49*np.tanh(2.42*detail+1.33*fold+.65*(mean-4.12))
    chart=data[rows,cols]
    chart[:,:,0]+=weight*(contrast-chart[:,:,0])
    chart[:,:,1]+=weight*(pale-chart[:,:,1])
    chart[:,:,2]=np.maximum(weight,chart[:,:,2])
