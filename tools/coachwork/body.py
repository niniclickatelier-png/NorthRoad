"""1969 long-wheelbase narrow body. Patches share analytic shut lines.
A cross section runs from the centre of the lid to a rolled outer sill."""
from coach import *

# Shared with the live car. Convert metres to millimetres once.
dimensions=json.loads((ROOT/'src/coachwork.json').read_text())
AX=dimensions['wheelbase']*500
HUB=dimensions['hub']*1000

# The oblique metal ring follows the oval mouth of the wing. The
# socket, reflector, flutes, adjusters and sheet use this same datum.
light=dimensions['headlamp']
LAMP_X,LAMP_Y,LAMP_Z=np.array(light['centre'])*1000
LAMP_SCALE=np.array(light['radii'])/light['nominalRadius']
def lampFrame(sign):
    centre=vec(LAMP_X*sign,LAMP_Y,LAMP_Z)
    x,y,z=light['axis']
    axis=unit(vec(x*sign,y,z))
    across=unit(np.cross(axis,[0,1,0]))
    return centre,axis,across,np.cross(across,axis)

# Slender steel wings. The first two stations are behind the horn grilles.
wing=spline((-1920,533),(-1870,594),(-1805,678),(-1740,748),(-1690,779),(-1630,788),
            (-1510,801),(-1300,820),(-1040,840),(-754,854),(-440,860),(130,859),(672,856),(980,866),(1190,871),(1350,862),
            (1510,839),(1690,787),(1870,706),(1980,643),(2040,602))
shoulder=spline((-1920,481),(-1840,565),(-1740,607),(-1665,617),(-1380,660),(-890,686),(-530,685),
                (250,676),(750,667),(1080,646),(1370,635),(1650,578),(1890,569),(2040,533))
breadth=spline((-1920,622),(-1850,687),(-1750,738),(-1600,764),(-1190,784),(-800,779),
               (0,773),(800,779),(1230,784),(1660,753),(1880,718),(1980,683),(2040,641))
centre=spline((-1920,512),(-1830,575),(-1720,639),(-1540,727),(-1280,807),(-950,871),(-708,903),
              (-565,911),(770,927),(1100,975),(1310,994),(1412,974),(1510,938),
              (1632,885),(1740,827),(1850,757),(1960,678),(2015,631),(2040,605))
bonnet=spline((-1920,390),(-1720,423),(-1350,494),(-940,569),(-730,605),(-540,615),
              (690,560),(1100,501),(1270,468),(1360,484),(1470,498),(1650,499),(1870,474),(2040,456))
def valley(z):
    return (1-sm(-814,-520,z))*(11+11*sm(-1702,-1245,z))+sm(733,1140,z)*(36+8*sm(1140,1285,z)-17*sm(1321,1411,z)-21*sm(1780,2040,z))
def hoodPlan(x,z):
    # Roll the centre of the bonnet into the top of the bumper.
    # Use the same plan for the small enamel shield on the pressing.
    return z-14.*(1-(x/bonnet(z))**2)*sm(-1660.,-1920.,z)
def tailPlan(x,z):
    # The quarter panel wraps forwards outside the engine lid.
    # Its visible edge, folded return and shut lines share one plan.
    return z+sm(1750.,2040.,z)*(22.-49.*(x/468.)**2-18.*sm(492.,585.,abs(x)))
def screenFoot(u):
    return 911-48*u**4,-661+73*u**2+180*u**6
def crown(x,z):
    # The scuttle curves down under the lower windscreen gasket.
    # Roll it out to meet the wing instead of continuing the centre
    # of the bonnet straight through the corners of the glass.
    seat,along=screenFoot(x/679.5)
    delta=seat-7.-(centre(along)-(x/bonnet(along))**2*valley(along))
    reach=sm(-537.,-21.,z-along)*(1.-sm(12.,391.,z-along))
    return centre(z)-(x/bonnet(z))**2*valley(z)+reach*delta
def deck(x,z):
    # Taper the centre pressing to the width of the fresh-air intake
    # just below the screen. The crown stays continuous outside it.
    rise=sm(-1298,-749,z)
    edge=lerp(288.,256.,rise)
    inset=(1-sm(edge-8.,edge+4.,abs(x)))*rise*(1-sm(-750,-730,z))
    return crown(x,z)-17.6*inset
# The front arch is nearly elliptical. Behind the door the upper
# corners have a fuller shoulder. Share the contour with the turned
# lip and the wheelhouse, down through the short doglegs.
def arch(z):
    front=z<0
    radius=np.where(front,355.,368.)
    power=np.where(front,2.,2.37)
    offset=np.where(front,6.,-3.)
    dz=abs(z-np.where(front,-AX,AX)-offset)
    return radius,power,dz
def lip(z):
    radius,power,dz=arch(z)
    crown=HUB+340*sqrt(np.maximum(0,1-(dz/radius)**power))
    return np.where(dz<=radius,crown,np.maximum(204,HUB-5.1*(dz-radius)))
def dogleg(front,y):
    # Where the rolled bumper meets the painted edge of the opening.
    # Invert the same arch section used to trim the top of the wing.
    z=-AX if front else AX
    radius,power,_=arch(z)
    reach=radius*(1.-(np.maximum(0.,y-HUB)/340)**2)**(1./power)
    return AX-(6 if front else 3)+reach+np.maximum(0.,HUB-y)/5.1

def rocker(z):
    return 287.+.023*(z-16.)
def sill(z):
    a=abs(z)
    foot=rocker(np.clip(z,-705,705))-53
    return foot+(np.where(z<0,272,332)-foot)*sm(1410,1531,a)+161*sm(1560,1840,a)
def bottom(z):
    fender=593*sm(1740,1783,z)
    fold=np.where(z<0,425.,488.)*sm(1358.,1450.,abs(z))
    return np.maximum.reduce((fender,lip(z),sill(z),fold))
def sideX(y,z):
    a=np.maximum(0,wing(z)-y)
    # Tangent at the crown, nearly vertical at the rub strip.
    q=np.minimum(1,a/(193-24*sm(-1700.,-1390.,z)*(1-sm(-930.,-580.,z))))
    # A long roll into the rear shoulder. Keep the full quarter
    # at the wheel lip and a tangent to the steel under the glass.
    fall=sm(725.,1120.,z)*(1-sm(1520.,1830.,z))
    arc=sqrt(np.maximum(0,2*q-q*q))*(1-.64*fall*(1-q)**2)
    side=shoulder(z)+(breadth(z)-shoulder(z))*arc
    foot=rocker(np.clip(z,-705,705))-53.
    side-=30*(1-sm(foot,586,y))**1.32+9*(1-sm(foot,foot+26,y))
    radius,power,dz=arch(z)
    # A distance measured from the same superellipse as the opening
    # keeps the rolled crease an even width through the upper corners.
    rho=(dz/radius)**power+(np.maximum(0,y-HUB)/340)**2
    delta=340*(sqrt(rho)-1)
    waist=sm(-1050,-605,z)*sm(887,529,z)
    side-=waist*(9.55*exp(-((y-386)/139)**2)-2.1*exp(-((y-676)/124)**2))
    # Shallow stamped recess under the door pull, and a slight convex
    # crown below the window line to turn the lower door into the sill.
    well=((y-732)/46)**2+((z-430)/82)**2
    side-=15.6*(1-sm(.13,1.36,well))
    side+=6.82*waist*exp(-((y-523)/189)**2)
    # The rolled wing tucks behind the bumper where the wheel opening
    # meets the apron. Follow the pressed lip on both returns.
    turn=sm(1470,1513,abs(z))
    side-=112*turn*np.maximum(0.,(368.-y)/139.)**2
    side-=turn*sm(1678,1542,abs(z))*sm(419,318,y)*38
    width=np.where(z<0,32.,48.)
    flare=np.where(z<0,13.75,20.1)
    return side+flare*exp(-((delta-6)/width)**2)-4.2*exp(-((delta+1)/5.1)**2)
def hoodBand(t,z):
    # Share the folded wing's exact outer coordinate even down near the
    # lamps, where the rolled edge sits inside the nominal shoulder.
    x=lerp(bonnet(z),sideX(wing(z),z),t)
    # A short vertical return alongside the bonnet leaves a full
    # rectangular aperture for the grille at the bottom of the wing.
    y0=deck(bonnet(z),z)+12*np.clip((-1744.-z)/176.,0,1)**1.86
    # Crown the rear quarter further outboard than the front wing.
    # The rolled transition carries the lower backlight into the side.
    roll=t-.53*t*(1-t)*sm(710,1090,z)*(1-sm(1272,1530,z))
    y=lerp(y0,wing(z),roll*roll*(3-2*roll))
    y-=t*(1-t)**2*(.023*(shoulder(z)-bonnet(z))+10.)
    return x,y
def press(x,y,z):
    return vec(x,y,tailPlan(x,z))

def intake():
    x=span(-252,252,72)
    top=crown(x,-746)
    # Recessed plenum and rolled edge. The two small jets sit in the
    # fixed panel behind the diagonal ends of the bonnet shut line.
    face=vec(x,top+np.array([-16.5,-.7])[:,None],np.array([-751,-746])[:,None])
    patch('black',face,[0,.25,-1])
    tube('ivory',vec(x,top+1,-746),1.74,8)
    tube('shut',vec(x,top-15.4,-752),1.14,6)
    for h in [4.,8.,12.]:
        tube('grille',vec(x,top-h,-747.-h*.323),.84,6)
    for side in (-1,1):
        x0,z=side*312,-710
        y=deck(x0,z)
        roll('rubber',[x0,y+1,z],[0,1,0],[(8.4,-1),(8.7,2),(6.,3),(.1,3)],n=20)
        bead('chrome',[x0,y+4,z],None,[7.6,6.7,9.1],n=20,m=9)
        bead('black',[x0,y+6.2,z+8.],None,[2.,1.43,1.],n=8,m=4)

def wingStations():
    # Circular resampling avoids long skinny edges at either end of the cut.
    door=span(-735,735,43)
    tail=span(1520,2025,32)
    base=np.r_[-dogleg(True,425.),dogleg(False,488.),span(-1565,-1514,6),
               door[(door<305)|(door>534)],span(315,524,17),
               1734,span(1745,1783,26),1786,tail[(tail<1740)|(tail>1790)],2035,2039,2040]
    knots=span(-pi/2,pi/2,75)
    def opening(z,width):
        return z+np.r_[-width-26,-width-20,-width-12,-width-5,-width-2,
                       width*sin(knots),width+2,width+5,width+12,width+20,width+26]
    z0=np.unique(np.r_[base,opening(-AX+6,355),opening(AX-3,368)])
    return z0

def wingSkin(sign):
    # Form one continuous sheet from the lip of the bonnet, over the
    # shoulder, down the side and to the folded edge of the wheel arch.
    # The last rows carry the upper edge of the rear lamp housing.
    stations=wingStations()
    z=stations[:,None]
    t=np.unique(np.r_[(1-cos(span(0,pi,36)))*.5,[.181,.218,.249,.283,.327]])
    # Spread the rows out again as the wing pinches down to the
    # tail lamps. Keep them distinct on the packed position grid.
    u=lerp(t[1:]**1.26,span(n=len(t))[1:],.69*sm(1690.,2040.,z))
    y=lerp(wing(z),bottom(z),u)
    side=press(sign*sideX(y,z),y,z)
    x,y=hoodBand(span(n=23),z)
    p=np.concatenate([press(sign*x,y,z),side],axis=1)
    n=unit(sign*np.cross(np.gradient(p,stations,axis=0),np.gradient(p,axis=1)))
    # Where the circular arch turns down into a dogleg two rows can
    # be less than half a millimetre apart in Z and 15 mm apart in Y.
    # Differentiate the side panel at a fixed height, decoupling its
    # tangent from the cut line. Retain the shoulder and the rear pressing.
    h=side[...,1]
    e=.4
    dy=(sideX(h+e,z)-sideX(h-e,z))/(2*e)
    dz=(sideX(h,z+e)-sideX(h,z-e))/(2*e)
    radius,_,dzEdge=arch(z)
    rolloff=sm(6.,24.,wing(z)-h)*(1-sm(12,42,abs(dzEdge-radius)))
    panel=n[:,len(x[0]):]
    panel[:]=unit(lerp(panel,unit(vec(sign,-dy,-dz)),rolloff[...,None]))
    return p,n

def fair_sheet(seed,join,normals):
    """Bend an annular pressing around the lamp between fixed trim lines.
    The cotangent Laplacian makes the bend independent of row spacing.
    Clamp the tangent along the transverse join to the rest of the wing.
    """
    from scipy.sparse import coo_matrix,diags
    from scipy.sparse.linalg import spsolve
    rows,cols=seed.shape[:2]
    p=seed.reshape(-1,3).copy()
    j=np.arange(rows*cols).reshape(rows,cols)
    a,b=j[:-1].ravel(),np.roll(j[:-1],-1,axis=1).ravel()
    triangles=np.vstack([vec(a,b,a+cols),vec(a+cols,b,b+cols)])
    i,j,k=triangles.T
    area=np.linalg.norm(np.cross(p[j]-p[i],p[k]-p[i]),axis=1)
    assert area.min()>.001
    weight=np.bincount(triangles.ravel(),np.repeat(area,3))
    i,j,k=(np.roll(triangles,n,axis=1).ravel() for n in range(3))
    cot=np.sum((p[i]-p[k])*(p[j]-p[k]),axis=1)/np.repeat(area,3)
    W=coo_matrix((cot,(i,j)),shape=(len(p),len(p))).tocsr()
    W+=W.T
    L=diags(1/sqrt(weight))@(diags(np.asarray(W.sum(1)).ravel())-W)
    L=L[cols:-cols]
    fixed=np.zeros(len(p),bool)
    fixed[:cols]=fixed[-cols:]=True
    q=np.arange(cols)[join]-cols
    d=p[q-cols]-p[q]
    p[q-cols]-=normals*np.sum(d*normals,axis=1,keepdims=True)
    fixed[q-cols]=True
    # The crown should rise straight off the top of the chrome ring.
    # Ease that tangent constraint out before the shoulder and apron.
    spring=np.zeros(len(p))
    spring[cols:2*cols]=sm(708.,780.,p[:cols,1])**2
    w=diags(spring[~fixed])
    A=L[:,~fixed]
    rhs=w@p[~fixed]-A.T@(L[:,fixed]@p[fixed])
    p[~fixed]=spsolve((A.T@A+w).tocsc(),rhs)
    return p.reshape(seed.shape)

# Form a single curved annulus. Its inner edge is the oblique turned
# flange of the bucket, its outer edge the real seams of the wing.
def nose_signals(side):
    path=curve((390,-1955),(476,-1936),(554,-1910),(640,-1862),
               (712,-1799),(744,-1718),(758,-1621),n=44)
    shape=CubicSpline(span(n=len(path)),path)
    def lens(f,v):
        x,z=np.moveaxis(shape(f),-1,0)
        x=x-6*(v-.5)**2+sin(f*pi)*4
        # The upper edge recedes into the wing. Ease off the corner
        # where the amber end cap meets the straight rubber strip.
        z=z+v*(6*(1-f)**4+23*(1-sm(.21,.65,f)))
        z-=(13-39*(1-v))*sm(.781,1.,f)+9*sm(.971,1.,f)*sm(.85,1.,v)
        y=lerp(432,515,v)-f-v*(1-sm(390,516,x))*5-3*sm(.19,.4,f)
        return vec(x*side,y,z)
    return lens

def nose_lip(sign):
    z=span(-1913,-1565,44)
    x,y=hoodBand(0.,z)
    return vec(x*sign,y,z)

def nose(sign,section,normals):
    lens=nose_signals(sign)
    lower=lens(span(1,0,68),1.)
    lip=nose_lip(sign)
    end=np.argmin(abs(section[:,1]-lower[0,1]))
    cross=section[:end+1]
    # Join the indicator to the wing with a short steel return.
    edge=section[end:]
    f=span(n=10)[:,None,None]
    v=np.clip((edge[:,1]-428.)/(edge[0,1]-428.),0.,1.)
    line=lens(1.,v)
    line[:,1]-=np.maximum(0,428.-edge[:,1])
    q=lerp(edge,line,f)
    q[:,:,0]+=sign*3.2*f[:,:,0]*(1-f[:,:,0])
    side=unit(sign*np.cross(np.gradient(q,axis=1),np.gradient(q,axis=0)))
    if side[...,0].sum()*sign<0:side=-side
    side[0]=normals[end:]
    patch('ivory',q,[sign,0,0],normal=side)
    boundary=np.vstack([lip[:-1],cross,q[1:-1,0],lower])
    joint=slice(len(lip)-1,len(lip)-1+len(cross))
    c,axis,right,up=lampFrame(sign)
    frame=np.array([sign*right,up])
    xy=((boundary-c)@frame.T)/LAMP_SCALE
    angle=-np.unwrap(np.arctan2(xy[:,1],xy[:,0]))
    assert np.all(np.diff(angle)>0)
    rim=c+129*((vec(cos(angle),-sin(angle))*LAMP_SCALE)@frame)+2*axis
    t=span(n=24)[:,None,None]
    p=fair_sheet(lerp(rim,boundary,t),joint,normals[:end+1])
    n=unit(-sign*np.cross(np.roll(p,-1,axis=1)-np.roll(p,1,axis=1),np.gradient(p,axis=0)))
    n[-1,joint]=normals[:end+1]
    n[-1,joint.stop:joint.stop+len(q)-2]=side[1:-1,0]
    patch('ivory',np.concatenate([p,p[:,:1]],axis=1),[sign,1,-1],
          normal=np.concatenate([n,n[:,:1]],axis=1))

def wingReturn(sign):
    p,n=wingSkin(sign)
    stations=wingStations()
    # End the join inside the rubber trim, which hides its seam. Follow
    # the actual pressing through the steep drop to the indicator.
    y=p[:,-1,1]
    index=np.where((stations>1734)&(y>=586))[0][::-1]
    def cut(a):
        return np.vstack([a[index[0]],a[index[1:],-1]])
    knee=np.where((stations>1734)&(y<=488.))[0][-1]
    side=slice(index[-1],knee-1,-1)
    return cut(p),cut(n),p[side,-1],n[side,-1]

def body():
    z0=wingStations()
    for sign in [-1,1]:
        z=z0[:,None]
        ybot=bottom(z)
        skin,normals=wingSkin(sign)
        patch('ivory',skin,[sign,1,0],normal=normals,shorter=True)
        # Join the inboard lip of the wing down to the shut line.
        nose(sign,skin[0],normals[0])
        lip=nose_lip(sign)
        cheek=lip[lip[:,2]<-1744]
        x,_,zz=cheek.T
        patch('ivory',np.stack([cheek,vec(x,deck(x,zz)-2.,zz)]),[-sign,0,0])
        # Roll the arch return back into the inner wheelhouse.
        xb=sideX(ybot,z)
        turn=sm(392,573,ybot)*(1.-sm(1498,1568,abs(z)))
        returns=press(sign*(xb-[0,3,8,13]),ybot+[0,-2,-3,-3]+turn*[0,0,3,11],z)
        patch('ivory',returns[z0<=1771.],[0,-1,0])
        # Keep a continuous black liner from the turned lip of the steel
        # to the bulkhead. An independently sampled arc left a crescent
        # of daylight through each wheelhouse on a low sightline.
        r=np.where(z0<1752)[0]
        # Pull the liner up behind the edge, clear of the tyre under
        # compression, and seal the high cut to the inboard wall.
        clear=turn[r]*[0,47,54,48,42]
        liner=vec(sign*(xb[r]-[13,39,105,191,233]),ybot[r]+[-2,3,12,21,23]+clear,z[r])
        liner[:,0]=returns[r,-1]
        liner[:,-1,0]=sign*510
        patch('black',liner,[0,-1,0])
        for axis in [-AX,AX]:
            arch=liner[abs(z0[r]-axis)<=397,-1]
            lower=211+43*sm(1390,1510,abs(arch[:,2]))
            patch('black',np.stack([arch,vec(sign*510,lower,arch[:,2])]),[sign,0,0])
        # Painted ledges under glass and the door-edge seam.
        outline=curve((-550,854),(-603,833),(-633,734),(-639,605),(-619,316),(-608,306),
                      (-463,307),(262,322),(341,336),(421,457),(499,636),(542,792),(548,853),n=148,smooth=False)
        zz,yy=outline.T
        tube('shut',vec(sign*(sideX(yy,zz)+.5),yy,zz),2.25,n=6)
        zline=span(-619,594,38)
        trim=rocker(zline)
        # Return the polished rim over the black strip instead of putting
        # all three profiles at the same outer tangent.
        for radius,offset,mat in [(12,0,'rubber'),(10.1,4.8,'chrome'),(6.3,10.1,'rubber')]:
            p=vec(sign*(sideX(trim,zline)+offset),trim,zline)
            tube(mat,p,radius,12)
            for tip in (p[0],p[-1]):bead(mat,tip,None,[radius]*3,n=10)
        # flush circular access cover
        a=span(0,2*pi,30);yy=301+37*sin(a);zz=654+37*cos(a)
        tube('shut',vec(sign*(sideX(yy,zz)+1.2),yy,zz),1.8,5)
        # Chrome handles and the lock barrels
        # Handle tapers into its front mounting. The lock faces outward
        # and the sprung button at the rear is concentric with its shroud.
        z1,z2=341,505
        pocket=sideX(747,335)
        for end,zl in enumerate((z1,z2)):
            x=sign*(pocket-2)
            block=[20,34+12*end,31+22*end]
            box('rubber',[x,747,zl],block,8,n=2)
            box('chrome',[sign*(pocket+11),747,zl],[33,30+10*end,26+17*end],11,n=2)
        v,t=grid(33,13)
        t=2*pi*t
        h=7.4+v*4+5*v**6
        z=z1-11+(z2-z1+14)*v
        x=pocket+15+18*sin(v*pi*.86)**.79+10*cos(t)
        p=vec(sign*x,745+v*1.95+h*sin(t),z)
        patch('chrome',p,out=sign<0)
        bead('chrome',p[0,0]+[-sign*10,0,0],None,[11,7.5,6])
        base=[sign*(pocket+17),747,506]
        roll('chrome',base,[sign,0,0],[(18,0),(17,14),(14,18),(12,19),(11,17),(11,12)],n=28)
        roll('black',base,[sign,0,0],[(11,14),(10,17),(.01,17)],n=20)
        roll('rim',base,[sign,0,0],[(9,17),(9,23),(7,25),(.01,25)],n=20)
        box('shut',[sign*(pocket+42.4),747,506],[1.7,9,2.2],.4,n=1)
    # central decks, radiused shut gaps
    for front in [True,False]:
        z=np.unique(np.r_[span(-1920,-399,89),-751,-749,-744,-739,-732,-729]) if front else span(710,2040,78)
        t=np.r_[-1,-.994,span(-.985,.985,47),.994,1]
        x=bonnet(z)[:,None]*t
        if front:
            edge=lerp(288.,256.,sm(-1298,-749,z))
            # Reserve support loops for the shoulders of the pressing.
            # Keep the same vertex order across every section.
            ribs=edge[:,None]+[-15.,-8.,-4.,0.,4.,11.]
            left=(edge[:,None]-15.)*span(-1,1,27)
            outer=lerp(edge[:,None]+11.,bonnet(z)[:,None],
                       np.r_[span(.061,.958,11),.985,.994,1.])
            half=np.column_stack([ribs[:,1:],outer])
            x=np.column_stack([-half[:,::-1],left,half])
        y=deck(x,z[:,None])-(np.abs(x)>bonnet(z)[:,None]-.05)*1.8
        if front:
            # The scuttle turns down behind the windscreen gasket. Keep
            # the seal land, but clear the speaker basket and demisters.
            _,foot=screenFoot(x/679.5)
            y-=17.5*sm(8.,64.,z[:,None]-foot)*(1.-sm(506.,580.,np.abs(x)))
        panel=vec(x,y,tailPlan(x,z[:,None]))
        if front:
            # Roll the edge of the bonnet down to meet the top of the
            # bumper. Carry the support loops around the bend so that
            # the reflected sky rolls continuously over the pressing.
            panel[:,:,2]=hoodPlan(x,z[:,None])
            a=panel[0]
            b=vec(a[:,0],431,-1971+16*(a[:,0]/390)**2)
            u=span(n=14)[1:,None,None]
            derivative=(a-panel[1])*3.15
            rolled=lerp(a,b,u*u*(3-2*u))+u*(1-u)*((1-u)*derivative-u*[0,-53,-3])
            panel=np.concatenate((rolled[::-1],panel))
        patch('ivory',panel,[0,1,0])
        if not front:
            # One continuous return around the upper corners of the
            # engine lid. Work in plan, then lay the gap on the crown.
            t=span(n=13)[1:-1,None]
            side=span(1496,2040,51)
            x=span(0,469,25)
            z=1479-10*(x/bonnet(1479))**6
            a=np.array([x[-1],z[-1]])
            b=a+[16.,-4.]
            d=np.array([bonnet(side[0]),side[0]])
            c=d+[.83,-18.]
            fillet=(1-t)**3*a+3*(1-t)**2*t*b+3*(1-t)*t*t*c+t**3*d
            half=np.vstack([vec(x,z),fillet,vec(bonnet(side),side)])
            x,z=np.vstack([half[:0:-1]*[-1,1],half]).T
            tube('shut',vec(x,deck(x,z)+.7,tailPlan(x,z)),1.84,8,up=[0,1,0])
            continue
        for sign in [-1,1]:
            zz=span(-1744,-722,64)
            x=sign*bonnet(zz)
            seam=vec(x,deck(x,zz)+1.,zz)
            # Inboard of the lamp, the visible dark line follows
            # the upper edge of the turned wing right to the horn.
            lip=nose_lip(sign)
            lip=lip[lip[:,2]<-1744]
            seam=np.vstack([nose_signals(sign)(0.,1.)+[sign*2,1,0],lip+[0,.61,0],seam])
            tube('shut',seam,1.63,7)
        z=-739
        x=span(-bonnet(z),bonnet(z),43)
        zz=z+26*(x/bonnet(z))**6
        tube('shut',vec(x,deck(x,zz)+.4,zz),2.1,6)
    intake()
    # Floor, footwells, seat bulkhead, rear-quarter outer ledge
    # The floor widens into the sills between the axles only. Its
    # fore and aft ends stop at the inner wall of each wheelhouse.
    box('black',[0,206,0],[1018,52,2688],24)
    box('black',[0,218,0],[1385,54,1470],24)
    box('black',[0,475,1021],[1100,572,483],60)
    box('black',[0,454,-960],[1055,512,550],35)
    box('leather',[0,799,992],[1246,105,549],49)
    # The lid folds under the top of the body-colour licence panel.
    # Keep the edge on the exact transverse section of the deck.
    width=bonnet(2040.)
    x=span(-width,width,57)
    z=tailPlan(x,2040.)
    y0=deck(x,2040.)
    patch('ivory',vec(x,np.array([y0,y0-4,y0-12]),z+np.array([0,2.8,-7])[:,None]),[0,0,1])
    # Broad lower return, rolling back under the car. A shallow recess
    # leaves room for the number plate lamp and two fixing brackets.
    yy=span(309,594,46)[:,None]
    rear=2010.-27.*(x/width)**2-53*(1-sm(309,399,yy))+7*sm(510,594,yy)
    rear+=2.4*np.cos((yy-424)/141)-1.52*sm(408,397,yy)
    patch('ivory',vec(x,yy,rear),[0,0,1])
    patch('ivory',vec(x,np.array([y0-12,y0-16,y0-20]),z+np.array([-7,-33,-65])[:,None]),[0,-1,.32])
    tube('rubber',vec(x,y0-13,z-11),3.7,8)
    box('chrome',[0,559,2015],[130,18,27],6,n=2)
    box('prism',[0,551,2017],[118,7,19],2,n=1)
    box('black',[0,456,2011],[374,136,12],4,n=2)
    box('black',[0,482,1788],[1092,72,334],33,n=1)
    box('ivory',[0,366,-1786],[1068,126,112],48)
    # Stamped inner returns. The unibody ends behind the polished guards.
    for s in [-1,1]:
        for d in [-1,1]:
            z=span(1509,1781,40)*d
            y0=bottom(z)
            # Leave a turned edge where the inner skirt meets the
            # indicator, even as the return disappears into the wing.
            inset=(374 if d<0 else 436)+sm(1660,1775,abs(z))*78
            y=np.stack([y0,np.minimum(y0-1.,inset)])
            patch('ivory',vec(s*(sideX(y0,z)-23),y,z),[s,0,0])
            box('black',[s*568,344 if d<0 else 415,d*1647],[130,146,209],59)
    # Fuel flap on the driver's wing. Across the crown the pressing
    # changes from the bonnet return to a section of varying depth.
    # Invert that very section so the outer gap stays above the skin.
    a=span(0,2*pi,65)
    z=-809+87*cos(a)*(1+.12*sin(a)**2)
    x=703+48*sin(a)*(1+.17*cos(a)**2)
    top=wing(z)
    lo,hi=top-82,top
    for _ in range(14):
        mid=(lo+hi)*.5
        outside=sideX(mid,z)>x
        lo,hi=np.where(outside,mid,lo),np.where(outside,hi,mid)
    t=(x-bonnet(z))/(sideX(top,z)-bonnet(z))
    y=np.where(t<1,hoodBand(t,z)[1],(lo+hi)*.5)
    tube('shut',vec(-x,y+.43,z),1.59,8,up=[0,1,0])
