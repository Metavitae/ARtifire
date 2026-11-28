# ARtifire opening music: original, played only by real recorded instruments (CC0: VSCO-2-CE brass, strings, harp,
# timpani; FreePats electric guitar and bass; Sonic Pi / CC0 drum hits), from ~/SoundPortrait/www/samples (licences there).
# Follows intro.html's clock: riser to the K at 4.8 s, fanfare under KITHE PRESENTS, the break at 7.4, landings 8.25-9.45,
# the heat climb from 9.3, the name at 10.3, ring-out to 12.6. 150 bpm, E major. Usage: python3 -I make_intro_music.py out.ogg
import json, subprocess, sys, os
import numpy as np
SR = 44100
S = '/home/metavitae/SoundPortrait/www/samples/'
OUT = sys.argv[1]
man = json.load(open(S + 'manifest.json'))
T = 12.6; N = int(T * SR)
mix = {k: np.zeros(N, np.float32) for k in ('drums', 'bass', 'gtr', 'brass', 'strings', 'harp')}
_c = {}; used = set()
def load(f):
    if f not in _c:
        raw = subprocess.run(['ffmpeg', '-v', 'quiet', '-i', S + f, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True).stdout
        _c[f] = np.frombuffer(raw, dtype=np.float32).copy()
    used.add(f); return _c[f]
def resample(a, r):
    idx = np.arange(0, len(a) - 1, r); i = idx.astype(int); fr = idx - i
    return (a[i] * (1 - fr) + a[i + 1] * fr).astype(np.float32)
def note(inst, midi):
    notes = man[inst]['notes']; n = min(notes, key=lambda x: abs(x['midi'] - midi))
    return resample(load(n['file']), 2 ** ((midi - n['midi']) / 12))
def hit(path): return load(path)
def put(bus, sig, t, g, L=None, fade=0.03):
    sig = sig.copy()
    if L:
        n = int(L * SR); sig = sig[:n]
        f = min(len(sig), int(fade * SR)); sig[-f:] *= np.linspace(1, 0, f)
    s = int(t * SR); e = min(N, s + len(sig))
    if 0 <= s < N: mix[bus][s:e] += sig[:e - s] * g
def swell(sig, a, L):   # a bowed swell: fade in over a, hold to L
    sig = sig[:int(L * SR)].copy(); n = int(a * SR); sig[:n] *= np.linspace(0, 1, n) ** 2; return sig
def Nm(name):           # 'E4' -> midi
    names = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
    return 12 * (int(name[-1]) + 1) + names[name[:-1]]
B = 60 / 150; E8 = B / 2; E16 = B / 4
def power(root, t, L, g=1.0):   # guitar power chord (root, fifth, octave)
    for iv in (0, 7, 12): put('gtr', note('eguitar', root + iv), t, g * 0.55, L)
# ---------- 0 - 4.8: the riser (strings climb by semitones, timpani speeding up, band creeping in)
for i in range(8):
    m = Nm('E4') + i; t = 0.15 + i * 0.6
    put('strings', swell(note('strings', m), 0.25, 0.75), t, 0.10 + 0.03 * i, 0.75, 0.15)
    put('strings', swell(note('cello', m - 24), 0.25, 0.75), t, 0.10 + 0.03 * i, 0.75, 0.15)
tim = 0.0; gap = 0.6
while tim < 4.7:
    put('drums', hit('cinematic/timpani_1.ogg'), tim, 0.25 + 0.5 * tim / 4.8, 0.5); tim += gap; gap = max(0.075, gap * 0.82)
put('drums', hit('shared/roll_1.ogg'), 3.6, 0.5, 1.2)
for k in range(int((4.8 - 1.6) / E8)):
    t = 1.6 + k * E8; put('bass', note('ebass', Nm('E1')), t, 0.35 + 0.3 * (t - 1.6) / 3.2, E8 * 0.85)
    if t >= 2.4: put('drums', hit('shared/hat_1.ogg'), t, 0.18)
    if t >= 3.2 and k % 2 == 0: put('drums', hit('rock/rkick_1.ogg'), t, 0.6)
for k in range(4): power(Nm('E2'), 3.2 + k * B, E16 * 1.6, 0.7)
for k in range(8): power(Nm('E2'), 4.0 + k * E16 * 1.0, E16 * 0.9, 0.55 + 0.05 * k)
# ---------- 4.8: THE K (one big hit: every section together)
H1 = 4.8
put('drums', hit('rock/crash_1.ogg'), H1, 0.8); put('drums', hit('rock/rkick_2.ogg'), H1, 0.9); put('drums', hit('cinematic/timpani_2.ogg'), H1, 0.9)
power(Nm('E2'), H1, 1.5, 1.2)
put('bass', note('ebass', Nm('E1')), H1, 0.8, 1.4)
for n, ins, g in (('E4', 'trumpet_l', .30), ('G#4', 'trumpet_l', .26), ('B4', 'trumpet_l', .26), ('E3', 'trombone_l', .30), ('B3', 'horn_l', .28), ('E2', 'tuba', .30)):
    put('brass', note(ins, Nm(n)), H1, g, 1.3, 0.25)
for n in ('E5', 'B4', 'G#4'): put('strings', note('strings', Nm(n)), H1, 0.12, 1.6, 0.4)
for i, n in enumerate(('E5', 'G#5', 'B5', 'E6')): put('harp', note('harp', Nm(n)), H1 + 0.05 + i * 0.06, 0.25, 1.2)
# ---------- 5.6 - 7.4: KITHE PRESENTS fanfare (original), half-time groove underneath
F0 = 5.6
melody = [('B4', 0, .5), ('B4', .5, .5), ('E5', 1, 1), ('D#5', 2, .5), ('C#5', 2.5, .5), ('B4', 3, 1.5)]   # in beats
for n, b, d in melody:
    put('brass', note('trumpet_l', Nm(n)), F0 + b * B, 0.38, d * B * 0.95, 0.05)
    put('brass', note('horn_l', Nm(n) - 12), F0 + b * B, 0.26, d * B * 0.95, 0.05)
for bar, chord in enumerate((('E3', 'G#3', 'B3'), ('A3', 'C#4', 'E4'))):
    t = F0 + bar * 2 * B
    for n in chord: put('strings', swell(note('strings', Nm(n) + 12), 0.1, 2 * B), t, 0.12, 2 * B, 0.1)
    put('bass', note('ebass', Nm(chord[0]) - 24), t, 0.6, 2 * B * 0.9)
for k in range(int((7.4 - F0) / E8)):
    t = F0 + k * E8; put('drums', hit('shared/hat_1.ogg'), t, 0.16)
    if k % 4 == 0: put('drums', hit('rock/rkick_1.ogg'), t, 0.65)
    if k % 4 == 2: put('drums', hit('shared/snare_1.ogg'), t, 0.5)
# ---------- 7.4: THE BREAK (crash, tom run down, the guitar chord dives)
put('drums', hit('rock/crash_2.ogg'), 7.4, 0.7); put('drums', hit('rock/rkick_2.ogg'), 7.4, 0.8)
for k in range(6): put('drums', hit('rock/tomhi_1.ogg' if k < 3 else 'rock/tomlo_1.ogg'), 7.45 + k * E16, 0.55)
dive = note('eguitar', Nm('E3')); n = int(0.55 * SR); rate = np.linspace(1.0, 0.45, n); pos = np.cumsum(rate); pos = pos[pos < len(dive) - 2]
i = pos.astype(int); fr = pos - i; put('gtr', ((dive[i] * (1 - fr) + dive[i + 1] * fr) * np.linspace(1, 0.2, len(i))).astype(np.float32), 7.4, 0.8)
# ---------- 8.0 - 10.3: the band at full tilt; a harp note for every piece that lands
G0 = 8.0; prog = ['E2', 'C#2', 'A1', 'B1']
for k in range(int((10.3 - G0) / E8)):
    t = G0 + k * E8; root = Nm(prog[(k // 4) % 4])
    put('drums', hit('shared/hat_1.ogg' if k % 2 else 'shared/hat_2.ogg'), t, 0.2)
    if k % 2 == 0: put('drums', hit('rock/rkick_1.ogg'), t, 0.7)
    if k % 4 == 2: put('drums', hit('shared/snare_1.ogg'), t, 0.55)
    put('bass', note('ebass', root - 12 if root - 12 >= Nm('E1') - 1 else root), t, 0.55, E8 * 0.85)
    power(root + 12, t, E8 * 0.9, 0.8 if k % 2 == 0 else 0.6)
    if k % 4 == 3: put('brass', note('trumpet_l', root + 36), t, 0.22, E16 * 1.5)
pent = ['E4', 'F#4', 'G#4', 'B4', 'C#5', 'E5', 'F#5', 'G#5', 'B5', 'C#6', 'E6', 'F#6', 'G#6', 'B6', 'C#7', 'E7']
for i in range(16): put('harp', note('harp', Nm(pent[i])), 8.25 + 0.08 * i, 0.22, 0.6)
for k in range(int((10.3 - 9.3) / E16)):   # the snare climbs with the heat
    put('drums', hit('shared/snare_2.ogg'), 9.3 + k * E16, 0.15 + 0.4 * k / ((10.3 - 9.3) / E16))
for i, n in enumerate(('B4', 'C#5', 'D#5', 'E5')): put('strings', swell(note('strings', Nm(n)), 0.05, 0.25), 9.3 + i * 0.25, 0.18, 0.25)
# ---------- 10.3: the name (everything, then let it ring)
H2 = 10.3
put('drums', hit('rock/crash_1.ogg'), H2, 0.9); put('drums', hit('rock/rkick_2.ogg'), H2, 0.9); put('drums', hit('cinematic/timpani_2.ogg'), H2, 1.0)
power(Nm('E2'), H2, 2.3, 1.3); put('bass', note('ebass', Nm('E1')), H2, 0.8, 2.2)
for n, ins, g in (('E5', 'trumpet_l', .36), ('B4', 'trumpet_l', .28), ('G#4', 'horn_l', .3), ('E4', 'horn_l', .3), ('B3', 'trombone_l', .3), ('E3', 'trombone_l', .3), ('E2', 'tuba', .32)):
    put('brass', note(ins, Nm(n)), H2, g, 2.2, 0.6)
for n in ('E5', 'G#5', 'B5'): put('strings', note('strings', Nm(n)), H2, 0.14, 2.3, 0.7)
for n in ('E3', 'B3'): put('strings', note('cello', Nm(n) - 12), H2, 0.14, 2.3, 0.7)
for i, n in enumerate(('E5', 'G#5', 'B5', 'E6', 'G#6', 'B6')): put('harp', note('harp', Nm(n)), H2 + 0.1 + i * 0.07, 0.22, 2.0)
# ---------- the mix: the guitar through a hot amp (real recording driven hard), buses balanced, a soft limiter
g = np.tanh(mix['gtr'] * 3.5) * 0.42; k = 5; g = np.convolve(g, np.ones(k) / k, 'same').astype(np.float32)
out = mix['drums'] * 1.0 + mix['bass'] * 0.9 + g + mix['brass'] * 1.1 + mix['strings'] * 1.0 + mix['harp'] * 0.9
out[-int(0.7 * SR):] *= np.linspace(1, 0, int(0.7 * SR))
out = np.tanh(out * 1.4 / max(1e-6, np.percentile(np.abs(out), 99.7))) * 0.9
subprocess.run(['ffmpeg', '-v', 'quiet', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libvorbis', '-q:a', '6', OUT], input=out.astype(np.float32).tobytes())
print(os.path.getsize(OUT) // 1024, 'KB'); print('USED', sorted(used))
