"""Polished bumpers, sealed-beam units, reflectors and engine-lid details."""
from body import *

def lights():
    for side in [-1,1]:
        c,axis,across,up=lampFrame(side)
        # Stretch both optical surfaces in the rim plane. UV space
        # stays circular to register each glass flute over the bowl.
        def dish(mat,profile,res=64):
            a=span(0,2*pi,res+1)
            r,d=np.array(profile).T
            r[r<.16]=0.
            t=vec(cos(a),-sin(a))
            basis=np.array([across,up])*LAMP_SCALE[:,None]
            q=c+r[:,None,None]*(t@basis)+d[:,None,None]*axis
            uv=None
            if mat in ('headlamp','bowl'):
                uv=np.clip(.5+(q-c)@(np.array([side*across,up])/LAMP_SCALE[:,None]).T/212.,0,1)
            patch(mat,q,uv=uv)
        # Paint returns into the pressed headlamp bucket.
        dish('ivory',[(127,-49),(124,-24),(124,-11),(126,-3),(129,2)],128)
        dish('rubber',[(128.8,-1),(130,1),(129.9,3.5),(125,10),(119,10)])
        dish('chrome',[(128.7,3.4),(129,5),(128,8),(126,11),(124,13.7),(121,16.5),(118,19.4),(114,21.4),(111,22),(108.5,21.8),(107,20),(106,13)],96)
        dish('shut',[(110,16),(107,20),(104,19),(103,13)])
        dish('bowl',[(106,17),(103,14),(98,8),(92,1),(86,-4),(79,-9),(68,-18),(57,-23),(47,-26),(33,-29),(21,-32),(.01,-33)],92)
        # Short, hooded bulb. The shield masks direct glare and throws
        # a crescent of light back into the lower part of the dish.
        dish('chrome',[(.01,-34),(12,-29),(11,-25),(9,-15),(8,-9),(10,-6),(8,-4)],32)
        bead('bulb',np.array(c)+np.array(axis)*1.2,None,[8.7,9.3,8.6],n=24,m=10)
        dish('chrome',[(8,4),(9,8),(9,10),(6,13),(.01,14)],36)
        dish('chrome',[(105,15),(103,19),(101,20),(100,16)],92)
        dish('rubber',[(105,20),(104,22),(103,21)],92)
        # Convex outer lens.
        dish('headlamp',[(106,17),(105,22),(99,26),(85,31),(59,35),(33,38),(11,39),(.01,light['glassDepth']*1000)],96)
        # Three small slotted adjusters on the turned retaining ring.
        for a,r in [(0.,3.7),(-.838,3.2),(.838,3.2)]:
            radial=across*LAMP_SCALE[0]*sin(a)-up*LAMP_SCALE[1]*cos(a)
            mount=np.array(c)+radial*116.4+np.array(axis)*20.35
            roll('shut',mount,axis,[(r+1.1,-1),(r+.45,.52),(r*.8,.6)],n=16)
            roll('chrome',mount,axis,[(r,.23),(r*.94,1.29),(r*.75,1.57),(.01,1.64)],n=16)
            slit=mount+np.array(axis)*1.62
            direction=across*cos(a+.3)+up*sin(a+.3)
            tube('shut',np.stack([slit-direction*r*.76,slit+direction*r*.76]),.41,n=5)
        # Wrap-around tail lights divided into brake, reverse and indicator.
        for head in (False,True):
            if head:
                colors=[('grille',0,.267),('prism',.267,.389),('amber',.389,1)]
                lens=nose_signals(side)
            else:
                corners=[(456,2015),(529,2000),(600,1974),(651,1939),(694,1890),(716,1846),(730,1797)]
                colors=[('ruby',0,.227),('prism',.227,.324),('amber',.324,1.)]
                low,high=501,595
                path=curve(*corners,n=44)
                shape=CubicSpline(span(n=len(path)),path)
                def lens(f,v):
                    x,z=np.moveaxis(shape(f),-1,0)
                    x=x-6*(v-.5)**2+sin(f*pi)*4+sm(.68,.97,f)*(5-11*v)
                    z=z-((1-f)**4*6*v+27*(v-.5)**2)
                    y=lerp(low,high,v)-3*f-3
                    z+=6*(1-sm(.185,.513,f))+(9-24*(1-v))*sm(.789,1.,f)
                    z+=9*sm(.949,1.,f)*sm(.85,1.,v)
                    return vec(x*side,y,z)
            for mat,a,b in colors:
                u,v=grid(37,13)
                patch(mat,lens(lerp(a,b,u),v),[side,0,(-1 if head else 1)])
                for f in (a,b):
                    tube('shut',lens(f,span(n=12)),2.7,7)
                    tube('chrome',lens(f,span(n=12))+[side*.85,0,(-1 if head else 1)],1.83,6)
                if mat!='grille':
                    outward=[side*1.2,0,(-1.21 if head else 1.21)]
                    for t in (.062,.928):
                        tube('steel',lens(lerp(a,b,span(n=33)),t)+outward,1.27,6)
            band=lambda t: lens(span(n=45),t)
            for rail in [band(0),band(1),lens(1,span(n=8)),lens(0,span(n=8))]:
                tube('rubber',rail,6.1,9)
                tube('chrome',rail+[side*2,0,(-4 if head else 4)],3.7,7)
            for f in ([.301,.943] if head else [.043,.81]):
                q=lens(f,.52)
                vv=unit(np.array([side*f,0,(1-f)*(-1 if head else 1)]))
                roll('chrome',q,vv,[(4.6,-2),(4.5,1),(3,2.3),(.05,2.2)],n=10)
                box('shut',q+vv*2.4,[1.1,4,1.1],.4,n=1)
            # infill white metal with recessed lamp housing behind the coloured lens
            u,v=grid(34,10)
            p=lens(u,v)
            # Tuck the backing under the lens, following its turn. A
            # fixed diagonal offset leaves a black tab on the bonnet.
            turn=sm(.45,.95,u)
            back=p-vec(side*(turn*16-3*(1-sm(0,.12,u))),0,(-1 if head else 1)*(15-12*turn))
            patch('black',back,[side,0,-1 if head else 1])
            if not head:
                # Never resample the stamped perimeter. Match its vertices
                # and normals, carrying the extra samples to the rubber bead.
                q,n,edge,edgeN=wingReturn(side)
                knots=np.linalg.norm(np.diff(q[:,[0,2]],axis=0),axis=1)
                length=np.r_[0,knots.cumsum()]
                arc=length/length[-1]
                # The two contours turn at different rates. Blend arc length
                # with the closest point in plan so the return stays ordered
                # while the rows follow the very tight inner radius.
                samples=span(n=1201)
                offsets=q[:,None,:]-lens(samples,1)[None,:,:]
                nearest=samples[np.argmin(np.sum(offsets[:,:,[0,2]]**2,axis=-1),axis=1)]
                nearest[0],nearest[-1]=0,1
                f=lerp(arc,nearest,.58)
                assert np.all(np.diff(f)>0)
                # Sweep around the corner to the bumper. The trimmed
                # surface shares every vertex with the quarter panel.
                h=(edge[1:,1]-edge[-1,1])/(edge[0,1]-edge[-1,1])
                run=np.vstack([lens(f,1),lens(1.,h)])
                q=np.vstack([q,edge[1:]])
                n=np.vstack([n,edgeN[1:]])
                t=span(n=11)[:,None,None]
                # A cubic return comes tangent to the wing at t = 1. Use
                # its analytic normal at the join, even on the tight turn.
                rise=np.sum((q-run)*n,axis=-1,keepdims=True)*n
                skin=lerp(run,q,t)+t*t*(1-t)*rise
                face=np.array([side,1,1])
                normals=unit(np.cross(np.gradient(skin,axis=1),np.gradient(skin,axis=0)))
                if (normals*face).sum()<0:normals=-normals
                normals[-1]=n
                patch('ivory',skin,face,normal=normals)
            if head:
                patch('ivory',np.stack([p[:,0],vec(side*390,lerp(431,512,v[:,0]),-1920)]),[-side,0,0])
                for t in span(.061,.945,5):
                    tube('chrome',lens(span(.003,.266,16),t)+[0,0,-4],2.3,7)
                for x0 in [.04,.23]:
                    p=lens(x0,.494)+[0,0,-5]
                    roll('rim',p,[0,0,-1],[(4.85,-1),(4.58,1.51),(3.7,2.6),(.1,2.68)],14)
                    box('shut',p+[0,0,-2.64],[5.8,1.17,.72],.21,n=1)

def apron_depth(skin,x,y):
    """Intersect the closure seam with the actual triangles of the valance."""
    a,b,c,d=skin[:-1,:-1],skin[:-1,1:],skin[1:,:-1],skin[1:,1:]
    def flat(p,q): return np.vstack([p.reshape(-1,3),q.reshape(-1,3)])
    p=flat(a,d)
    u,v=flat(b,c)-p,flat(c,b)-p
    den=u[:,0]*v[:,1]-v[:,0]*u[:,1]
    dx=x[:,None]-p[:,0]
    dy=y[:,None]-p[:,1]
    r=(dx*v[:,1]-dy*v[:,0])/den
    t=(dy*u[:,0]-dx*u[:,1])/den
    hit=(r>=0)&(t>=0)&(r+t<=1)
    assert hit.any(1).all()
    return np.where(hit,p[:,2]+u[:,2]*r+v[:,2]*t,np.inf).min(1)

def bumper_trim(s,d,q,n):
    """Polished surround and inset welt, rolled over the wheel end.

    Stop the centre of the cap 59 mm short of the painted apron. A
    half-turn of the same radial section closes each strip, including
    the continuous bright highlight along both lips.
    """
    up=np.array([0,1,0])
    along=np.r_[0,np.cumsum(np.linalg.norm(np.diff(q,axis=0),axis=1))]
    cut=along[-1]-59
    run=np.r_[along[along<cut],cut]
    spine=CubicSpline(along,q)(run)+up*(368 if d<0 else 443)
    outward=unit(CubicSpline(along,n)(run))
    if d<0:outward[0]=[0,0,-1]
    tip=unit(spine[-1]-spine[-2])
    a=span(0,pi,25)[:,None]
    fan=sin(a)*tip+cos(a)*up
    for mat,profile in [
        ('chrome',[(0,16.5),(7,16.5),(11,16.2),(15,14.7),(18.5,11.4),(20,7.6),(20.4,3),(20.2,-3)]),
        ('rubber',[(0,22.4),(5.5,22.1),(7.7,21.2),(8.6,19.8),(8.8,15.1)])
    ]:
        radius,depth=np.array(profile).T
        r=np.r_[-radius[:0:-1],radius]
        u=np.r_[depth[:0:-1],depth]
        pts=spine[:,None]+r[:,None]*up+u[:,None]*outward[:,None]
        normal=unit(np.gradient(r)[:,None]*outward[:,None]-np.gradient(u)[:,None]*up)
        patch(mat,pts,[s,0,d],normal=normal)
        cap=spine[-1]+radius[:,None]*fan[:,None]+depth[:,None]*outward[-1]
        dn=unit(np.gradient(radius)[:,None]*outward[-1]-np.gradient(depth)[:,None]*fan[:,None])
        dn[:,0]=outward[-1]
        patch(mat,cap,outward[-1],normal=dn)

def overrider(s,d):
    # The dark half below the bumper is road reflected in the chrome.
    # Carry a single rounded rectangular section around that highlight,
    # swept forwards into the licence panel at BOTH ends.
    rear=[
        (331,1955,2024,27),(334,1954,2035,32),(344,1954,2051,34),
        (389,1966,2103,35),(421,1976,2125,35),(437,1979,2130.4,35),
        (441,1981,2131,35),(450,1982,2130.1,35),(472,1984,2124,35),
        (519,1985,2099,34),(561,1988,2062,33),(577,1989,2039,32),
        (585,1990,2017,29),(586,1991,2009,24)]
    front=[
        (267,1898,1945,23),(269,1897,1954,27),(277,1895,1967,29),
        (316,1904,2010,30),(351,1919,2029,30),(367,1926,2032,30),
        (383,1930,2031,30),(412,1933,2025,30),(441,1938,2011,29),
        (460,1941,1993,29),(465,1942,1980,24),(466,1944,1977,20)]
    y,foot,face,half=np.array(front if d<0 else rear).T
    centre=s*(329 if d<0 else 423)
    profile=PchipInterpolator(y,np.c_[foot,face,half])
    h=np.unique(np.r_[y,span(y[0],y[-1],32)])[:,None]
    a=span(0,2*pi,49)
    inner,outer,w=profile(h[:,0]).T[:,:,None]
    x=centre+np.sign(cos(a))*abs(cos(a))**.46*w
    z=lerp(inner,outer,.5+.5*np.sign(sin(a))*abs(sin(a))**.41)
    guard=vec(x,h,d*z)
    patch('chrome',guard,d>0)
    for k,ring in [(-1,guard[0]),(1,guard[-1])]:
        centrePoint=ring[:-1].mean(axis=0)+[0,1.8*k,0]
        patch('chrome',np.stack([ring,np.broadcast_to(centrePoint,ring.shape)]),[0,k,0])
    # Sample the gasket at regular intervals. Release the inset
    # gradually near the tips, so it doesn't kink on the upper turn.
    levels=span(y[0],y[-1],39)
    inner,outer,w=profile(levels).T
    contact=inner+18*np.tanh((outer-inner)/75.)
    for edge in (-1,1):
        tube('rubber',vec(centre+edge*(w-.8),levels,d*contact),3.1,8)
    if d<0:return
    # Red reflectors are immediately outboard of the overriders.
    box('black',[s*512,438,2061],[106,76,39],7,n=3)
    box('chrome',[s*512,438,2079],[101,69,9],4,n=2)
    box('reflector',[s*512,438,2087],[94,62,16],6,n=3)
    for sign in (-1,1):
        roll('steel',[s*512+sign*40,438,2095],[0,0,1],[(2.2,-2),(2.6,0),(1.65,.54),(.01,.9)],n=12)

def bumpers():
    for d in (-1,1):
        front=d<0
        # half centreline in plan, with swept quarter returns
        knots=[(0,1976.6),(234,1970),(398,1948),(538,1907),(646,1856),(720,1788),(753,1703),(777,1466)] if front else [(425,2064),(548,2041),(639,2004),(692,1954),(722,1896),(743,1810),(760,1679),(779,1458)]
        for s in (-1,1):
            p=curve(*knots,n=60 if front else 124)
            direction=np.gradient(p,axis=0)
            n=unit(vec(-direction[:,1]*s,0,direction[:,0]*d))
            q=vec(s*p[:,0],0,d*p[:,1])
            # The painted valance turns up and back into each wheel opening.
            if front:
                heights,ds=np.array([(234,-135),(239,-95),(252,-64),(276,-39),(302,-24),(311,-18),(314,-19.7),(316,-17),(329,-6),(354,1),(384,1),(406,-1),(426,-10),(429,-48)]).T
            else:
                heights,ds=np.array([(307,-88),(311,-66),(326,-48),(351,-31),(380,-21),
                    (391,-16),(394,-17.8),(398,-12),(403,-5),(408,0),(423,3),(443,3),(470,1),(489,-7),(492,-46)]).T
            skin=q[:,None]+ds[:,None]*n[:,None]+vec(0,heights,0)
            # Round the lower corners back towards the centre of the
            # valance. Seen in profile, the rear skirt rises towards
            # the exhaust and the nose tucks under the tow eye.
            if front:
                skin[...,1]+=sm(365,238,heights)*(-12+18*sm(48,687,p[:,0,None])
                                  +9*sm(1736,1887,p[:,1,None])*sm(301,545,p[:,0,None]))
                heel=16*sm(284.,240.,skin[-1,:,1])
            else:
                skin[...,1]+=sm(1527,1974,p[:,1,None])*27*sm(399,307,heights)
                heel=24*sm(389.,307.,heights)+14*sm(321.,307.,heights)
            # Stop at the actual opening. The two different crowns make
            # the front and rear returns curve at slightly different rates.
            joint=dogleg(front,skin[-1,:,1])+1.+heel
            relief=sm(147.,0.,p[:,1]-p[-1,1])[:,None]
            skin[...,2]+=relief*(d*joint-skin[-1,:,2])
            # Flare the upper edge to follow the wing around the opening.
            above=heights[-2]
            rolled=sm(above-86.,above,heights)
            pressed=sideX(above,skin[:, -2,2])
            delta=pressed-abs(skin[:,-2,0])+1.
            skin[...,0]+=s*sm(1647.,1510.,p[:,1,None])*delta[:,None]*rolled
            if not front and s<0:
                # Comb the quarter panel into nearly vertical rows at
                # the outlet. Keep the notch continuous as it turns
                # into the underside, with a small rolled edge.
                bend=sm(489,598,p[:,0])*sm(1734,1996,p[:,1])
                skin[...,0]=lerp(skin[...,0],q[:,None,0],bend[:,None])
                dx=abs(q[:,0]+622.)/60.
                # Compress the raised skirt into the space below the
                # bright strip. Measure from the *formed* hem so the
                # rows never double back above the exhaust cut-out.
                y=skin[...,1]
                arch=(388.-y[:,0])*sqrt(np.maximum(0.,1.-dx**2))
                rise=np.clip((423.-y)/(423.-y[:,:1]),0.,1.)**1.31
                y+=arch[:,None]*rise
                # Ease the shallow stamped line out over the notch.
                crease=np.where(heights==394)[0][0]
                skin[:,crease,2]+=3.5*n[:,2]*sm(1.18,.71,dx)
                assert np.all(np.diff(y,axis=1)>0)
            patch('ivory',skin,[s,-.2,d])
            fold=n.copy()
            if not front and s<0:fold[:,0]*=1-bend
            patch('ivory',np.stack([skin[:,0],skin[:,0]-fold*34]),[0,-1,0])
            if not front:
                edge=skin[0]
                land=vec(s*413,edge[:,1],1972-43*sm(378,307,heights))
                patch('ivory',np.stack([edge,land]),[0,0,1])
                tube('shut',edge[1:]+[0,0,1],1.58,7)
            # Turn the visible 13 mm lip into a dark inner wheelhouse,
            # just as on the wing above. Close the well behind that lip.
            end=skin[-1]
            hem=end-[s*13,0,0]
            patch('ivory',np.stack([end,hem]),[0,0,-d])
            wall=hem.copy()
            wall[:,0]=510*s
            wall[:,2]+=d*31
            patch('black',np.stack([hem,wall]),[0,0,-d])
            bumper_trim(s,d,q,n)
            # The transverse welt follows the swelling lip to the arch.
            # It disappears into the last 2 mm of the turned edge.
            welt=q+vec(0,heights[-2]+2,0)-n*5.7
            join=sm(1647.,1510.,p[:,1,None])
            line=lerp(welt,skin[:,-2]+[s*1.1,2.,0.],join)
            tube('shut',line,3.42,10)
            bead('shut',line[-1],None,[3.42]*3)
            overrider(s,d)
            if front:
                # Small removable tow-eye plate in the painted apron.
                a=span(0,pi*2,47)
                xx=s*(514+78*np.sign(cos(a))*abs(cos(a))**.62)
                yy=288+34*np.sign(sin(a))*abs(sin(a))**.48
                zz=apron_depth(skin,xx,yy)
                tube('shut',vec(xx,yy,zz-.3),1.69,7)
                plug=apron_depth(skin,np.array([s*345]),np.array([311]))[0]
                roll('shut',[s*345,311,plug],[0,.38,-1],[(7.8,-4),(7.8,.9),(7.4,1.4),(.01,1.4)],n=16)
                box('steel',[s*115,306,-1961],[18,33,46],3,n=2)
    engine()

def engine():
    # Flat four viewed below the rear apron. The upper tin is tucked
    # behind the wings. A ribbed sump shows below the transverse can.
    box('black',[0,396,1511],[964,330,497],42,n=2)
    box('enamel',[0,255,1494],[413,163,407],41,n=2)
    box('disc',[0,209,1553],[293,104,291],26,n=2)
    for x in range(-126,127,21):
        box('disc',[x,173,1559],[6,46,224],2.6,n=1)
    roll('grille',[0,152,1587],[0,-1,0],[(79,-8),(78,2),(75,6),(.01,6)],n=24)
    for a in span(0,2*pi,7)[:-1]:
        roll('disc',[64*cos(a),146,1587+64*sin(a)],[0,-1,0],[(5,-1),(5,4),(.01,4)],n=6)
    # Rolled end seams, two steel straps and the short mounting ears.
    c=[0,347,1762]
    end=np.array([[.01,548],[67,548],[82,544],[89,539],[91,536],
                  [91,531],[87,528],[88,508],[88,377]])
    roll('disc',c,[1,0,0],np.vstack([end*[1,-1],end[::-1]]),n=36)
    for s in (-1,1):
        roll('enamel',[s*331,*c[1:]],[1,0,0],
             [(87,-12),(91,-12),(92,-9),(92,9),(91,12),(87,12)],n=32)
        box('disc',[s*331,388,1845],[26,115,10],2,n=1)
        roll('steel',[s*331,423,1850],[0,0,1],[(7,-1),(7,6),(.01,6)],n=6)
        box('black',[s*321,291,1482],[192,149,317],52,n=2)
        tube('disc',curve([s*422,294,1268],[s*431,222,1465],
             [s*439,209,1616],[s*424,290,1718],n=12),27,14,up=[0,1,0])
        roll('enamel',[s*439,208,1594],[0,.037,1],
             [(25,-14),(32,-13),(33,13),(25,14)],n=16)
        box('disc',[s*311,212,1588],[163,52,123],22,n=2)
        tube('black',curve([s*218,232,1489],[s*321,184,1556],
             [s*394,188,1544],[s*462,344,1437],n=13),14,9,up=[0,0,1])
    # A single centre outlet returns along the can and swings down
    # through the left-hand cutout. Keep the chrome finisher hollow.
    pipe=curve([0,351,1811],[-19,344,1883],[-97,331,1906],[-341,322,1905],
               [-540,325,1889],[-604,339,1906],[-622,342,1943],[-622,342,1990],
               n=29,smooth=False)
    tube('disc',pipe,29,18,up=[0,1,0])
    for x in [-262,-286]:
        roll('steel',[x,323,1906],[1,0,0],[(28,-5),(32,-5),(32,5),(28,5)],n=20)
    c=np.array([-622,340,2030])
    roll('steel',c,[0,-.092,1],[(31,-91),(35,-54),(34,42),(33,45),(30,45),(28,43)])
    roll('black',c,[0,-.092,1],[(28,43),(28,24),(27,-64),(.01,-66)])

def badges():
    # Horizontal aluminium blades extend beyond the narrower dark
    # opening at both ends. The five mounting bridges lie beneath.
    grille=dimensions['grille']
    half=(grille['rows']+1)//2
    r=span(-1,1,2*half+1)
    z=(grille['centre']+r*half*grille['pitch'])*1000
    x=span(-414,414,53)
    xx=x*(1-.019*r[:,None]**6)
    y=deck(xx,z[:,None])
    p=vec(xx,y+3.5,z[:,None])
    patch('grille',p,[0,1,0])
    for line in (p[:,0],p[:,-1]):
        tube('shut',line,2.5,7)
    # The end of each blade turns back under itself to sit on the
    # painted surround. The two thicker rails stop at the dark recess.
    for row,z0 in enumerate(z):
        radius=abs(r[row])
        rail=row in (0,len(z)-1)
        end=419. if rail else 458.*(1.-.067*radius**7)
        bend=span(0.,pi/2.,9)[1:]
        tip=(end-8.)+8.*sin(bend)
        xx=np.r_[-tip[::-1],span(8.-end,end-8.,65),tip]
        drop=np.r_[cos(bend[::-1]),np.ones(65),cos(bend)]
        line=vec(xx,deck(xx,z0)+1.3+8.7*drop,z0)
        if rail:
            tube('shut',line-[0,5,0],4.,7)
            tube('chrome',line,2.6,8,up=[0,0,1])
        else:
            tube('grilleSilver',line,2.23,7,uv=vec(span(n=len(line))[:,None],np.zeros(8)),up=[0,0,1])
    for x0 in [-400,-200,0,200,400]:
        line=vec(x0,deck(x0,z)+4.55,z)
        tube('grilleSilver',line,2.92,7,uv=vec(span(n=len(line))[:,None],np.ones(8)))
    # Thin, raised cast letters. Compact stroked geometry, with a dark edge.
    lettering=dict(P=[[(-1,-1),(-1,1),(.8,1),(1,.7),(1,.3),(.9,0),(-1,0)]],
      O=[[(-.74,-1),(-1,-.74),(-1,.74),(-.74,1),(.74,1),(1,.74),(1,-.74),(.74,-1),(-.74,-1)]],
      R=[[(-1,-1),(-1,1),(.85,1),(1,.77),(1,.28),(.82,0),(-1,0)],[(.2,0),(1,-1)]],
      S=[[(1,1),(-.84,1),(-1,.75),(-1,.3),(-.83,0),(.83,0),(1,-.22),(1,-.77),(.76,-1),(-1,-1)]],
      C=[[(1,1),(-.77,1),(-1,.6),(-1,-.6),(-.7,-1),(1,-1)]],
      H=[[(-1,-1),(-1,1)],[(1,-1),(1,1)],[(-1,0),(1,0)]],
      E=[[(1,1),(-1,1),(-1,-1),(1,-1)],[(-1,0),(.79,0)]])
    lettering.update({'9':[[(-1,-1),(.86,-1),(1,-.82),(1,.82),(.82,1),(-.79,1),(-1,.88),(-1,.09),(-.79,-.05),(1,-.05)]],
                      '1':[[(-.4,1),(.25,1),(.25,-1)]],
                      '2':[[(-1,1),(.8,1),(1,.76),(1,.3),(.69,0),(-.83,0),(-1,-.26),(-1,-1),(1,-1)]]})
    # The small numerals share a single narrow lower rail.
    def letter(x,z,width,height):
        p=vec(x,deck(x,z),tailPlan(x,z))
        u,v=x.mean(),z.mean()
        along=vec(0.,deck(u,v+1)-deck(u,v-1),tailPlan(u,v+1)-tailPlan(u,v-1))
        cross=vec(2.,deck(u+1,v)-deck(u-1,v),tailPlan(u+1,v)-tailPlan(u-1,v))
        casting('chrome',p,np.cross(along,cross),width,height)
    for logo,z0,spacing,wide,tall in [('PORSCHE',1975,107,22.8,9.3),('912',1759,40.,15.9,8.3)]:
        for i,ch in enumerate(logo):
            for stroke in lettering[ch]:
                x,g=np.array(stroke).T
                x=x*wide+spacing*(i-(len(logo)-1)/2)
                z=z0-g*tall
                if logo=='912':letter(x,z,2.63,4.05)
                else:letter(x,z,2.94,4.4)
    letter(span(-56.,56.,9),np.full(9,1768.8),1.47,3.55)
    # A shallow domed escutcheon at the foot of the bonnet. In a front
    # view the photographer's right is the car's left. The emblem carries
    # its own outline, so do not squeeze the UVs a second time.
    u,v=grid(15,17)
    z=-1779-70*v
    x=(.5-u)*56
    camber=4.3-1.48*(2*u-1)**2-1.26*(2*v-1)**2
    patch('badge',vec(x,deck(x,z)+camber,hoodPlan(x,z)),[0,1,-1],uv=vec(u,v))
