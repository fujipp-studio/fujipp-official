from http.server import BaseHTTPRequestHandler, HTTPServer
import json, subprocess

path = '/auth/v1/.well-known/jwks.json'
url = 'https://ncncdnnckmyjoklfcttw.supabase.co' + path

class Keys(BaseHTTPRequestHandler):
    timeout = 5
    def do_GET(self):
        if self.path != path:
            self.send_error(404)
            return
        try:
            data = subprocess.check_output(['curl','-q','-fsS','--max-time','6',
                '--max-filesize','65536','--proxy','socks5h://127.0.0.1:40000',url],timeout=8)
            keys = json.loads(data)['keys']
            if not keys or any('d' in k or not k.get('kid') for k in keys):
                raise ValueError()
        except (ValueError, KeyError, TypeError, AttributeError, subprocess.SubprocessError):
            self.send_error(502)
            return
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.send_header('Content-Length',str(len(data)))
        self.end_headers()
        self.wfile.write(data)

HTTPServer(('0.0.0.0',8081),Keys).serve_forever()
