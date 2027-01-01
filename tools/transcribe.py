#!/usr/bin/env python3
"""Transcribe recorded and filmed memories that have no transcript yet.

  ALBERO_PASSWORD=... python3 tools/transcribe.py list
  ALBERO_PASSWORD=... python3 tools/transcribe.py fetch DIR   # recordings and draft texts
  ALBERO_PASSWORD=... python3 tools/transcribe.py save DIR    # after checking DIR/*.txt

`fetch` needs ffmpeg and `pip install faster-whisper`. Speech is recognised on this
machine; recordings are not sent anywhere. Never commit DIR or the password.
"""
import base64, json, os, pathlib, re, subprocess, sys, urllib.request

CONFIG = (pathlib.Path(__file__).resolve().parent.parent / 'js' / 'config.js').read_text()
URL = os.environ.get('ALBERO_URL') or re.search(r'SUPABASE_URL = "([^"]+)', CONFIG)[1]
KEY = re.search(r'SUPABASE_KEY = "([^"]+)', CONFIG)[1]
TREE = 'famiglia-principale'


def rpc(name, **args):
    body = json.dumps({'p_id': TREE, 'p_password': os.environ['ALBERO_PASSWORD'], **args}).encode()
    req = urllib.request.Request(f'{URL}/rest/v1/rpc/{name}', body, {'apikey': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def film(**args):
    body = json.dumps({'p_id': TREE, 'p_password': os.environ['ALBERO_PASSWORD'], **args}).encode()
    req = urllib.request.Request(f'{URL}/functions/v1/film', body, {'apikey': KEY, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def send_film(path):
    data = path.read_bytes()
    got = film(action='upload', mime='video/mp4', size=len(data))
    req = urllib.request.Request(got['url'], data, {'Content-Type': 'video/mp4'}, method='PUT')
    urllib.request.urlopen(req, timeout=300).close()
    return got['film']


def streams(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,pix_fmt', '-of', 'json', path],
                         check=True, capture_output=True).stdout
    return {x['codec_type']: x for x in json.loads(out)['streams']}


def pending(tree):
    for p in tree['persons'].values():
        for m in p.get('mem', []):
            a = m.get('a') or {}
            if (a.get('v') or a.get('s')) and 'tr' not in m:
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
        name = re.sub(r'[^\w-]', '', m['id'])
        if not name:
            print('Odd id', m['id']); continue
        src = folder / (name + '.source')
        voice = None
        if m['a'].get('s'):
            with urllib.request.urlopen(film(action='watch', film=m['a']['s'])['url'], timeout=300) as f:
                src.write_bytes(f.read())
            kinds = streams(src)
            v = kinds.get('video', {})
            if v.get('codec_name') != 'h264' or v.get('pix_fmt') not in ('yuv420p', 'yuvj420p'):  # many phones cannot show the others
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1',
                                '-vf', "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))',format=yuv420p",
                                '-c:v', 'libx264', '-crf', '23', '-maxrate', '3M', '-bufsize', '6M', '-c:a', 'aac', '-b:a', '128k',
                                '-movflags', '+faststart', folder / (name + '.mp4')], check=True)
            if 'audio' not in kinds:
                (folder / (name + '.txt')).write_text('')
                print(f"{name}: about {p['name']}, film without sound"); continue
        else:
            voice = rpc('get_voice', p_voice=m['a']['v'])
            if not voice:
                print('No recording for', m['id']); continue
            src.write_bytes(base64.b64decode(voice['audio']))
        if voice and voice['mime'] != 'audio/mp4':  # older iPhones cannot play the others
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
    films = {f.stem: send_film(f) for f in folder.glob('*.mp4') if f.stem in texts}
    got = rpc('get_tree')
    tree, done = got['data'], 0
    for _, m in pending(tree):
        name = re.sub(r'[^\w-]', '', m['id'])
        if name in texts:
            m['tr'] = texts[name][:20000]
            if name in ready:
                m['a']['v'] = ready[name]
            if name in films:
                m['a']['s'] = films[name]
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
