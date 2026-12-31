"""Bent rear light, roll-over hoop, door lights and removable roof."""
from body import *

def front(u,v):
    # The lower corners sweep around the scuttle much farther than
    # the header. Let the glass turn into the posts in the last 1/4.
    lower,edge=screenFoot(u)
    x=u*lerp(679.5,554,v)
    y=lerp(lower,1285-31*u*u-41*u**8,v)+9*v*(1-v)
    z=lerp(edge,-119+35*u**2+23*u**6,v)-13*v*(1-v)
    return vec(x,y,z)

# Crown, tight bent corner, almost straight brushed flank and a flared
# heel. Last coordinate is the rake of the leading edge, not a shear of
# the whole band. The rear edge runs rather closer to vertical.
def half_section(*knots):
    # Even height and depth and odd width at the car's centre line.
    # Both halves then have the same tangent before normal generation.
    k=np.asarray(knots)
    k=np.vstack((k[:0:-1]*[-1.,-1.,1.,1.],k))
    return CubicSpline(k[:,0],k[:,1:])

# The 1,356 mm datum is at the feet. The top of the hoop tucks
# inboard of the vent-window posts and rolls into the backlight.
bar_xy=half_section((0,0,1296,612),(.28,280,1290,614),(.461,427,1270,625),
              (.525,482,1250,639),(.584,519,1220,647),(.643,542,1178,645),
              (.737,576,1094,621),(.856,620,983,586),(1.,678,862,550))
def bar(t,s,b):
    x,y,z=np.moveaxis(bar_xy(t),-1,0)
    return vec(s*(x-5*b*t),y-29*b*b*(1.-sm(.45,.97,t))+3*b*sm(.84,1,t),
               z+lerp(166,206,sm(.41,1,t))*b)

# Set the pressed quarterlight in one plane. Both pieces of glass
# share the straight plated divider, including its inward tilt.
def divider(v):
    return vec(690.-125.*v,863.+346.*v,-92.+110.*v)

def sideglass(s,u,v):
    start=front(s,v)
    end=bar(1.-.361*v,s,0.)
    post=divider(v)*[s,1,1]
    z=lerp(start[...,2],end[...,2],u)
    along=z-post[...,2]
    # The narrow forward pane is flat. Set its lower corner 2.5 mm
    # inboard of the foot of the post. The winding pane behind it
    # turns into the shoulder of the steel Targa band.
    slope=2.5/316.
    y=lerp(post[...,1],start[...,1],along/(start[...,2]-post[...,2]))
    x=post[...,0]+s*(slope*along-(125.+110.*slope)/346.*(y-post[...,1]))
    main=lerp(post,end,(along/(end[...,2]-post[...,2]))[...,None])
    return np.where((along<0)[...,None],vec(x,y,z),main)

def roof(u,v):
    q=front(u,1)
    # Same sections as the leading edge of the band, including the
    # rapid turn at the sides. An evenly spaced X grid bridges a gap.
    tip=bar(.602*abs(u),np.sign(u),0.)
    x=lerp(565.*u,tip[...,0],v)
    y0=q[...,1]+10-3*u**12
    y=lerp(y0,tip[...,1],v)+(24.5-13.5*u**8)*sin(v*pi)
    z=lerp(q[...,2]+8.,tip[...,2],v)
    return vec(x,y,z)

# Lower rubber follows the quarter panel before sweeping round onto
# the shelf, with a continuous tangent at the middle of the glass.
back_xy=half_section((0,0,982,1412),(.088,103,982,1411),(.25,287,977,1404),(.397,439,969,1382),
               (.486,512,955,1342),(.567,564,927,1257),(.672,603,901,1125),
               (.78,636,880,987),(.9,662,869,856),(1.,673,865,756))
def rear(t,s,v):
    start=bar(t,s,1)
    end=back_xy(t)*[s,1,1]
    p=lerp(start,end,v[...,None])
    # The shoulder is convex in both plan and elevation. Return
    # gradually onto the flatter side of the continuous backlight.
    arch=sin(v*pi)
    # Nearly straight longitudinally from the hoop to the deck, with
    # the bend concentrated across the car rather than along the roof.
    dome=arch*(1-sm(.09,.66,t))
    return p+vec(s*arch*12*sin(t*pi),dome*4.8,dome*7.2)

def seal(p,r=12,group='shell',mat='chrome'):
    tube('rubber',p,r,n=9,group=group)
    if mat:
        normal=unit((p-[0,862,325])*[1,1.45,.5])
        tube(mat,p+normal*r*.72,r*.49,n=9,group=group)
def signature(s):
    # A tiny cast script, curved to the hoop with a darker undercut. Units
    # on the drawing are about 1.3 mm. Keep the two sides reading forwards.
    paths=[
        [(0,10),(8,10),(17,10),(23,10)],
        [(13,15),(9,11),(5,6),(5.2,3.6),(9,2.2),(16,4.1),(23,7.3)],
        [(36,10),(31,10.4),(26,9.2),(22,6.5),(20,3.9),(22.4,2.5),(28,3.5),(34.8,7.5),(37,10.2),
         (32.2,4.3),(33,2.7),(37.6,3),(43.4,6.5),(46,11),(41,2.8),(49,9.3),(53.8,10.4),(57,9.3),(60,7.4)],
        [(71,9.7),(66,10.2),(59,7.4),(55.8,4.3),(57.7,2.6),(62.7,3.2),(69.4,7),(72.4,10.5),(65.8,1),
         (62,-3),(57,-4.2),(55.2,-2.6),(58,0.),(65.8,1.9),(75,5.6),(79.7,8.3)],
        [(93,9.9),(86,10.4),(79.6,8.3),(75.6,5),(76.8,2.8),(82.4,3.2),(89.7,7.1),(93,10.4),
         (88.6,4.5),(89.5,2.7),(94,3.4),(102.8,7.)]]
    for pts in paths:
        u,v=curve(*pts,n=len(pts)*4).T
        t=.951-(v+2)*.00122
        b=.5-s*(u/103-.5)*.671
        line=bar(t,s,b)
        # Each reversal in the script starts a new overlapping
        # stroke. Joining those into one sweep would invert its edge.
        d=unit(np.diff(line,axis=0))
        tips=np.flatnonzero(np.sum(d[:-1]*d[1:],axis=1)<-.39)+1
        for start,end in zip(np.r_[0,tips],np.r_[tips,len(d)]):
            casting('rim',line[start:end+1],[s,.31,.024],1.42,2.84)

def door_mirror():
    # The base is pressed to the actual door curvature. The rubber skirt
    # seats under the surface even at the tapered forward end.
    t=span(0,2*pi,41)
    def bezel(material,profile):
        r,h,shift=np.asarray(profile).T[...,None]
        z=-445+shift+58*r*sin(t)
        y=829+.104*(z+445)+16.1*r*(1+.249*sin(t))*cos(t)
        door=vec(-sideX(y,z),y,z)
        n=unit(vec(-1.,sideX(y-.5,z)-sideX(y+.5,z),sideX(y,z-.5)-sideX(y,z+.5)))
        patch(material,door+n*h[...,None],[-1,1,0])
    bezel('rubber',[(.991,-3.,0.),(1.,.7,0.),(.993,2.7,0.),(.947,3.82,0.),(.74,3.88,0.)])
    bezel('chrome',[(.921,2.83,0.),(.918,5.16,0.),(.866,7.37,0.),(.733,11.73,4.),
                    (.552,17.13,11.),(.427,21.3,15.),(.31,22.4,17.),(0.,23.8,17.)])
    # Swaged stem, wider at its heel and a ball joint in the back of
    # the cup. Keep the glass plane shared with the live door mirror.
    mirror=dimensions['wingMirror']
    c=np.array(mirror['cup'])*1000
    axis=unit(np.array(mirror['axis']))
    joint=c-22.*axis-[0,16,0]
    path=curve((-745,842,-429),(-750,850,-425),(-764,866,-414),(-786,886,-396),
               (-805,900,-377),joint,n=23)
    rise=sm(844.,886.,path[:,1])
    foot=14.7-5.3*rise+1.39*sm(895.,911.,path[:,1])
    tube('chrome',path,foot[:,None,None],16,up=[0,0,1])
    bead('chrome',joint,None,[14.8,15.3,13.],n=20,m=12)
    roll('chrome',c,axis,[(.05,-28),(27,-24),(45,-16),(55,-7),(57,-1),(55,7),(51,7),(49,3)],n=56)
    roll('rubber',c,axis,[(50.8,4),(50.9,6.7),(49.74,7.11),(48.7,4)],n=56)
    roll('mirror',c,axis,[(51,4),(23,6),(.01,6)],n=48)

def quarterlight(s):
    # The quarterlight divider is a straight plated extrusion in side
    # elevation. The edges of the pane follow the taper of the windscreen.
    def pane(z,v,offset):
        f=front(s,v)[...,2]
        u=(z-f)/(sideglass(s,1.,v)[...,2]-f)
        return sideglass(s,u,v)+[s*offset,0.,0.]
    def post(v):
        return divider(v)[...,2]
    def border(t,v,r=0):
        return lerp(front(s,v)[...,2]+44.+r,post(v)-17.-r,t)
    q=span(n=33)
    rail=pane(post(q),q,4.)
    tube('rubber',rail,10.6,10)
    tube('chrome',rail+[s*8.,0.,0.],6.74,12)
    tube('steel',rail-[s*7.,0.,0.],4.3,9)
    tube('chrome',pane(front(s,q)[...,2]+18.,q,14.),6.3,10)
    # The fixed vent surround ends at the divider. There is no door
    # frame over the winding glass when the black roof is taken off.
    header=pane(lerp(front(s,1.)[2],post(1.),span(n=10)),1.,0.)
    tube('rubber',header,9.7,10)
    tube('chrome',header+[s*9.,0,0],5.8,10)
    # Straight hinges and a rounded lower front corner. Seat a narrow
    # bright frame in a thicker channel, visible from inside as well.
    # Form the seal and its pair of bright lips in the actual plane
    # of the triangle. Circular fillets in this plane keep the offset
    # curve from folding over at the narrow top of the quarterlight.
    def corners(lo,hi,frontGap,postGap):
        v=np.array([lo,lo,hi,hi])
        f=front(s,v)[...,2]
        z=np.where([True,False,False,True],post(v)-postGap,f+frontGap)
        return pane(z,v,0.)
    def outline(pts,radii,offset=0.):
        left=unit(np.roll(pts,1,axis=0)-pts)
        right=unit(np.roll(pts,-1,axis=0)-pts)
        h=.5*np.arccos(np.sum(left*right,axis=1))
        along=unit(left+right)
        across=unit(right-left)
        r=np.array(radii)
        centres=pts+along*(r/sin(h))[:,None]
        angle=(pi/2-h)[:,None,None]*span(-1,1,12)[None,:,None]
        direction=across[:,None]*sin(angle)-along[:,None]*cos(angle)
        arcs=centres[:,None]+(r-offset)[:,None,None]*direction
        path=[]
        for i,n in enumerate((17,32,4,24)):
            line=lerp(arcs[i,-1],arcs[(i+1)%4,0],span(n=n)[1:-1,None])
            path.extend([arcs[i],line])
        return np.vstack(path+[arcs[0,:1]])
    opening=corners(.042,.944,44.,17.)
    radii=[13.,21.,13.,13.]
    welt=outline(opening,radii)
    edge=outline(corners(0.,1.,17.,0.),[4.,5.,5.,4.])
    frame=np.stack([edge,welt])
    for sign in [-1,1]:
        patch('rim',frame+[sign*s*4.,0,0],[sign*s,0,0])
    tube('rubber',welt,7.74,9,up=[s,0,0])
    inner=outline(opening,radii,6.1)
    for offset,radius in [(8.,3.33),(-5.14,2.82)]:
        tube('rim',inner+[s*offset,0.,0.],radius,8,up=[s,0,0])
    # Upper pivot with a machined joint, then a cast shoe and rotating
    # inboard latch along the lower edge.
    v=.791
    pivot=pane(border(0.,v),v,12.)
    axis=unit(vec(-s*.29,1.,.59))
    roll('chrome',pivot,axis,[(.1,-21),(5,-19),(7,-11),(7,-3),(5.6,-2),(5.6,.4),
                             (8.4,1.3),(9.,12),(8.4,16),(6.,20),(.08,22)],n=17)
    roll('black',pivot,axis,[(5.8,-2.23),(6.,.83)],n=17)
    bead('chrome',pivot+[-s*3.,9.,2.],None,[10.,13.,8.],n=13,m=8)
    v=.098
    latch=pane(post(v)-41.,v,0.)
    roll('rubber',latch,[s,0,0],[(.1,-11),(15.,-9),(16.,4),(13.4,8.4),(.1,8.6)],n=22)
    roll('chrome',latch,[s,0,0],[(15.,4),(13.3,9.1),(10.7,10.9),(9.1,9.1),
                              (7.9,10.6),(0,11.8)],n=22)
    tube('chrome',latch+[[-s*6.,-18,11],[-s*9.,-10.,-8.],[-s*10.,0.,-2.]],7.,11)
    tube('rim',latch+[[-s*4.,-19,-80],[-s*4.,-18.,-28],[-s*3.,-14.,-16],
                     [-s*4.,-3.,-11.]],4.9,9)
    stem=curve((-s*16.,0.,0.),(-s*24.,9.,-4.),(-s*27.,22.,-6.),(-s*29.,45.,-5.),n=13)
    tube('chrome',latch+stem,4.68,10,up=[0,0,1])
    bead('rim',latch+stem[-1],None,[5.,6.3,5.2],n=11)
    bead('steel',latch+[-s*15.,0.,.0],None,[9.,11.4,11.4],n=15,m=11)

def wiper(f):
    # A spring arm and articulated bows hold the wiping rubber against
    # the compound curve of the screen. Trace each contact on the glass,
    # then offset along its own normal rather than a single world axis.
    def rail(t,h):
        u=f-.99+.63*t
        v=.113-.061*t
        du=front(u+.001,v)-front(u-.001,v)
        dv=front(u,v+.001)-front(u,v-.001)
        normal=unit(np.cross(dv,du))
        return front(u,v)+normal*np.asarray(h)[...,None]
    def strip(path,width,depth):
        along=unit(np.gradient(path,axis=0))
        across=unit(np.cross(along,[0,1,-1]))
        high=np.cross(across,along)
        p=vec(width*.5,depth*.5)
        corners=np.array([[1.,1.],[-1.,1.],[-1.,-1.],[1.,-1.]])*p
        edge=path[:,None]+across[:,None]*corners[:,0,None]+high[:,None]*corners[:,1,None]
        for i in range(4):
            pair=edge[:,[i,(i+1)%4]]
            patch('enamel',pair,(pair-path[:,None]).mean(axis=(0,1)))
    t=span(n=29)
    tube('rubber',rail(t,2.6),3.45,n=8)
    strip(rail(t,7.2),8.1,5.2)
    for start in [.079,.547]:
        u=span(n=11)
        k=start+.374*u
        strip(rail(k,9.4+8.8*(1.-(u*2.-1.)**2)),7.9,4.1)
        for grip in [k[0],k[-1]]:
            bead('enamel',rail(grip,8.),None,[5.4,5.1,5.7],n=8,m=4)
    u=span(n=15)
    strip(rail(.266+.468*u,18.+9.8*(1.-(u*2.-1.)**2)),8.7,4.7)
    for t,v in [(.266,18.),(.734,18.),(.5,28.)]:
        roll('grilleSilver',rail(t,v),[0,1,1],[(.04,-5.),(2.6,-4.7),(2.8,5),(.04,5)],n=9)
    x,_,z=front(f-.44,0.)
    z-=36.
    base=vec(x,deck(x,z)-3.,z)
    up=unit(vec(0.,1.,-.29))
    roll('rubber',base,up,[(12.,-1.),(14.,3.),(12.,7.),(.1,7.)],n=16)
    roll('rim',base,up,[(11.,6.),(11.,8.),(9.,10.),(9.,17.),(.1,17.)],n=17)
    roll('enamel',base,up,[(9.,14.),(11.,17.),(11.,25.),(.1,26.)],n=13)
    roll('steel',base,up,[(6.,25.),(6.,30.),(.1,30.)],n=6)
    neck=base+up*21.
    coupler=rail(.5,28.)
    elbow=lerp(neck,coupler,.416)+[0,12.,-9.]
    strip(curve(neck,elbow,coupler,n=18),9.,4.3)
    strip(curve(neck,lerp(neck,elbow,.43)+[0,1.,-2.],elbow,n=9),13.4,8.2)
    bead('enamel',coupler,None,[10.,5.8,6.7],n=11,m=6)

def windscreen():
    # A single continuous weatherstrip turns around all four corners.
    # Sample each circular quadrant by angle. Keep the glass UVs tied
    # to the actual height, including the dense rows near the corners.
    a=span(0.,pi*.5,13)
    w=.963
    v=np.r_[.129*(1.-cos(a)),span(.129,.916,25)[1:-1],.916+.084*sin(a)]
    limit=w-np.r_[.126*(1.-sin(a)),np.zeros(23),.079*(1.-cos(a))]
    st,t=np.meshgrid(span(n=61),v)
    u=(st*2-1)*limit[:,None]
    p=front(u,t)
    patch('windows',p,[0,.7,-1],uv=vec(st,t))
    # Fill the triangular corners between the seal and pillars.
    for s in [-1,1]:
        xx=s*lerp(limit[:,None],1.008,span(n=11))
        lip=front(xx,v[:,None])
        patch('ivory',lip,[s*.5,.7,-1])
    def loop(m):
        return np.concatenate((m[0],m[1:,-1],m[-1,-2::-1],m[-2::-1,0]))
    a,b=loop(u),loop(t)
    dv=front(a,b+.001)-front(a,b-.001)
    du=front(a+.001,b)-front(a-.001,b)
    normal=unit(np.cross(dv,du))
    rail=loop(p)
    tube('rubber',rail,12.1,12,up=[0,1,-1])
    tube('chrome',rail+11.15*normal,4.16,10,up=[0,1,-1])
    # The inside reveal follows the SAME glass. A separate straight
    # extrusion ran across the curved corner in the driver's view.
    tube('leather',rail-15.8*normal,16.,13,up=[0,1,-1])
    tube('rubber',rail-6.3*normal,11.6,10,up=[0,1,-1])

def greenhouse():
    windscreen()
    # Continuous header and the inner receiver for the removable top.
    u=span(-1.,1.,65)
    lintel=front(u,1.)
    # Sweep a single painted pressing from pillar to pillar over
    # both radiused corners. Keep open tube ends under the scuttle.
    def post(s):
        edge=front(s,span(0,.934,39))+[s*4,-2,-1]
        seat=edge[0]-unit(edge[1]-edge[0])*29.
        start=edge[-1]
        mid=front(s,1.)+[s*5,0,4]
        stop=front(s*.946,1.)+[0,1,8]
        t=span(n=12)[1:-1,None]
        bend=(1-t)**2*start+2*t*(1-t)*mid+t**2*stop
        return np.vstack([seat,edge,bend])
    rail=np.vstack([post(-1),front(u*.946,1.)+[0,1,8],post(1)[::-1]])
    radius=16.5+3.2*sm(1201,1129,rail[:,1])
    tube('ivory',rail,radius[:,None,None],20,up=[0,1,-1])
    lining=rail+vec(-np.sign(rail[:,0])*sm(300,556,abs(rail[:,0]))*14,-10,13)
    tube('leather',lining,21.,16,up=[0,1,-1])
    tube('rubber',lintel+[0,-6,19],11.,10,up=[0,1,0])
    tube('leather',lintel+[0,-18,24],16.,12,up=[0,1,0])
    for s in [-1,1]:
        # Rain gutter, window rubber and vent shut.
        # Keep a column on the exact divider, even as the width of
        # the vent pane changes. The two panes have separate normals.
        v=span(n=21)[:,None]
        start=front(s,v)[...,2]
        join=(divider(v)[...,2]-start)/(bar(1.-.361*v,s,0.)[...,2]-start)
        corner=sideglass(s,span(n=5)*join,v)
        pane=sideglass(s,lerp(join,1.,span(n=19)),v)
        patch('windows',corner,[s,0,0])
        patch('windows',pane,[s,0,0])
        pp=np.concatenate([corner[:,:-1],pane],axis=1)
        # The upper arris of the frameless side glass is visible
        # roof-off. Roll a 4.6 mm polished edge into the cabin.
        edge=pane[-1]
        theta=span(0,pi,8)[:,None]
        outside=unit(vec(s, .33, 0.))
        rise=unit(vec(-s*.33,1.,0.))
        arc=2.3*((cos(theta)-1.)*outside+sin(theta)*rise)
        patch('windows',edge+arc[:,None,:],[0,1,0])
        for line,radius,mat in [(pp[0],11,'chrome'),(pp[:,-1],12,None),(pp[:,0],10,'chrome')]:
            seal(line,radius,mat=mat)
        quarterlight(s)
        # Top of each door, transition from the beltline to the leather door card
        rail=sideglass(s,span(n=39),0.)
        patch('ivory',np.stack([rail+[s*9,-10,0],vec(s*640,839,rail[:,2])]),[0,1,0])
        # The inner return sits just outboard of the 1,296 mm dash.
        # A broader door pad would bury the fuel and headlight pulls.
        box('leather',[s*687,590,-16],[65,503,1150],24)
        tube('leather',rail+[-s*18,-23,0],21,10)
        tube('chrome',rail+[s*7,-6,0],6,8)
        # Brushed hoop, return, inner liner and perimeter gasket
        t,b=np.meshgrid(np.r_[span(0,.602,33),span(.602,1,22)[1:]],span(n=13))
        p=bar(t,s,b)
        patch('steel',p,[s,1,0])
        # A thin polished edge on the brushed band. Carry it out to
        # the face of the rubber instead of burying it inside the seal.
        for row in (p[0],p[-1]):
            tube('rubber',row,6,8)
        outward=unit(np.cross(np.gradient(p[0],axis=0),p[-1]-p[0]))*(-s)
        tube('rim',p[0]+outward*6.9+[0,0,9.3],3.35,9)
        inside=p+vec(-s*19*t,-26*(1-t*t),0)
        patch('leather',inside,[-s,-1,0])
        patch('rubber',np.stack([p[0],inside[0]]),[0,0,-1])
        patch('rubber',np.stack([p[-1],inside[-1]]),[0,0,1])
        # The smooth early band carries a small script at its foot.
        signature(s)
        t,v=grid(42,24)
        pane=rear(t,s,v)
        # The glass is continuous across the centre. Match its tangent
        # exactly to remove a doubled reflection on the centreline.
        dn=unit(np.cross(np.gradient(pane,axis=1),np.gradient(pane,axis=0)))
        dn[:,0,0]=0
        # Rows meet at one point at the foot of the band. The glass
        # there has no longitudinal derivative of its own.
        dn[:,-1]=unit(dn[:,-2].mean(axis=0))
        dn*=np.sign(dn[11,5,2])
        patch('windows',pane,[s,1,1],normal=unit(dn))
        seal(pane[0],11)
        seal(pane[-1],12)
        # Piece of the rear shelf that connects the glass to the wing.
        lower=pane[-1]
        x=abs(lower[:,0]);z=lower[:,2]
        y=np.where(x<bonnet(z),deck(x,z),hoodBand(np.clip((x-bonnet(z))/(shoulder(z)-bonnet(z)),0,1),z)[1])
        foot=vec(s*x,y-17,z+13)
        patch('ivory',np.stack([lower,foot]),[s,1,1])
        tube('shut',lower+[s*2.8,-9.1,9],5.8,7)
        tube('chrome',lower+[s*4.2,-7.7,12.5],3.3,7)
        # A bound black parcel shelf follows the foot of the wraparound.
        # Below the window the inner deck is upholstered, right up to the
        # perimeter seal, even at the very shallow side corners.
        k,r=grid(56,23)
        base=back_xy(k*.854)
        x=base[...,0]
        z=lerp(710,base[...,2]-2,r)
        t=np.clip((x-bonnet(z))/(shoulder(z)-bonnet(z)),0,1)
        y=np.where(x<bonnet(z),deck(x,z),hoodBand(t,z)[1])
        interior=vec(s*(x-4*k),y+5.4,z)
        patch('hide',interior,[0,1,0])
        tube('leather',interior[0]+[0,-4,-2],8,10)
        # Dress the cut end of the steel with a compressible foot gasket.
        b=span(n=23)
        foot=bar(1.,s,b)
        patch('rubber',np.stack([foot,foot+[0,-12,0]]),[s,0,0])
        tube('rubber',foot+[s*1.5,-2.5,0],5.3,9)
        tube('rim',foot+[s*2.6,1.3,0],2.6,8)
        tube('rubber',interior[-1],7,10)
    # A complete removable panel with a curved headliner and chrome gutters.
    u,v=grid(65,21)
    p=roof(2*u-1,v)
    patch('top',p,[0,1,0],group='panel')
    patch('leather',p-[0,21,0],[0,-1,0],group='panel')
    # A bound drop at the gutters bridges the taper of the side
    # opening and the different pitch of the vinyl outer surface.
    for s,edge in [(-1,p[:,0]),(1,p[:,-1])]:
        # The rail and its weatherstrip come away with the vinyl.
        rail=sideglass(s,span(n=len(edge)),1.)
        patch('top',np.stack([edge,rail+[s*2.5,3.,0.]]),[s,0,0],group='panel')
        tube('rubber',rail,11.,10,group='panel')
    for line in (p[:,0],p[:,-1],p[0],p[-1]):
        tube('rubber',line-[0,10,0],13,10,group='panel')
    # Narrow bead on the removable black rain gutter.
    for line in (p[:,0],p[:,-1]):tube('rubber',line,4.8,9,group='panel')
    # Chrome stalk and round mirror, on the driver's door only.
    door_mirror()
    for f in (.10,.86):
        wiper(f)
