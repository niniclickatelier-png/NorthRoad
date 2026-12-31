"""Trace the high-frequency occlusion of body, brightwork, and pavement.

Each vertex sees the same spherical Fibonacci set of 128 directions. Split
visible irradiance by sky and lower hemisphere so that it can be relit at
runtime. Nearby obstructions absorb more light than distant ones.
"""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
from embreex import rtcore_scene
from embreex.mesh_construction import TriangleMesh
from coach import ROOT,cache

def integrate(meshes):
    scene=rtcore_scene.EmbreeScene()
    handles=[]
    for group,mat,p,n,uv,idx in meshes:
        if mat not in {'windows','headlamp','badge'}:
            handles.append(TriangleMesh(scene,p,idx.astype('i')))
    p=np.vstack([m[2] for m in meshes])
    n=np.vstack([m[3] for m in meshes])
    orig=np.ascontiguousarray(p+n*.0026,dtype=np.float32)
    w,h=264,408
    xx,zz=np.meshgrid(np.linspace(-2.2,2.2,w),np.linspace(-3.4,3.4,h))
    pavement=np.ascontiguousarray(np.c_[xx.ravel(),np.full(w*h,.004),zz.ravel()],'f')
    contact=np.zeros(w*h,'f')
    count=128
    energy=np.zeros((len(p),3),'f');weights=np.zeros((len(p),3),'f')
    field=np.zeros((len(p),count//4),'u1')
    for i in range(count):
        y=(i+.5)*2/count-1
        r=np.sqrt(1-y*y)
        a=i*2.3999632
        d=np.array([[r*np.cos(a),y,r*np.sin(a)]],'f')
        cosine=np.maximum(0,np.sum(n*d,axis=1))
        dist=scene.run(orig,d,query='DISTANCE')
        hit=dist<4.34
        code=np.where(hit,(dist>.035).astype('u1')+(dist>.50),3).astype('u1')
        field[:,i//4]|=code<<(i%4*2)
        trans=np.where(hit,.025+.36*np.minimum(1.,dist/.92),1)
        layer=int(y<0)
        energy[:,layer]+=cosine*trans
        weights[:,layer]+=cosine
        energy[:,2]+=cosine*(1-np.exp(-np.minimum(dist,.9)*14))
        weights[:,2]+=cosine
        if y>0:
            t=np.minimum(5,scene.run(pavement,d,query='DISTANCE'))
            contact+=y*np.exp(-t*1.32)*(4/count)
    field.tofile(cache/'visibility.2bit')
    # Blue is diffuse micro-occlusion independent of the normal.
    vis=np.divide(energy,weights,out=np.ones_like(energy),where=weights>1e-6)
    color=np.uint8(np.round(np.clip(np.c_[vis,np.ones(len(p))],0,1)*255))
    Image.fromarray(np.uint8(np.clip(gaussian_filter(contact.reshape(h,w),1.09),0,1)*255)).save(ROOT/'public/textures/contact.webp',lossless=True)
    return np.split(color,np.cumsum([len(m[2]) for m in meshes])[:-1])
