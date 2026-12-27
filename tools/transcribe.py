#!/usr/bin/env python3
"""Transcribe recorded memories that have no transcript yet.

  ALBERO_PASSWORD=... python3 tools/transcribe.py list
  ALBERO_PASSWORD=... python3 tools/transcribe.py fetch DIR   # recordings and draft texts
  ALBERO_PASSWORD=... python3 tools/transcribe.py save DIR    # after checking DIR/*.txt

`fetch` needs ffmpeg and `pip install faster-whisper`. Speech is recognised on this
machine; recordings are not sent anywhere. Never commit DIR or the password.
"""
import base64, json, os, pathlib, re, subprocess, sys, urllib.request

HTML = (pathlib.Path(__file__).resolve().parent.parent / 'index.html').read_text()
URL = os.environ.get('ALBERO_URL') or re.search(r'SUPABASE_URL = "([^"]+)', HTML)[1]
KEY = re.search(r'SUPABASE_KEY = "([^"]+)', HTML)[1]
TREE = 'famiglia-principale'


def rpc(name, **args):
    body = json.dumps({'p_id': TREE, 'p_password': os.environ['ALBERO_PASSWORD'], **args}).encode()
    req = urllib.request.Request(f'{URL}/rest/v1/rpc/{name}', body, {'apikey': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def pending(tree):
    for p in tree['persons'].values():
        for m in p.get('mem', []):
            if (m.get('a') or {}).get('v') and 'tr' not in m:
                yield p, m


def fetch(folder):
    todo = list(pending(rpc('get_tree')['data']))
    if not todo:
        return print('Nothing to transcribe')
    import numpy as np
    from faster_whisper import WhisperModel
    folder.mkdir(parents=True, exist_ok=True)
    model = WhisperModel('large-v3-turbo', device='cpu', compute_type='int8')
    for p, m in todo:
        voice = rpc('get_voice', p_voice=m['a']['v'])
        name = re.sub(r'[^\w-]', '', m['id'])
        if not voice or not name:
            print('No recording for', m['id']); continue
        src = folder / (name + '.audio')
        src.write_bytes(base64.b64decode(voice['audio']))
        if voice['mime'] != 'audio/mp4':  # older iPhones cannot play the others
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-vn', '-ac', '1', '-c:a', 'aac', '-b:a', '64k',
                            '-movflags', '+faststart', folder / (name + '.m4a')], check=True)
        pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'],
                             check=True, capture_output=True).stdout
        parts, info = model.transcribe(np.frombuffer(pcm, 'f4'), beam_size=5, condition_on_previous_text=False)
        text, last = '', None
        for s in parts:
            text += ('\n\n' if last is not None and s.start - last > 2.5 else ' ') + s.text.strip()
            last = s.end
            print(f'  [{s.start:.0f}s {s.avg_logprob:.2f}] {s.text.strip()}')
        (folder / (name + '.txt')).write_text(text.strip())
        print(f"{name}: about {p['name']}, told by {m.get('by', '?')}, {info.language}, {len(text)} characters")


def save(folder):
    texts = {f.stem: f.read_text().strip() for f in folder.glob('*.txt')}
    ready = {f.stem: rpc('save_voice', p_mime='audio/mp4', p_audio=base64.b64encode(f.read_bytes()).decode())
             for f in folder.glob('*.m4a') if f.stem in texts}
    got = rpc('get_tree')
    tree, done = got['data'], 0
    for _, m in pending(tree):
        name = re.sub(r'[^\w-]', '', m['id'])
        if name in texts:
            m['tr'] = texts[name][:20000]
            if name in ready:
                m['a']['v'] = ready[name]
            done += 1
    if not done:
        return print('Nothing to save')
    if rpc('get_tree_version') != got['updated_at']:
        sys.exit('Someone saved the tree in the meantime: run save again')
    rpc('save_tree', p_data=tree)
    print('Saved', done)


if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else ''
    if what == 'list':
        for person, mem in pending(rpc('get_tree')['data']):
            print(mem['id'], 'about', person['name'], mem.get('at', ''))
    elif what in ('fetch', 'save') and len(sys.argv) == 3:
        {'fetch': fetch, 'save': save}[what](pathlib.Path(sys.argv[2]))
    else:
        sys.exit(__doc__)
