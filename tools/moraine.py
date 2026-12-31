"""Geomorphic finishing for the resampled alpine DEM.

All horizontal dimensions are metres. Route drainage, lower the active
channels and form loose talus beneath the heads of the steepest gullies.
Store deposition, denudation and glacial flow for use by the renderer.
"""
from pathlib import Path
import numpy as np
from numba import njit, prange
from scipy.ndimage import gaussian_filter, maximum_filter
from PIL import Image
DX, DS=7.03125,5.2734375

def fade(a,b,x):
    f=np.clip((x-a)/(b-a),0.,1.)
    return f*f*(3.-2.*f)

@njit(cache=True)
def runoff(height):
    # Topologically sort by quarter-metre contour. Distribute catchment
    # area over downhill edges in proportion to their cubed gradient.
    nr,nc=height.shape
    count=np.zeros(16385,np.int32)
    level=(np.maximum(height,0.)*4.).astype(np.int32)
    for i in range(1,nr-1):
        for j in range(1,nc-1):count[level[i,j]+1]+=1
    for i in range(1,len(count)):count[i]+=count[i-1]
    order=np.empty(count[-1],np.int32)
    for i in range(1,nr-1):
        for j in range(1,nc-1):
            k=level[i,j]
            order[count[k]]=i*nc+j
            count[k]+=1
    out=np.ones_like(height)
    dx=(-1,0,1,1,1,0,-1,-1)
    dy=(1,1,1,0,-1,-1,-1,0)
    weight=np.empty(8,np.float32)
    step=np.array([1./np.hypot(dx[i]*DX,dy[i]*DS) for i in range(8)])
    for q in range(order.size-1,count[0]-1,-1):
        i=order[q]//nc
        j=order[q]%nc
        total=0.
        for k in range(8):
            rise=max(0.,level[i,j]-level[i+dy[k],j+dx[k]])*step[k]
            f=rise*rise*rise
            total+=f
            weight[k]=f
        if total>.00001:
            water=out[i,j]/total
            for k in range(8):out[i+dy[k],j+dx[k]]+=weight[k]*water
    return out


def outwash(h,base,flow,noise,wall,x,s):
    # Nucleate fans at active gullies. Closely spaced mouths form a
    # single apron. Fan fronts follow rather than dam the valley floor.
    ny,nx=np.gradient(gaussian_filter(base,6.),DS,DX)
    slope=np.hypot(nx,ny)
    head=flow*fade(.326,.78,slope)*fade(150,451,h)*fade(1100,724,h)*wall
    concave=np.maximum(0,gaussian_filter(h,3.6)-h)
    rank=gaussian_filter(head,1.48)*(.77+.46*fade(0,12,concave))
    maxima=maximum_filter(rank,size=(34,26))
    anchors=np.argwhere((rank>.224)&(rank>=maxima))
    rng=np.random.default_rng(1181)
    saved=h.copy()
    fans=np.zeros_like(h)
    texture=np.zeros_like(h)
    for i,j in anchors:
        gx=-nx[i,j]/slope[i,j]
        gy=-ny[i,j]/slope[i,j]
        if gx*x[i,j]>0.25*abs(x[i,j]):continue
        if np.hypot(s[i,0]-7.,x[i,j]*.001)>12.:continue
        lift=h[i,j]
        width=rng.uniform(.19,.412)
        reach=min(lift*2.55,1835.)
        fall=rng.uniform(.534,.736)
        curve=rng.uniform(-.093,.093)
        u0,v0=min(i,i+round(gy*reach/DS)),min(j,j+round(gx*reach/DX))
        u1,v1=max(i,i+round(gy*reach/DS)),max(j,j+round(gx*reach/DX))
        n=int(reach*(width+.12)/DS+4)
        r=np.s_[max(0,u0-n):u1+n,max(0,v0-n):v1+n]
        y,z=np.ogrid[max(0,u0-n):min(h.shape[0],u1+n),max(0,v0-n):min(h.shape[1],v1+n)]
        u=(z-j).astype('f')*DX
        v=(y-i).astype('f')*DS
        along=gx*u+gy*v
        cross=gx*v-gy*u+curve*along**2/reach
        jitter=noise[r]
        span=abs(cross+9.*jitter)/(24.+width*np.maximum(0.,along))
        inside=fade(1.26,.45,span)*fade(-25,72,along)
        if not inside.any():continue
        drop=fall*np.sqrt(along*along+cross*cross)*(.799+.31*np.exp(-np.maximum(0.,along)*.00321))
        cone=lift-drop+4.8*jitter
        diff=cone-h[r]
        thickness=fade(-91.,-9.,diff)*fade(212.,116.,diff)
        cover=inside*thickness*fade(8,66,cone)*fade(18,47,h[r])*wall[r]
        weight=cover*(1.-.66*fans[r])
        ridges=np.sin(67*cross/(79+np.maximum(0,along))+.83*jitter)
        rock=cone+.96*ridges+.53*noise[r]
        h[r]+=weight*(rock-h[r])*.867
        fans[r]=np.maximum(fans[r],cover)
        texture[r]+=weight*(.5+.36*ridges)
    # The apron cannot maintain a vertical edge where a radial channel
    # meets a neighbouring cut. Start with the actual terrain, then spill
    # the excess downslope until no cell exceeds the angle of repose.
    base=saved
    floor=base+np.clip(h-base,-14.,0.)
    loose=settle(floor,np.maximum(floor,h))
    ny,nx=np.gradient(gaussian_filter(loose,1.63),DS,DX)
    stable=fade(1.04,.699,np.hypot(nx,ny))
    fans*=stable*(.43+.57*fade(1.,12.,loose-floor))
    h[:]=loose
    return fans,texture

@njit(inline='always')
def bedrock(a,x,y):
    i,j=int(np.floor(x)),int(np.floor(y))
    u,v=x-i,y-j
    x0,x1=i&511,(i+1)&511
    y0,y1=j&511,(j+1)&511
    return (a[y0,x0]*(1-u)+a[y0,x1]*u)*(1-v)+(a[y1,x0]*(1-u)+a[y1,x1]*u)*v

@njit(parallel=True,cache=True)
def scarps(a,h,scale,ice):
    # Cut the upper greywacke into steep joint sets, with a shallower dip
    # across the beds. Keep the ridge profile angular. In the glacier
    # we get transverse fissures and broken blocks above the steeper lips.
    for i in prange(h.shape[0]):
        for j in range(h.shape[1]):
            amount=scale[i,j]
            if amount<.005:continue
            x,s,y=j*DX,i*DS,h[i,j]
            u=.71*x-.697*s
            v=.697*x+.71*s
            lift=93.*bedrock(a,u*.0017,v*.00082)
            strike=y+.316*u-.132*v+lift
            a1=u+.31*y-.21*lift
            b1=v-.46*y+.16*lift
            base=bedrock(a,a1*.0054,b1*.0091)
            fold=bedrock(a,b1*.0063,strike*.029)
            slab=bedrock(a,(a1+19*base)*.0151,(strike+.36*v)*.0048)
            split=bedrock(a,b1*.022,strike*.0067)
            joint=bedrock(a,(u+.097*y)*.0131,(v+.33*u-.34*y)*.0115)
            ledge=bedrock(a,(u-.67*v)*.00174,(strike-.6*lift)*.01751)
            face=26.*np.tanh(2.84*base)+21.86*np.tanh(4.3*slab)
            face+=14.7*np.tanh(5.2*ledge)+7.94*fold+6.38*split
            face-=18.34*max(0.,1.-9.67*abs(joint-.137))
            face+=8.4*bedrock(a,x*.0546,s*.0423)
            # Break a broad rolling ice front into blue crevasses.
            cross=bedrock(a,a1*.0045,(y+.034*u-.12*v)*.038)
            stress=bedrock(a,x*.05,s*.045)
            shear=bedrock(a,u*.0154,v*.0108)
            rift=max(0.,1.-6.2*abs(cross-.04+.075*stress))
            serac=12.7*cross-26.8*rift+6.8*stress+13.6*np.tanh(4.*shear)
            f=ice[i,j]
            h[i,j]+=amount*(face*(1.-f)+serac*f)
    return h

@njit(cache=True)
def settle(rock,loose):
    # Solve the angle-of-repose constraint along both contours and
    # diagonals. An unstable deposit can shed material down to bedrock.
    # Four sweeping orders propagate each new ceiling out to the toes.
    a=.747*DX
    b=.747*DS
    c=.747*np.hypot(DX,DS)
    for t in range(8):
        dx=1 if t%2==0 else -1
        dy=1 if t%4<2 else -1
        nr,nc=loose.shape
        for row in range(1,nr-1):
            y=row if dy==1 else nr-1-row
            for col in range(1,nc-1):
                x=col if dx==1 else nc-1-col
                if loose[y,x]<=rock[y,x]:continue
                side=min(loose[y,x-dx]+a,loose[y-dy,x]+b)
                diagonal=c+min(loose[y-dy,x-dx],loose[y-dy,x+dx])
                loose[y,x]=max(rock[y,x],min(loose[y,x],side,diagonal))
    return loose

def scree_cones(h,gravel,field,fleck,flow):
    # Broad, merged fans at the opening of the trough. Controls mark
    # the gully mouth, distal toe and spread in the survey, all in metres.
    # Different gullies have different bedding, gradient and catchment.
    chutes=[
        (-772,929,-432,487,.384),(-678,1007,-473,723,.114),
        (-679,1116,-331,870,.354),(-581,1186,-324,1030,.317),
        (-643,1512,-326,1742,.33),(-602,1572,-345,1901,.314),
        (-766,1890,-312,2146,.418),(-929,2437,-458,2812,.352),
        (-843,2521,-547,2881,.172),(-907,4065,-426,3588,.301),
        (750,2965,383,2491,.342),(684,3176,309,2816,.184),
        (825,3446,321,3278,.32),(1014,3656,456,3859,.35),
        (1247,3911,816,4451,.396),(1661,4410,961,4330,.36),
        (1824,4885,1417,5387,.237)]
    deposited=np.zeros_like(h)
    reference=gaussian_filter(h,4.31)
    for j,(x,z,end,stop,spread) in enumerate(chutes):
        ux,uz=end-x,stop-z
        run=np.hypot(ux,uz)
        ux/=run
        uz/=run
        col=round(x/DX)+1536-416
        row=round((z+8100)/DS)-1100
        outlet=reference[row,col]
        receiver=max(11.,reference[round((stop+8100)/DS)-1100,round(end/DX)+1536-416])
        pitch=min(.684,max(.487,(outlet-receiver)/run))
        high=min(outlet+13.,receiver+pitch*run+24.)
        if high<125:continue
        rows,cols=round(run*1.36/DS),round(run*1.36/DX)
        r=np.s_[row-rows:row+rows+1,col-cols:col+cols+1]
        a,b=np.ogrid[-rows:rows+1,-cols:cols+1]
        along=(a*(DS*uz)+b*(DX*ux)).astype('f')
        side=(a*(DS*ux)-b*(DX*uz)).astype('f')
        wiggle=field[r]
        grit=fleck[r]
        depth=np.maximum(along,0.)
        t=depth/run
        distance=np.abs(x+b*DX)
        # Roll the foot and bleed it into the wash; remnant ribs and soft
        # gully walls accumulate on either side of a narrower central run.
        arc=side+4.*wiggle+13.*np.sin(t*5.1+.47*j)*t
        azimuth=arc/(45.+depth)
        width=17.1+spread*depth*(.913+.17*np.sin(2.37*t+1.1*j))
        span=np.abs(arc+1.97*grit)/width
        extent=fade(-37.,68.,along)*fade(1.26,.53,span)*fade(1.161,.826,t)
        # Repeated avalanches emerge on opposite sides of an old rib.
        # Shallow channels widen away from their source and bend where
        # they cross the remains of an earlier fan.
        deposit=high-pitch*np.hypot(depth,side)*(1.179-.133*t)
        light=(1.-np.abs(np.sin(azimuth*22.+.114*wiggle+.57*j)))**1.29
        wash=np.cos(azimuth*39.+.071*grit+.274*wiggle+1.38*j)
        rib=np.sin(azimuth*14.-.17*wiggle+.92*j)
        forking=fade(-.64,.42,rib+.084*wiggle+.141*grit)
        material=deposit-6.46*light+1.72*wash+1.27*wiggle+.636*grit
        thickness=material-reference[r]
        extent*=fade(-48.,9.,thickness)*fade(-24.,47.,deposit)*fade(214.,346.,distance)
        extent*=fade(-44.,11.,reference[r])
        bed=h[r].copy()
        # Cut the gully back into unweathered rock before the slide.
        scoured=bed+extent*np.maximum(-27.,np.minimum(0.,material-bed-5.))
        # A finite supply of gravel. On the open flats unlimited fill
        # looks like a heap detached from the cliff that shed it.
        feed=fade(.956,.034,t)*fade(-51.,93.,depth)+.21*fade(1.,.24,t)
        feed*=fade(14.,61.,reference[r])
        demand=np.maximum(0.,material-scoured)
        reach=np.minimum(demand,5.+feed*(32.+15.*forking))*extent
        load=reach*(.613+.431*forking)
        loose=settle(scoured,scoured+load)
        amount=fade(1.94,13.,loose-scoured)
        dust=fade(-27.,18.,thickness)*extent
        cover=np.maximum(dust*.619,amount)
        debris=grit*.421+wiggle*1.61+1.03*wash-2.86*light+1.91*rib
        terrace=gaussian_filter(loose,2.36)
        h[r]=loose+cover*(debris+.79*(terrace-loose))
        detail=.549+.131*wash+.124*wiggle-.217*light+.066*grit+.208*forking
        deposited[r]=np.maximum(deposited[r],cover*detail)
        flow[r]+=cover*(.142+.381*light-flow[r])
    return np.maximum(gravel,deposited)


def basins(h,masks,out):
    # Include one shoulder outside the sightline for gentle transitions.
    rect=np.s_[1100:4952,416:2632]
    surface=h[rect].copy()
    initial=surface.copy()
    m=masks[rect]
    x=(np.arange(416,2632,dtype='f')-1536)*DX
    s=(np.arange(1100,4952,dtype='f')[:,None]*DS-8100)*.001
    centre=3150*fade(4.6,13.8,s)*fade(23.4,15.2,s)
    pos=x-centre
    distance=np.abs(pos)
    weight=fade(-1.612,1.1,s)*fade(17.,12.931,s)*fade(7620,5170,np.abs(x))
    occlusion=fade(96.,241.,distance)*fade(9.,87.,initial)
    wall=weight*occlusion
    # On the shoulders, roughen and unroof the ridges that the road
    # cutting flattened. Keep the ascent, mountain pass and lake bed fixed.
    shoulders=fade(3341.,821.,distance)*fade(1254.,594.,initial)*wall
    uplift=shoulders*(.198+.173*fade(730.,245.,initial))+.052*wall
    surface*=1.+uplift
    random=np.random.default_rng(502369)
    def fbm(freq):
        v=gaussian_filter(random.standard_normal(surface.shape,dtype='f'),freq)
        return v/v.std()
    fleck=fbm(.946)
    field=fbm(3.174)
    ny,nx=np.gradient(gaussian_filter(surface,1.29),DS,DX)
    incline=np.hypot(ny,nx)
    unroof=fade(.177,.629,incline)*wall
    surface+=(1.43*fleck+3.48*field)*unroof
    del nx,ny
    runoff_field=runoff(gaussian_filter(surface,1.096))
    flux=np.log(np.maximum(1,runoff_field))
    drain=fade(1.25,7.34,flux)
    gully=gaussian_filter(drain,2.15)
    field_channel=.17*drain+.36*gully+.47*gaussian_filter(drain,5.17)
    base=surface.copy()
    surface-=(field_channel*56.1+21.6*gully)*(unroof+.23*wall)
    fans,streaks=outwash(surface,base,drain,field+.39*fleck,wall,pos,s)
    del base,field_channel,runoff_field
    # Debris follows less incised stream beds onto rock fans.
    sediment=(.69*fade(.093,.368,gully)+.31*drain)*fade(991,540,surface)
    slope=fade(.19,.48,incline)*fade(1.24,.66,incline)
    loose=wall*sediment*slope*(.49+.19*field+.17*fleck)
    gravel=np.maximum(fans,loose)
    m[:,:,2]*=1.-fade(.07,.593,gravel)
    ice,crevasse=snowfield(surface,m,wall,field,fleck,drain)
    # Preserve smooth aprons under the fractured rock face.
    rise=fade(.26,.94,incline)*fade(76.,616.,surface)*wall
    broken=rise*(1.-.954*fade(.097,.617,gravel))
    surface=scarps(random.uniform(-.5,.5,(512,512)).astype('f'),surface,broken,ice)
    gravel=scree_cones(surface,gravel,field,fleck,drain)
    from eastern import spur
    spur(surface,x,s,drain,gravel,m[:,:,2],field,fleck)
    from terminal import terminal,bank
    terminal(surface,x,s,drain,gravel,m[:,:,2],field,fleck)
    bank(surface,x,s,drain,gravel,m[:,:,2],field,fleck)
    from piedmont import apron
    apron(surface,gravel,m[:,:,2],field,fleck,drain,pos,s,out)
    from lakeside import escarpment
    escarpment(surface,gravel,m[:,:,2],drain,pos,s,field,fleck)
    from icefalls import icefalls
    icefalls(surface,ice,m[:,:,1],gravel,field,fleck,x,s)
    from headwall import shelf
    shelf(surface,ice,m[:,:,1],x,s,field,fleck)
    from divide import divide
    divide(surface,ice,m[:,:,1],x,s,field,fleck)
    # Freshly cut lips and joint faces can be less than one survey post
    # wide. At that pitch the modelled crevasse alternates between a
    # near-vertical drop and a flat saddle. Limit the curvature of those
    # breaks before deriving both the visible geometry and its normals.
    # A five-metre footprint leaves broad shoulders and channels alone.
    # Leave enough samples past the feathered limits for both filters to
    # finish without reflecting any of the crop boundary into the cirque.
    pad=12
    row0,row1=np.searchsorted(s[:,0],(4.39,8.37))
    col0,col1=np.searchsorted(x,(-3920.,-514.))
    area=np.s_[row0-pad:row1+pad,col0-pad:col1+pad]
    rim=surface[area]
    step=gaussian_filter(rim,(5.4/DS,5.4/DX))
    curvature=gaussian_filter(np.abs(step-rim),.893)
    zone=fade(1.06,4.26,curvature)
    influence=fade(880.,1380.,rim)*fade(4.39,5.46,s[area[0]])*fade(8.37,7.48,s[area[0]])
    across=x[area[1]]
    influence*=fade(-3920.,-3470.,across)*fade(-514.,-963.,across)
    rim+=influence*zone*(step-rim)
    m[:,:,2]*=1.-fade(.376,.844,gravel)
    # R measures the gravel apron, G the valleys the water has cut,
    # B bulk ice. A quarter-count grid leaves room for the real DEM.
    data=np.zeros((h.shape[0]//2,h.shape[1]//2,3),dtype='f')
    region=tuple(slice(q.start//2,q.stop//2) for q in rect)
    for n,f in enumerate([gravel*(.87+.38*streaks),drain*wall,ice]):
        data[region][:,:,n]=.25*(f[::2,::2]+f[::2,1::2]+f[1::2,::2]+f[1::2,1::2])
    h[rect]=surface
    from headland import cape
    cape(h)
    m[:,:,0]=np.clip(m[:,:,0]+(.078*fleck+.041*field)*unroof-.31*crevasse,0,1)
    print('Scree, incision, ice coverage',np.mean(data>.46,axis=(0,1)),flush=True)
    Image.fromarray(np.rint(255*np.clip(data,0,1)).astype('uint8')).save(
        out/'deposition.jpg',quality=93,subsampling=0,optimize=True)


def snowfield(h,mask,window,field,fleck,drain):
    # Smooth the accumulating firn in sheltered basins. A projecting lip
    # and transverse fractures appear as the sheet tips over a break.
    macro=gaussian_filter(h,7.61)
    v,u=np.gradient(macro,DS,DX)
    pitch=np.hypot(u,v)
    hollow=fade(-11.,18.,macro-h)
    cover=gaussian_filter(mask[:,:,1],4.48)
    snowline=fade(746.,1297.,macro+145*hollow+141*cover)
    basin=fade(2.233,.54,pitch)*(.73+.391*hollow+.21*drain)
    supply=cover*.667+snowline*.411
    glacier=window*fade(.192,.692,basin*supply+.061*field+.036*fleck)*snowline
    shelf=gaussian_filter(glacier,3.35)*window
    ice=fade(.191,.637,shelf+.049*field+.058*fleck)
    fall=ice*fade(.41,1.14,pitch+.149*field)
    band=(macro+.46*h)*.149+.647*field+.092*fleck
    crack=(1.-fade(.03,.222,np.abs(np.sin(band))))*fall
    soot=fade(-.617,1.151,-fleck*.78-field*.65)*fall
    gash=crack+.45*soot
    h+=42.*shelf+ice*(.78*(macro-h)+22.)+fall*(field*3.72+fleck*2.85)-gash*16.13
    mask[:,:,1]=np.maximum(mask[:,:,1],.941*ice)
    return ice,gash
