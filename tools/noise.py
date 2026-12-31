"""Seamless multi-scale stochastic volumes pre-integrated for the cloud deck."""
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter
rng=np.random.default_rng(57)
w=1536
p=np.mgrid[:w,:w].astype('f')/w
def tile(n):
    return map_coordinates(rng.standard_normal((n,n),dtype='f'),p*n,order=3,mode='grid-wrap')
def fbm(n,octaves,decay):
    return sum(tile(n*2**i)*decay**i for i in range(octaves))
def remap(x):return np.clip(.5+x/(x.std()*5),0,1)
coverage=fbm(7,8,.66)
billow=fbm(34,6,.62)
wisps=fbm(13,7,.58)
img=np.stack([remap(coverage),remap(billow),remap(wisps)],2)
Image.fromarray(np.uint8(img*255)).save('public/textures/clouds.webp',quality=96)
