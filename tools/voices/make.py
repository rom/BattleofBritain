#!/usr/bin/env python3
"""Records the radio calls, cockpit talk and briefings with neural speech models.

Only needed when a line is new or changed; the finished files are in the repository.

  python3 -m venv v && v/bin/pip install kokoro-onnx supertonic faster-whisper scipy
  node tools/voices/script.mjs > script.json
  v/bin/python tools/voices/make.py script.json --models DIR [--part 0/2] [--only TEXT]

DIR holds kokoro-v1.0.onnx and voices-v1.0.bin (releases of thewh1teagle/kokoro-onnx).
A speech recogniser listens to every line; a line it does not understand is spoken
again, and what it still doubts is listed at the end. ffmpeg must be installed.
"""
import argparse, difflib, fcntl, json, pathlib, re, subprocess, sys
import numpy as np
from scipy.signal import butter, resample_poly, sosfilt

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'web/assets/voice'
RATE = 24000
# speaker: (engine, voice, language of the pronunciation, speed). None of them is a copy of a real person.
CAST = {
    'hale': ('kokoro', 'bf_emma', 'en-gb', 1.0), 'cartwright': ('kokoro', 'bm_george', 'en-gb', 1.0),
    'you-raf': ('kokoro', 'bm_daniel', 'en-gb', 1.0), 'nowak': ('supertonic', 'M3', 'pl', 1.05),
    'voss': ('supertonic', 'M2', 'de', 1.05), 'lindner': ('supertonic', 'M5', 'de', 1.05),
    'brenner': ('supertonic', 'M1', 'de', 1.08), 'you-lw': ('supertonic', 'M4', 'de', 1.05),
}
TEMPO = {'calm': 1.0, 'radio': 1.06, 'urgent': 1.13}
FASTEST = {'calm': 16, 'radio': 16.5, 'urgent': 17.5}  # letters a second; short lines tend to be rushed
NUMBERS = {'en': [('one two zero', '120'), ('one five', '15'), ('twelve', '12'), ('twenty', '20')], 'de': [('null zwei null', '020'), ('sechzig', '60'), ('sechs', '6'), ('dreihundert', '300'), ('fünfzig', '50')]}
# written for the voice, not for the eye
SAY = {'en': [], 'de': [('Spitfires', 'Spitfeiers'), ('Spitfire', 'Spitfeier'), ('Hurricanes', 'Harrikäins'), ('Stukas', 'Schtukas')]}


def spoken(text, lang):
    text = text.replace('’', "'")
    for a, b in SAY[lang]:
        text = text.replace(a, b)
    return text


def letters(s, lang):
    s = s.lower().replace('ß', 'ss')
    for a, b in NUMBERS[lang]:
        s = s.replace(a, b)
    return re.sub(r'[^a-zäöü0-9]', '', s)


def alike(a, b, lang):
    return difflib.SequenceMatcher(None, letters(a, lang), letters(b, lang), autojunk=False).ratio()


def finish(a, rate, mood):
    """Trims, levels and, for shouted lines, raises the voice a little."""
    a = np.asarray(a, dtype=np.float64).squeeze()
    up, down = {24000: (1, 1), 44100: (80, 147)}[rate]
    a = resample_poly(a, up, down) if up != down else a
    if mood == 'urgent':
        a = resample_poly(a, 20, 21)
    a = sosfilt(butter(2, 75, 'highpass', fs=RATE, output='sos'), a)
    n = 240
    env = np.sqrt(np.convolve(a ** 2, np.ones(n) / n, 'same'))
    on = np.flatnonzero(env > env.max() * 0.03)
    a = a[max(0, on[0] - 700):on[-1] + 1900]
    env = env[max(0, on[0] - 700):on[-1] + 1900]
    a = a * (0.14 / np.sqrt((a[env > env.max() * 0.12] ** 2).mean()))
    a = np.where(np.abs(a) > 0.6, np.sign(a) * (0.6 + 0.35 * np.tanh((np.abs(a) - 0.6) / 0.35)), a)
    f = np.minimum(1, np.minimum(np.arange(len(a)) / 200, np.arange(len(a))[::-1] / 1200))
    return (a * f).astype(np.float32)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('script'), p.add_argument('--models', required=True), p.add_argument('--part', default='0/1')
    p.add_argument('--only', default=''), p.add_argument('--threads', type=int, default=2), p.add_argument('--force', action='store_true')
    o = p.parse_args()
    i, n = map(int, o.part.split('/'))
    todo = [x for x in json.load(open(o.script)) if o.only in x['file']][i::n]
    note = pathlib.Path(o.models) / f'made-{i}-{n}.json'
    made = json.loads(note.read_text()) if note.exists() else {}
    from faster_whisper import WhisperModel
    from kokoro_onnx import Kokoro
    from supertonic import TTS
    ear = WhisperModel('small', device='cpu', compute_type='int8', cpu_threads=o.threads)
    kokoro = Kokoro(o.models + '/kokoro-v1.0.onnx', o.models + '/voices-v1.0.bin')
    tonic = TTS(intra_op_num_threads=o.threads)

    def speak(x, tempo):
        engine, voice, lang, speed = CAST[x['who']]
        text = spoken(x['text'], x['lang'])
        if engine == 'kokoro':
            return kokoro.create(text, voice=voice, lang=lang, speed=speed * tempo)
        a, _ = tonic.synthesize(text, voice_style=tonic.get_voice_style(voice_name=voice), lang=lang, total_steps=12, speed=max(0.7, speed * tempo), silence_duration=0.25)
        return a, tonic.sample_rate

    for x in todo:
        f = OUT / (x['file'] + '.mp3')
        if f.exists() and made.get(x['file'], {}).get('text') == x['text'] and not o.force:
            continue
        best, tempo = (-1, None, ''), TEMPO[x['mood']]
        def take(t):
            return finish(*speak(x, t), x['mood'])
        for _ in range(2):  # find the tempo that is not too fast
            fast = len(x['text']) / (len(take(tempo)) / RATE - 0.1) / FASTEST[x['mood']]
            if fast <= 1.05:
                break
            tempo = max(0.66, tempo / fast)
        for k in range(5):
            a = take(tempo * (1 - 0.03 * k))
            heard = ' '.join(s.text for s in ear.transcribe(np.pad(resample_poly(a, 2, 3), 3000).astype(np.float32), language=x['lang'], beam_size=2, condition_on_previous_text=False)[0]).strip()
            r = max(alike(heard, y, x['lang']) for y in (x['text'], spoken(x['text'], x['lang'])))
            if r > best[0]:
                best = (r, a, heard)
            if r > 0.93:
                break
        r, a, heard = best
        f.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '48k', '-map_metadata', '-1', str(f)], input=a.tobytes(), check=True)
        made[x['file']] = {'text': x['text'], 'heard': heard, 'match': round(r, 2), 'sec': round(len(a) / RATE, 2)}
        note.write_text(json.dumps(made, ensure_ascii=False, indent=1))
        print(x['file'], round(r, 2), round(len(a) / RATE, 1), flush=True)
    done = ROOT / 'tools/voices/recorded.json'  # the words of each file, for the tests
    with open(done, 'a+') as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        fh.seek(0)
        old = json.loads(fh.read() or '{}')
        old.update({k: v['text'] for k, v in made.items()})
        keep = {x['file'] for x in json.load(open(o.script))}
        fh.truncate(0)
        fh.write(json.dumps({k: old[k] for k in sorted(old) if k in keep}, ensure_ascii=False, indent=1) + '\n')
    for k, v in made.items():
        if v['match'] < 0.85:
            print('?', k, v['match'], '|', v['text'], '|', v['heard'])


if __name__ == '__main__':
    sys.exit(main())
