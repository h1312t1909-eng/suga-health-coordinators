import http.server
import socket
import os
import sys

DIRECTORY = r"C:\PROJECTS\suga.health coordinators"
PORT = 8080
LOG_FILE = os.path.join(DIRECTORY, "server.log")

os.chdir(DIRECTORY)

# Prevent pythonw crash on None stdout/stderr
if sys.stdout is None:
    sys.stdout = open(LOG_FILE, "a", encoding="utf-8")
if sys.stderr is None:
    sys.stderr = open(LOG_FILE, "a", encoding="utf-8")

class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=DIRECTORY, **kwargs)

    def do_GET(self):
        if self.path in ('/', ''):
            self.path = '/index.html'
        elif self.path in ('/coordinator', '/coordinator/'):
            self.path = '/coordinator.html'
        return super().do_GET()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache, no-store, must-revalidate')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, format, *args):
        try:
            with open(LOG_FILE, "a", encoding="utf-8") as f:
                f.write("%s - - [%s] %s\n" % (self.address_string(), self.log_date_time_string(), format % args))
        except Exception:
            pass

class DualStackServer(http.server.ThreadingHTTPServer):
    address_family = socket.AF_INET6

    def server_bind(self):
        try:
            self.socket.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
        except (AttributeError, OSError):
            pass
        super().server_bind()

if __name__ == "__main__":
    try:
        with DualStackServer(("::", PORT), Handler) as httpd:
            with open(LOG_FILE, "a", encoding="utf-8") as f:
                f.write(f"Dual-stack server started on port {PORT}\n")
            httpd.serve_forever()
    except Exception as e:
        with open(LOG_FILE, "a", encoding="utf-8") as f:
            f.write(f"Server error: {e}\n")
