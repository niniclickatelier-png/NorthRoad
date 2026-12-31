"""Build the two rocky shoulders separating the inlet from the valley."""
import numpy as np
from scipy.ndimage import gaussian_filter
from moraine import fade, DX, DS


def cape(h):
    # The survey stores the returning road before the starting station.
    rect = np.s_[1166:1536, 1296:1520]
    base = h[rect]
    x = (np.arange(rect[1].start, rect[1].stop, dtype='f')-1536)*DX
    s = np.arange(rect[0].start, rect[0].stop, dtype='f')[:, None]*DS-8100.
    rng = np.random.default_rng(76381)

    def grain(a,b):
        q = gaussian_filter(rng.standard_normal(base.shape,dtype='f'),(a/DS,b/DX))
        return q/q.std()

    # Fold the two ridges inland, leaving a bench with smaller outcrops
    # on the shore. Break the saddle with gullies facing the bay.
    bank = grain(32,54)
    ribs = grain(18,8)
    worn = grain(6,14)
    v = s+1090.+13.*bank
    cap = 123.*np.exp(-((x+655.+.36*v)/378.)**2-(v/264.)**2)
    v = s+850.+9.*bank
    toe = 73.*np.exp(-((x+352.+.52*v)/205.)**2-(v/245.)**2)
    top = np.maximum(cap,toe)+.24*np.minimum(cap,toe)
    draw = np.minimum(2.7,abs(.56*bank+.81*ribs))
    lift = 5.93*bank-6.34*(draw-.72)+2.34*worn
    ridge = (top+lift)*fade(140,290,-x)-15.
    rim = fade(-1900,-1600,s)*fade(0,-400,s)*fade(125,245,-x)*fade(1675,1410,-x)
    base += rim*np.maximum(0.,ridge-base)
