#!/usr/bin/env python3
"""HTTPS-сервер для локальной сети: отдаёт dist/ с TLS, слушает на 0.0.0.0:8443.

Самоподписанный сертификат (.certs/cert.pem + key.pem). На телефоне нужно
принять сертификат (Safari: «Настроить сайт» → «Принять сертификат»),
после этого микрофон и PWA работают.
"""
import http.server
import ssl
import os

PORT = 8443
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dist")

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)
    def end_headers(self):
        # Не кэшируем HTML, чтобы правки сразу видны; статику — кэшим.
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()
    def log_message(self, fmt, *args):
        print(fmt % args)

def main():
    if not os.path.isfile(os.path.join(ROOT, "index.html")):
        raise SystemExit("Сначала выполните npm run build")
    ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    ctx.load_cert_chain('.certs/cert.pem', '.certs/key.pem')
    httpd = http.server.ThreadingHTTPServer(('0.0.0.0', PORT), Handler)
    httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
    print(f'HTTPS на https://192.168.1.132:{PORT}  (корень {ROOT})')
    print('На телефоне: открыть адрес → принять самоподписанный сертификат → перезапустить.')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass

if __name__ == '__main__':
    main()
