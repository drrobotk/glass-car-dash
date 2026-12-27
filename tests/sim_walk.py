#!/usr/bin/env python3
"""Run the built app in Even's official simulator, with the demo drive, and save glasses screenshots.

Needs: npm run build, the simulator dev dependency, and xvfb-run on Linux. SHOTS=dir changes the output.
"""
import http.server, json, os, shutil, signal, subprocess, sys, tempfile, threading, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST, OUT = os.path.join(ROOT, 'dist'), os.environ.get('SHOTS') or os.path.join(ROOT, 'shots')
SIM = os.environ.get('SIMULATOR') or os.path.join(ROOT, 'node_modules', '.bin', 'evenhub-simulator')
XVFB = shutil.which('xvfb-run') if sys.platform.startswith('linux') else None
if not os.path.exists(SIM) or (sys.platform.startswith('linux') and not XVFB):
    print('SKIP simulator: simulator or xvfb-run not available'); sys.exit(0)

def free():
    import socket
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p

SEED = {'cardash.settings.v1': json.dumps({'demo': True})}
HOOK = ("<script>(()=>{const seed=%s,h=window.flutter_inappwebview;if(!h)return;const f=h.callHandler.bind(h);"
        "let sends=0,bad=0;const w=console.warn;h.callHandler=async(n,raw)=>{const x=typeof raw==='string'?JSON.parse(raw):raw;"
        "if(x&&x.method==='getLocalStorage'&&x.data&&x.data.key in seed){const v=seed[x.data.key];delete seed[x.data.key];return v}"
        "const r=await f(n,raw);if(x&&x.method==='updateImageRawData'){sends++;if(r!=='success')bad++;console.log('frame '+sends+' '+r+' bad='+bad)}return r}})()</script>")

class Files(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('cache-control', 'no-store'); super().end_headers()
    def do_GET(self):
        if self.path.split('?')[0] in ('/', '/index.html'):
            data = open(os.path.join(DIST, 'index.html'), 'rb').read().replace(b'<head>', b'<head>' + (HOOK % json.dumps(SEED)).encode(), 1)
            self.send_response(200); self.send_header('content-type', 'text/html'); self.end_headers(); self.wfile.write(data); return
        super().do_GET()

def main():
    os.makedirs(OUT, exist_ok=True)
    port, auto = free(), free()
    server = http.server.ThreadingHTTPServer(('127.0.0.1', port), lambda *a: Files(*a, directory=DIST))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    def api(path, data=None):
        req = urllib.request.Request(f'http://127.0.0.1:{auto}{path}', data and json.dumps(data).encode(), {'content-type': 'application/json'} if data else {})
        return urllib.request.urlopen(req, timeout=15).read()
    def shot(name):
        open(os.path.join(OUT, f'{name}.png'), 'wb').write(api('/api/screenshot/glasses')); print('shot', name, flush=True)
    def press(action, wait=2.5): api('/api/input', {'action': action}); time.sleep(wait)
    home = tempfile.mkdtemp()
    env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}; env['HOME'] = home
    proc = subprocess.Popen(([XVFB, '-a'] if XVFB else []) + [SIM, '--automation-port', str(auto), f'http://127.0.0.1:{port}/'], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    failed = True
    try:
        for _ in range(60):
            try: api('/api/ping'); break
            except Exception: time.sleep(0.5)
        start = time.time()
        def until(s): time.sleep(max(0, start + s - time.time()))
        until(7); shot('sim-01-start')
        until(30); shot('sim-02-driving')
        until(56); shot('sim-03-over-limit')
        until(74); shot('sim-04-ring-road')
        until(108); shot('sim-04b-camera')
        until(131); press('down'); shot('sim-05-trip')
        press('down'); shot('sim-06-car'); press('click'); shot('sim-07-car-tap')
        press('down'); shot('sim-08-media'); press('click', 1.5); shot('sim-09-media-tap')
        press('down'); press('click'); shot('sim-10-minimal')
        press('double_click'); shot('sim-11-exit')
        entries = json.loads(api('/api/console'))['entries']
        frames = [e['message'] for e in entries if e['message'].startswith('frame ')]
        errors = [e['message'] for e in entries if e.get('level') == 'error' or 'tile failed' in e['message']]
        print('frames', len(frames), 'last:', frames[-1] if frames else None, 'errors:', errors[:5])
        failed = not frames or not frames[-1].endswith('bad=0') or bool(errors)
    finally:
        os.killpg(proc.pid, signal.SIGKILL); proc.wait(); server.shutdown(); shutil.rmtree(home, ignore_errors=True)
    print('FAIL simulator' if failed else 'PASS simulator: every image send succeeded'); sys.exit(1 if failed else 0)
main()
