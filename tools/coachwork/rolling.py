from body import *

def wheels():
    for sign in [-1,1]:
        for axial in [-1,1]:
            name='wheel'+('L' if sign<0 else 'R')+('F' if axial<0 else 'B')
            track=dimensions['frontTrack' if axial<0 else 'rearTrack']
            c=np.array([sign*track*500,HUB,axial*AX])
            a=np.array([sign,0,0])
            def spin(mat,profile,n=64,**kw):roll(mat,c,a,profile,n=n,group=name,**kw)
            # Forged 6J x 15, 185/70 VR15. The workshop section is
            # 196 mm at the bulge, narrowing again into the bead.
            spin('tread',[(196,-72),(211,-79),(228,-89),(249,-95),(267,-98),(285,-96),(304,-85),
                          (318,-72),(322,-63),(324,-43),(dimensions['tread']*1000,0),(324,43),(322,63),
                          (318,72),(304,85),(285,96),(267,98),(249,95),(228,89),
                          (211,79),(196,72)],72)
            # Raised mouldings follow the arc of the outer sidewall.
            for r,h in [(211,79),(228,89),(267,98),(285,96)]:
                spin('tyre',[(r-1,h-1),(r,h+.49),(r+2,h-1)],54,flip=True)
            spin('tyre',[(249,95),(251,96.2),(253,95)],72,flip=True)
            spin('sidewall',[(233,91.1),(241,93.4),(249,95.7),(267,98.7),(281,97.1)],96,flip=True)
            # Forged face with a deep polished lip
            spin('rim',[(217,64),(210,72),(205,79),(199,81),(195,78),(193,74),(190,67),(185,59),(178,57),(175,55)],80)
            spin('enamel',[(177,56),(171,54),(166,51),(161,45),(159,38),(162,31),(171,-70),(211,-70)],80)
            spin('disc',[(154,-11),(157,-6),(157,1),(155,2),(97,2),(84,6),(70,11),(.1,11)],42)
            spin('enamel',[(83,14),(82,37),(79,43),(72,45),(58,47),(42,58),(34,66),(.01,67)],50)
            spin('rim',[(39,61),(39,69),(37,72),(35,72),(34,71.5),(33,72),(31,73),(.1,73.8)],48)
            spin('rim',[(48,54),(45,60),(42,66),(39.8,67),(38,66)],50)
            # The centre disk carries shallow unpainted relief on early wheels.
            cap=curve((-14,11),(0,14),(14,11),(13,2),(11,-6),(0,-15),(-11,-6),(-13,2),n=38,periodic=True)
            tube('disc',c+vec(sign*73.5,cap[:,1],cap[:,0]),.678,5,group=name,up=[1,0,0])
            tube('rim',c+vec(sign*74,cap[:,1]+.4,cap[:,0]*.89),.561,5,group=name,up=[1,0,0])
            for y0 in [-3.5,.4,3.9,7.8]:
                x0=2.5 if y0<3 else -10
                tube('disc',c+vec(sign*73.7,y0,[x0,x0+6]),.573,5,group=name,up=[1,0,0])
            for i in range(5):
                b=2*pi*i/5+.38
                radial=np.array([0,cos(b),sin(b)])
                tangent=np.cross(a,radial)
                # Recessed black web. The triangular air holes round
                # into the barrel and the hub, leaving a ledge under
                # the rounded silver face of each forged petal.
                for metal,section in [
                    ('enamel',[(44,.585,56),(62,.43,46),(77,.536,45),(82,.512,45),(87,.451,45),
                       (96,.401,44),(123,.367,43),(141,.361,44),(149,.372,45),(156,.403,45),
                       (160,.453,44),(164,.506,42),(168,.523,40)]),
                    ('rim',[(37,.596,66),(42,.553,67),(46,.454,66),(53,.352,64),
                       (61,.301,62),(73,.285,59),(97,.272,57),(127,.258,55.5),(145,.255,55),
                       (151,.251,54.7),(156,.241,53.7),(160,.224,51),(162,.19,47),(163,.163,41)])]:
                    r,angle,relief=np.array(section).T[:,:,None]
                    w=np.array([-1,-.98,-.91,-.79,-.55,0,.55,.79,.91,.98,1])
                    theta=w*angle
                    ray=cos(theta)[...,None]*radial+sin(theta)[...,None]*tangent
                    if metal=='rim':
                        # A narrow chamfer takes the highlight around
                        # the corner and under the end of the spoke.
                        r=r-3.*w*w*sm(112,160,r)
                        relief=relief-(.9*w*w+2.7*w**6+6.4*w**14)*sm(36,61,r)
                    else:
                        relief=relief-1.*w*w-6.*w**12
                    p=c+ray*r[...,None]+relief[...,None]*a
                    patch(metal,p,a,group=name)
                    for j in (0,-1):
                        edge=p[:,j]
                        patch('enamel',np.stack([edge,edge-a*17]),tangent*(1 if j else -1),group=name)
                # Recessed lug bolt with a six-sided head
                ang=b+pi/5
                hub=c+np.array([0,65*cos(ang),65*sin(ang)])
                roll('black',hub,a,[(13.8,44),(13,47),(11,48),(.1,48)],n=14,group=name)
                roll('enamel',hub,a,[(11.4,45),(11.3,48),(11.4,62),(10,64),(8.4,65),(.1,65)],n=6,group=name)
                roll('disc',hub,a,[(7.2,64),(7,65.2),(5.7,65.8),(.1,65.8)],n=10,group=name)
            # The caliper follows the steering knuckle while the rim turns.
            upright='upright'+name[-2:]
            box('disc',c+[sign*1,18,109],[44,109,52],16,n=2,group=upright)
            for y in [-17,41]:
                bead('disc',c+[sign*19,y,106],None,[7,14,21],n=9,group=upright)
            # Tubeless valve in the recessed rim.
            ang=2.362
            stem=c+np.array([0,170*cos(ang),170*sin(ang)])
            roll('tyre',stem,a,[(6,48),(5.4,60),(4.8,67),(3.7,74),(.01,74)],n=10,group=name)
            roll('enamel',stem,a,[(4.8,67),(4.7,76),(3.8,77),(.01,77)],n=10,group=name)

def cushion(x):
    # Front edge rolls down over the pan. Continue the nine backrest
    # pleats round the nose with narrow pressed seams between them.
    box('leather',[x,411,100],[487,103,486],42,n=3)
    yz=curve((403,-136),(428,-146),(477,-143),(506,-117),(518,-71),
             (515,-5),(506,81),(500,145),(502,213),(506,271),
             (488,311),(427,320),(403,307),n=31,smooth=False)
    y,z=yz.T
    normal=unit(np.stack((np.gradient(z),-np.gradient(y)),axis=1))
    u=np.array([-18.5,-17.2,-14.2,-8,0,8,14.2,17.2,18.5])
    a=abs(u/18.5)
    for k in range(-4,5):
        relief=2.3-7.4*a**6+.4*sin(z[:,None]*.068+k)*(1-a)
        patch('hide',vec(x+k*37+u,y[:,None]+normal[:,0:1]*relief,
                         z[:,None]+normal[:,1:]*relief),[0,1,0])
    for side in (-1,1):
        # Profile of the smooth bolster from the inside welt to the pan.
        section=curve((166.5,-5.1),(169,2),(177,8),(199,14),(224,11),
                      (241,1),(251,-23),(251,-56),(234,-70),n=17,smooth=False)
        width,h=section.T
        crown=sm(-133,-21,z)*sm(308,148,z)
        # Sink the raised edge gently into the rolled lip.
        relief=h[None,:]+sm(166,202,width)*crown[:,None]*8
        bx=x+side*(width-sm(181,250,width)*sm(-58,-146,z)[:,None]*14)
        fold=sm(-3,-67,h)
        by=lerp(y[:,None]+normal[:,0:1]*np.maximum(relief,-8),
                416+.19*(y[:,None]-416),fold)
        bz=lerp(z[:,None]+normal[:,1:]*np.maximum(relief,-8),
                90+.86*(z[:,None]-90),fold)
        patch('leather',vec(bx,by,bz),[0,1,0])
        tube('hide',vec(x+side*167.2,y+normal[:,0]*.9,z+normal[:,1]*.9),2.1,6,up=[1,0,0])

def interior():
    for s in (-1,1):
        x=337*s
        # Front seats, pronounced bolsters and pleated backs
        cushion(x)
        tilt=.237
        R=np.array([[1.,0.,0.],[0.,cos(tilt),sin(tilt)],[0.,-sin(tilt),cos(tilt)]])
        def seatpart(mat,off,size,r):
            box(mat,[x,734,338]+off@R,size,r,n=3,basis=R)
        seatpart('leather',[0,0,15],[487,571,102],50)
        for k in range(-4,5):
            seatpart('hide',[k*37,-4,-31],[37,524,59],16)
        for j in [-1,1]:
            seatpart('leather',[j*203,-2,-18],[127,567,152],65)
            p=curve((s*8,-288,46),(j*184,-267,55),(j*231,-231,51),(j*233,227,48),(j*172,274,55),(0,284,49),n=40)
            tube('hide',[x,734,338]+p@R,2.76,5)
            tube('chrome',vec(x+79*j,span(1000,1081,2),407),6)
        box('leather',[x,1090,417],[313,148,117],55,n=5,basis=R)
        tube('hide',curve((x-136,1142,459),(x,1153,479),(x+136,1142,459)),2,6)
        box('leather',[x,694,933],[475,283,140],46)
    # Period dash and centre tunnel
    box('leather',[0,791,-523],[1296,112,335],54,n=4)
    box('leather',[0,683,-574],[1311,195,198],38,n=3)
    box('hide',[0,362,24],[191,132,1112],47)
    tube('chrome',np.array([[0,378,-113],[0,602,-45]]),7,9)
    bead('wood',[0,624,-41],None,[31,35,32],n=18)
    # Interior mirror
    # The top of the frame must clear the inside surface across its width.
    # Offset the mirror on a ball joint below the roof header.
    box('rubber',[0,1262,-127],[54,18,43],7)
    tube('steel',curve((0,1263,-122),(-2,1240,-137),(-7,1222,-174),(-14,1203,-191),n=12),6.2)
    bead('steel',[-14,1200,-191],None,[11,12,11],n=11)
    box('rubber',[-14,1179,-187],[209,66,22],10,n=4,group='mirrorGlass')
    box('mirror',[-14,1179,-175],[197,54,8],4,group='mirrorGlass')
    box('rubber',[-14,1146,-181],[32,13,13],4,group='mirrorGlass')
    # Exterior view of the four-spoke wheel and butterfly horn pad.
    c=np.array([-322,790,-151])
    a=unit(np.array([0,.46,1.]))
    roll('leather',c,a,[(188+12*cos(v),13*sin(v)) for v in span(0,pi*2,15)],n=57,group='steering')
    roll('leather',c,a,[(.1,-236),(41,-218),(48,14),(43,23),(.1,26)],n=28,group='steering')
    up=unit(np.array([0,1.,-.46]))
    across=np.array([1.,0.,0.])
    frame=np.array([across,up,a])
    box('leather',c+a*32,[79,64,28],8,group='steering',basis=frame)
    for sign in [-1,1]:
        for d in [-1,1]:
            axis=unit(across*sign+up*d*.293)
            basis=np.array([axis,np.cross(a,axis),a])
            box('leather',c+axis*104+a*13,[165,29,13],5,group='steering',basis=basis)
            box('leather',c+axis*65+a*34,[100,29,19],5,group='steering',basis=basis)
        box('rubber',c+across*116+a*32,[12,94,19],4,group='steering',basis=frame)
