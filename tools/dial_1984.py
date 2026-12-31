"""Re-voice the local First Light master for the overrun on the radio dial.

Run with Python, numpy, scipy and ffmpeg. Only the resulting MP3 ships.
Both pulse channels, the triangle and the noise envelope follow the recording.
"""
from pathlib import Path
import subprocess

import numpy as np
from scipy import signal

SOUND = Path(__file__).resolve().parents[1] / 'public' / 'sound'
RATE = 44100
# Measured on the recording. Analyse on sixteenths with a short lead-in
# so the pick attacks fall on the leading edge of the voice envelopes.
TICK = RATE * 60 / (74 * 4)
START = -.040 * RATE


def read():
    data = subprocess.check_output([
        'ffmpeg', '-v', 'error', '-i', SOUND / 'daybreak.mp3',
        '-ar', str(RATE), '-ac', '1', '-f', 'f32le', '-'])
    return np.frombuffer(data, np.float32)


def analyse(x):
    """Collect resolved partials, rejecting broad drum transients and hiss."""
    win = np.hanning(8192)
    levels = []
    for i in range(int((len(x) - START) // TICK)):
        k = max(0, round(i * TICK + START))
        y = x[k:k+len(win)]
        mag = abs(np.fft.rfft(win * y, RATE))[:1200] / (win.sum() / 2)
        peaks = signal.find_peaks(mag, distance=13, prominence=.0015)[0]
        notes = np.zeros(85)
        for f in peaks:
            if f < 51 or f > 1050:
                continue
            key = 69 + 12 * np.log2(f / 440)
            note = round(key)
            notes[note] = max(notes[note], mag[f] * (1 - 1.8 * (key - note)**2))
        levels.append(notes)
    return np.array(levels)


def voices(levels):
    # Reward held partials. Choose a separate upper voice instead of
    # spending a second channel on a low note's first strong overtone.
    energy = signal.convolve(levels, [[.18], [.64], [.18]], mode='same')
    pitches = np.arange(energy.shape[1])
    prev = None
    for i, row in enumerate(energy):
        weight = row * 2 ** ((pitches - 60) / 29)
        bass = np.argmax(row * (pitches < 54) * np.where(pitches < 44, 1.42, 1))
        if bass:
            weight[bass+12] *= .53
            weight[bass+19] *= .65
        weight[:54] = 0
        if prev:
            weight[prev] *= 1.27
        lead = np.argmax(weight)
        prev = lead
        weight[lead] = 0
        weight[50:54] = row[50:54] * .83
        weight[bass] = 0
        chord = np.argsort(-weight)[:3]
        # Cycle only through audible chord tones from this window.
        chord = [p for p in chord if weight[p] > max(.002, weight[chord[0]] * .33)]
        second = chord[i % len(chord)] if chord else 0
        yield [(n, row[n]) for n in (bass, lead, second)]


def arrange(x):
    result = np.zeros((len(x), 2))
    events = list(voices(analyse(x)))
    end = [0, 0, 0]
    # Band-limit the discontinuous waveforms before decimating them.
    for i, notes in enumerate(events):
        start = round(START + i * TICK)
        for j, (note, amp) in enumerate(notes):
            if amp < .0017 or i < end[j]:
                continue
            # Honour a sustained note until a new attack or a pitch
            # change. Only the quieter arpeggio retriggers every tick.
            levels = [amp]
            for group in events[i+1:i+(8, 6, 1)[j]]:
                key, level = group[j]
                if key != note or level < .0017 or level > levels[-1] * 1.7:
                    break
                levels.append(level)
            end[j] = i + len(levels)
            n = int(TICK * (len(levels) + (.04, .09, -.21)[j]))
            t = np.arange(n * 3) / (3 * RATE)
            freq = 440 * 2 ** ((note - 69) / 12)
            phase = (freq * t) % 1
            if j == 0:
                wave = np.round((1 - abs(phase - .5) * 4) * 15) / 15
            else:
                duty = .5 if j == 1 else .25
                wave = np.where(phase < duty, 1 - duty, -duty)
            wave = signal.resample_poly(wave, 1, 3)
            t = t[::3]
            env = np.minimum(1, np.minimum(t / .004, (t[-1] - t) / .029))
            env *= (.47 + .53 * np.exp(-t * (3, 6, 15)[j]))
            vol = np.interp(t, np.arange(len(levels)) * TICK / RATE, levels)
            vol = np.minimum(1, (vol / .19)**.74)
            voice = wave * env * vol
            pan = ((.69, .69), (.76, .65), (.53, .68))[j]
            a, b = max(0, start), min(len(x), start + n)
            result[a:b] += voice[a-start:b-start, None] * pan

    # DPCM-style accompaniment. Follow the original attack of the hats,
    # even in the rubato ending, with stepped pseudo-random noise.
    treble = signal.sosfilt(signal.butter(3, 5500, 'highpass', fs=RATE, output='sos'), x)
    rms = np.sqrt(np.mean(treble.reshape(-1, 147)**2, axis=1))
    noise = np.random.default_rng(1984).choice([-1, 1], len(x)//5).repeat(5)
    result += (noise * np.repeat(rms**.8, 147) * 1.12)[:, None]
    result += (.28 * np.repeat(np.round(x[::4] * 32) / 32, 4))[:, None]
    dry = signal.sosfilt(signal.butter(2, 5500, fs=RATE, output='sos'), result, axis=0)
    # A short, quiet stereo reflection softens the sharp edges in headphones.
    for delay, gain in ((.103, .109), (.202, .079)):
        n = round(delay * RATE)
        result[n:] += dry[:-n, ::-1] * gain
    result = signal.sosfilt(signal.butter(2, 4750, fs=RATE, output='sos'), result, axis=0)
    return np.tanh(result * 1.2)


if __name__ == '__main__':
    song = arrange(read())
    # Omit the nearly silent tail for a clean return to the first chord.
    song = song[:round(96 * RATE)]
    song[-RATE:] *= np.linspace(1, 0, RATE)[:, None]
    subprocess.run([
        'ffmpeg', '-v', 'error', '-y', '-ar', str(RATE), '-ac', '2', '-f', 'f32le',
        '-i', '-', '-af', 'loudnorm=I=-19:TP=-2:LRA=11', '-ar', str(RATE),
        '-c:a', 'libmp3lame', '-q:a', '3', SOUND / '1984.mp3'],
        input=song.astype(np.float32).tobytes(), check=True)
