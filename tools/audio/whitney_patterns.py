#!/usr/bin/env python3
"""Cut the 28 letter-pair / silent-e sounds from Whitney's 2026-12-06 phonics recording.

  python3 tools/audio/whitney_patterns.py [--write]      (needs numpy + ffmpeg, no Kokoro)

Source: tools/audio/human/whitney-phonics-sounds-2026-12-06.m4a (about 6 min). She explained each
section aloud ("The sh sound, as in shop. Sh, sh, shop.") but did not say item numbers, so the
cut times in whitney-patterns-cuts.json were mapped by hand from a Whisper large-v3 transcript
plus energy / voicing analysis (see /workspace/audits/read-aloud/v27-PACKET.md).

Output: audio/human/patterns/<id>-<hash8>.mp3 in the same format as audio/human/letters/
(mono, 24 kHz, 48 kbps MP3; loudness-normalised to -16 dB RMS, peak-limited to 0.97, 40 ms
lead-in, 100 ms tail: the same finish as phonics.finish_letter). With --write it also points
audio/clips.json `patterns/<id>` and the sound-hint keys (shh, chuh, ...) at the new files and
deletes the old Kokoro pattern files that nothing refers to any more. Items marked "missing"
in the cuts file keep their existing clip. "variant": "noSchwa" cuts at `endNoSchwa` (the
consonant only, before her trailing "uh"); "full" (default) keeps what she said.
"""
import hashlib, json, os, subprocess, sys, wave
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SR = 24000
CUTS = json.load(open(os.path.join(HERE, 'whitney-patterns-cuts.json')))
SRC = os.path.join(HERE, 'human', CUTS['source'])
SOUND_KEY = {'sh': 'shh', 'ch': 'chuh', 'th': 'thh', 'th-voiced': 'dhh', 'ng': 'nng', 'st': 'st', 'nt': 'nt', 'nd': 'nd', 'mp': 'mp',
             'nk': 'nk', 'lk': 'lk', 'lp': 'lp', 'pl': 'pl', 'tr': 'tr', 'dr': 'dr', 'fl': 'fl', 'sl': 'sl', 'gr': 'gr', 'str': 'str',
             'es': 'iz', 'ed-id': 'id', 'a-e': 'long a', 'i-e': 'long i', 'o-e': 'long o', 'u-e': 'long u', 'e-e': 'long e'}  # wh keeps Whitney's letter w ("wuh")

def rms_db(v): return 20 * np.log10(np.sqrt(np.mean(v ** 2)) + 1e-12)
def loud(v, target=-16.0, peak=0.97):
    g = min(10 ** ((target - rms_db(v)) / 20), peak / (np.max(np.abs(v)) + 1e-9))
    return (v * g).astype(np.float32)

def load_source():
    raw = subprocess.check_output(['ffmpeg', '-loglevel', 'error', '-i', SRC, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'])
    return np.frombuffer(raw, dtype='float32')

def make(x, c):
    a = c['start']; b = c['endNoSchwa'] if c.get('variant') == 'noSchwa' and 'endNoSchwa' in c else c['end']
    v = x[int(a * SR): int(b * SR)].copy()
    fi, fo = int(.004 * SR), int(.03 * SR)
    v[:fi] *= np.linspace(0, 1, fi); v[-fo:] *= np.linspace(1, 0, fo) ** 2
    v = loud(v)
    return np.concatenate([np.zeros(int(.04 * SR)), v, np.zeros(int(.10 * SR))]).astype(np.float32), a, b

def to_mp3(v, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    tmp = dest + '.wav'
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((np.clip(v, -1, 1) * 32767).astype(np.int16).tobytes())
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', tmp, '-map_metadata', '-1', '-ac', '1', '-ar', str(SR), '-codec:a', 'libmp3lame', '-b:a', '48k', dest], check=True)
    os.remove(tmp)

def main(write):
    x = load_source()
    src_hash = hashlib.sha1(open(SRC, 'rb').read()).hexdigest()
    clips_path = os.path.join(ROOT, 'audio', 'clips.json')
    data = json.load(open(clips_path))
    report = {}
    for pid, c in CUTS['cuts'].items():
        if c.get('missing'):
            continue
        v, a, b = make(x, c)
        h = hashlib.sha1(f"{src_hash}|{pid}|{a:.3f}|{b:.3f}|w1".encode()).hexdigest()[:8]
        rel = f'human/patterns/{pid}-{h}.mp3'
        report[pid] = (rel, a, b, len(v) / SR)
        if write:
            to_mp3(v, os.path.join(ROOT, 'audio', rel))
            old = data['patterns'].get('patterns/' + pid)
            data['patterns']['patterns/' + pid] = rel
            k = SOUND_KEY.get(pid)
            if k and data['clips'].get(k) == old:
                data['clips'][k] = rel
            if old and old != rel and old not in data['patterns'].values() and old not in data['clips'].values():
                p = os.path.join(ROOT, 'audio', old)
                if os.path.exists(p): os.remove(p)
    if write:
        files = set(data['files']); files = {f for f in files if os.path.exists(os.path.join(ROOT, 'audio', f))} | {r[0] for r in report.values()}
        data['files'] = sorted(files)
        json.dump(data, open(clips_path, 'w'), separators=(',', ':'), ensure_ascii=False)
    for pid, (rel, a, b, d) in report.items():
        print(f'{CUTS["cuts"][pid]["item"]:2d} {pid:10s} {a:7.2f}-{b:7.2f}  {d:.2f}s  {rel}')

if __name__ == '__main__':
    main('--write' in sys.argv)
