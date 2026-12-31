"""Master the original Sound takes into the sample bank used by engine.js.

Run at the repo root with NumPy, SciPy and FFmpeg. The session WAVs are
private inputs like the radio masters. The game only needs the FLAC.
"""
from pathlib import Path
from functools import cache
import json
import subprocess

import numpy as np
from scipy import signal
from scipy.io import wavfile
from scipy.ndimage import uniform_filter1d

rate = 32000
tau = 2 * np.pi
slices, master = {}, []


@cache
def source(seconds):
    path, = Path('.cache/raw').glob(f'music-{seconds}s-*.wav')
    fs, stereo = wavfile.read(path)
    assert fs == 48000 and stereo.dtype == np.int16
    return signal.resample_poly(stereo.mean(axis=1) / 32768, 2, 3)


def cut(seconds, start, end):
    return source(seconds)[round(rate * start):round(rate * end)].copy()


def filtered(x, hz, kind='lowpass', order=3):
    sos = signal.butter(order, hz, btype=kind, output='sos', fs=rate)
    return signal.sosfiltfilt(sos, x)


def level(x, rms=.135):
    return x * (rms / np.mean(x*x)**.5)


def ease(n):
    return np.sin(np.linspace(0, tau/4, n))**2


def splice(x, n):
    # The head and tail have the same crank angle. Crossfade at unity
    # voltage for coherent pressure pulses, leaving no doubling at the join.
    a = ease(len(x)-n)
    y = x[:n].copy()
    y[:len(a)] = x[n:] * (1-a) + x[:len(a)] * a
    return y


def store(name, x, rpm=0, loop=False):
    # Pad the cut in both directions. decodeAudioData resamples the entire
    # bank to the device rate before the game extracts the individual cuts.
    loop = loop or rpm > 0
    guard = rate // 20
    start = (sum(map(len, master)) + guard) / rate
    meta = [start, len(x)/rate]
    if rpm:
        meta.append(rpm)
    slices[name] = meta
    peak = np.max(np.abs(x))
    print(f'{name:12} {meta!s:24} peak {peak:.3f}, rms {np.mean(x*x)**.5:.3f}')
    assert peak < .995
    master.append(np.pad(x, guard, mode='wrap' if loop else 'constant'))


def order(name, take, rpm, duration, partial, track, bass, treble, low_cut=24):
    """Follow a loud harmonic through a pull; sample in crank angle.

    track is a sparse guide in (seconds, Hz). Demodulation measures the
    remaining phase error. Leave individual compression strokes, rattles
    and sizzle alone. Four firings per two turns, including across seams.
    """
    t, f = np.array(track).T
    x = cut(take, t[0], t[-1])
    phase = np.cumsum(np.interp(t[0]+np.arange(len(x))/rate, t, f)) * (tau/rate)
    error = filtered(x * np.exp(-1j*phase), 6, order=4)
    firing = (phase + np.unwrap(np.angle(error))) / (tau*partial)
    assert np.all(np.diff(firing) > 0)
    first = np.ceil(firing[0]+2)
    n = round(duration*rate)
    count = round(duration*rpm/30)
    assert count % 4 == 0 and np.isclose(count*30, rpm*duration)
    length = int((firing[-1]-first-2)*30*rate/rpm)
    assert length > n + .15*rate, (name, length/rate)
    positions = first + np.arange(length)*rpm/(30*rate)
    y = np.interp(positions, firing, filtered(x, low_cut, 'highpass'))
    # Keep the warm exhaust note and the broad mechanical top independently
    # voiced. A slight levelling pass removes the dyno's volume ramp.
    y += bass*filtered(y, 155) + treble*filtered(y, 360, 'highpass')
    if name == 'valves':
        # The lid resonates around 1.9 kHz. Keep the tappet attacks
        # without that narrow ringing following every revolution.
        y -= .78*filtered(y, (1480, 2270), 'bandpass')
    if name == 'coast':
        # Even out individual combustion pops here. The live mix
        # places the pronounced ones on actual throttle lifts.
        bright = filtered(y, 172, 'highpass')
        rms = np.sqrt(uniform_filter1d(bright*bright, int(.081*rate)))
        y -= bright*np.clip(1-np.median(rms)/rms, 0, .79)
    power = uniform_filter1d(y*y, int(.32*rate))
    y /= np.maximum(power, 1e-8)**.42
    y = splice(y, n)
    # Put the pressure maximum of the firing order at the same phase in
    # each bank. This avoids a hollow note midway through load transitions.
    offset = np.angle(np.fft.rfft(y)[count]) / tau
    y = np.roll(y, round(offset*n/count))
    # Preserve the high crest factor of the valve clatter.
    store(name, level(y, .10 if name == 'valves' else .135), rpm)


def transient(name, take, start, end, hp, volume, hi=0):
    x = filtered(cut(take, start, end), hp, 'highpass')
    x += hi*filtered(x, 860, 'highpass')
    x[:96] *= ease(96)
    x[-960:] *= ease(960)[::-1]
    store(name, x*volume/np.max(np.abs(x)))


def build():
    starter = filtered(cut(14, 2.17, 6.77), 36, 'highpass')
    starter += 1.85*filtered(starter, 250, 'highpass')
    starter *= np.interp(np.arange(len(starter))/rate,
                         [0, .42, .62, 1.4, 2.7, 4.6], [4, 3.4, 1, .81, 1.3, 2.15])
    starter[:160] *= ease(160)
    starter[-rate:] *= ease(rate)[::-1]
    store('starter', starter*.84/np.abs(starter).max())
    transient('pedal', 10, 3.01, 3.31, 76, .69, 1.15)
    transient('release', 10, 8.21, 8.61, 59, .73, 1.1)
    transient('slide', 18, 2.53, 2.70, 110, .70, .28)
    transient('click', 18, 13.08, 13.22, 122, .68)
    # Each slot gets its own detent. Align the impact 115 ms into each
    # clip so the short movement sound leads the lever seating on screen.
    for gear, hit in enumerate([1.18, .59, 6.67, 10.91, 17.28], 1):
        transient(f'gear{gear}', 18, hit-.115, hit+.285, 64, .78, .24)
    transient('pop', 22, 17.67, 17.81, 198, .75, .48)
    transient('puff', 22, 17.965, 18.145, 165, .75, .3)

    order('idle', 14, 900, 3.6, 3, [(8.67, 72), (13.92, 71)], .09, -.54)
    order('valves', 16, 900, 4.4, 3, [(9.08, 68), (13, 67), (15.9, 69)], 0, 0, 245)
    order('low', 22, 1500, 2, 1, [(6.22, 43), (7.4, 54), (8.92, 72)], 0, .96)
    order('cruise', 13, 2400, 10, 1.5, [(.23, 127), (6, 128), (12.83, 126)], -.14, .07)
    order('pulling', 22, 3000, 3.6, 1, [(8.6, 68), (10.5, 91), (12.5, 113), (13.71, 126)], -.13, .74)
    order('high', 22, 4200, 2.2, 1, [(13.46, 124), (15.5, 139), (16.49, 137)], 0, .4)
    order('inlet', 11, 3000, 5.6, 2, [(.17, 203), (2.86, 205), (3.17, 210), (5.6, 212), (7.36, 221)], 0, .03)
    order('coast', 22, 2100, 2.4, 1, [(18.55, 90), (19.55, 76), (20.5, 61), (21.9, 50)], -.18, .67)

    road = filtered(cut(15, .23, 11.78), 84, 'highpass')
    road /= uniform_filter1d(road*road, int(.43*rate))**.31
    store('road', level(splice(road, 10*rate), .084), loop=True)
    data = np.round(np.concatenate(master)*32767).astype('<i2')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(rate),
                    '-ac', '1', '-i', 'pipe:0', '-compression_level', '10',
                    'public/sound/flat-four.flac'], input=data.tobytes(), check=True)
    rows = [f'  "{name}": {json.dumps(meta)}' for name, meta in slices.items()]
    Path('src/engine-cuts.json').write_text('{\n'+',\n'.join(rows)+'\n}\n')


if __name__ == '__main__':
    build()
