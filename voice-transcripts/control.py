#!/usr/bin/env python3
"""Local read-only telemetry + search + audio deck for the Whisper transcription run.

Serves control.html, dossier.html and /api/* on 127.0.0.1:8899.
Nothing leaves the machine. No files are deleted.
"""
import collections
import http.server
import json
import os
import re
import socket
import subprocess
import sys
import threading
import time
import urllib.parse
import datetime

HERE = os.path.dirname(os.path.abspath(__file__))
VOICE_DIR = os.path.normpath(os.path.join(HERE, '..', 'life-timeline'))
JSONL = os.path.join(HERE, 'transcripts.jsonl')
SMAP = os.path.join(HERE, 'speaker-map.json')
SPEAKERS = json.load(open(SMAP, encoding='utf8')) if os.path.exists(SMAP) else {}
TOTAL_NOTES = 10430
TOTAL_SECONDS = 75.95 * 3600
PORTS = [8812, 8813]
LOCK = threading.Lock()
ROW_CACHE = []
MTIME = 0


def load_rows(force=False):
    global ROW_CACHE, MTIME
    if not os.path.exists(JSONL):
        return []
    m = os.path.getmtime(JSONL)
    with LOCK:
        if not force and m == MTIME and ROW_CACHE:
            return ROW_CACHE
        rows = []
        seen = set()
        with open(JSONL, encoding='utf8', errors='replace') as f:
            for line in f:
                try:
                    d = json.loads(line)
                except Exception:
                    continue
                name = d.get('name') or os.path.basename(d.get('file', ''))
                if not name or name in seen:
                    continue
                seen.add(name)
                hit = SPEAKERS.get(name)
                d['speaker'] = hit['speaker'] if hit else None
                d['chatTime'] = hit['chatTime'] if hit else None
                rows.append(d)
        ROW_CACHE = rows
        MTIME = m
        return rows


def port_open(port):
    try:
        with socket.create_connection(('127.0.0.1', port), timeout=0.25):
            return True
    except OSError:
        return False


def state():
    rows = load_rows()
    secs = sum(float(r.get('seconds') or 0) for r in rows)
    # Rolling rate from file mtime history kept in memory.
    with LOCK:
        now = time.time()
        HISTORY.append((now, len(rows)))
        while HISTORY and HISTORY[0][0] < now - 900:
            HISTORY.pop(0)
    rate = 0.0
    if len(HISTORY) >= 2:
        span = HISTORY[-1][0] - HISTORY[0][0]
        if span >= 4:
            rate = (HISTORY[-1][1] - HISTORY[0][1]) / span * 60
    eta = (TOTAL_NOTES - len(rows)) / rate if rate > 0.2 else None
    days = {}
    for r in rows:
        days[r.get('date', '')] = days.get(r.get('date', ''), 0) + 1
    return {
        'done': len(rows),
        'total': TOTAL_NOTES,
        'pct': round(len(rows) / TOTAL_NOTES * 100, 2),
        'audioHours': round(secs / 3600, 2),
        'totalAudioHours': 75.95,
        'rate': round(rate, 1),
        'etaMinutes': round(eta) if eta is not None else None,
        'ports': {str(p): port_open(p) for p in PORTS},
        'lastFileMtime': os.path.getmtime(JSONL) if os.path.exists(JSONL) else 0,
        'speakerCounts': dict(collections.Counter((r.get('speaker') or 'Unattributed') for r in rows)),
        'dates': sorted(days.items())[-30:],
        'latest': [{k: r.get(k) for k in ('date', 'name', 'seconds', 'text', 'model')}
                   for r in rows[-8:][::-1]],
        'generated': datetime.datetime.now().isoformat(timespec='seconds'),
    }


HISTORY = []


def search(q, limit=60, offset=0):
    rows = load_rows()
    q = (q or '').strip().lower()
    terms = [t for t in re.split(r'\s+', q) if t]
    if not terms:
        out = rows[-limit:][::-1] if limit else rows[::-1]
    else:
        out = [r for r in rows[::-1] if all(
            t in (r.get('text') or '').lower() or t in (r.get('name') or '').lower()
            or t in (r.get('date') or '').lower() for t in terms)]
        out = out[offset:offset + limit]
    return [{'date': r.get('date'), 'name': r.get('name'), 'seconds': r.get('seconds'),
             'text': r.get('text'), 'model': r.get('model'), 'file': r.get('file'),
             'speaker': r.get('speaker'), 'chatTime': r.get('chatTime')} for r in out]


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=HERE, **kw)

    def log_message(self, fmt, *args):
        pass

    def send_json(self, obj):
        b = json.dumps(obj, ensure_ascii=False).encode('utf8')
        self.send_response(200)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(b)))
        self.send_header('Cache-Control', 'no-store')
        self.end_headers()
        self.wfile.write(b)

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        if u.path == '/api/state':
            return self.send_json(state())
        if u.path == '/api/search':
            q = urllib.parse.parse_qs(u.query)
            return self.send_json({'rows': search(
                q.get('q', [''])[0],
                min(200, int(q.get('limit', ['60'])[0])),
                int(q.get('offset', ['0'])[0]))})
        if u.path == '/api/sync':
            try:
                p = subprocess.run([sys.executable, os.path.join(VOICE_DIR, 'build-voices.py')],
                                   capture_output=True, text=True, timeout=60)
                return self.send_json({'ok': p.returncode == 0,
                                       'out': (p.stdout + p.stderr).strip()})
            except Exception as e:
                return self.send_json({'ok': False, 'out': str(e)})
        if u.path.startswith('/audio/'):
            name = urllib.parse.unquote(u.path[len('/audio/'):])
            rows = load_rows()
            match = next((r for r in rows if r.get('name') == name), None)
            if not match:
                self.send_error(404, 'unknown voice note')
                return
            fp = os.path.realpath(match.get('file', ''))
            base = r'D:\phonme\Android\media\com.whatsapp'
            if not fp.startswith(os.path.realpath(base) + os.sep) or not os.path.isfile(fp):
                self.send_error(403, 'outside voice stash')
                return
            ctype = 'audio/ogg' if fp.lower().endswith('.opus') else 'audio/mpeg'
            size = os.path.getsize(fp)
            rng = self.headers.get('Range')
            self.send_response(206 if rng else 200)
            self.send_header('Content-Type', ctype)
            self.send_header('Accept-Ranges', 'bytes')
            if rng:
                m = re.match(r'bytes=(\d*)-(\d*)', rng)
                start = int(m.group(1) or 0)
                end = min(size - 1, int(m.group(2) or size - 1))
                self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
                self.send_header('Content-Length', str(end - start + 1))
                self.end_headers()
                with open(fp, 'rb') as f:
                    f.seek(start)
                    self.wfile.write(f.read(end - start + 1))
            else:
                self.send_header('Content-Length', str(size))
                self.end_headers()
                with open(fp, 'rb') as f:
                    while True:
                        chunk = f.read(65536)
                        if not chunk:
                            break
                        self.wfile.write(chunk)
            return
        if u.path in ('/', '/index.html'):
            self.path = '/control.html'
        return super().do_GET()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8899
    load_rows(True)
    print(f'tape deck on http://127.0.0.1:{port}/', flush=True)
    http.server.ThreadingHTTPServer(('127.0.0.1', port), Handler).serve_forever()
