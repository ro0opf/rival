#!/usr/bin/env python3
"""태엽 대작전 '같이 하기' 서버.

파이썬 기본 기능만 쓴다. 하는 일은 두 가지뿐이다.
  1. 게임 파일(index.html, css, js)을 보여 준다. 그 밖의 파일은 절대 내주지 않는다.
  2. PC(방장)와 휴대폰(친구, 두 대까지) 사이에서 메시지를 전달한다.

연결은 이 PC 자신과 와이파이 주소 하나에서만 받는다(VPN 등 다른 통로에는 열지 않는다).
--local 을 붙이면 이 PC 안에서만 열린다(테스트용).
"""
import argparse
import base64
import hashlib
import hmac
import ipaddress
import json
import os
import queue
import secrets
import socket
import struct
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8'}
MAX_MSG = 64 * 1024
IDLE = 15            # 이 시간(초) 동안 조용하면 끊긴 것으로 본다
MAX_FAILS = 8        # 1분에 이만큼 방 번호를 틀리면 잠시 막는다
MAX_WAIT = 180       # 보낼 것이 이만큼 밀리면(약 6초) 끊고 다시 들어오게 한다
SEATS = ('1', '2')   # 친구 자리. 휴대폰 두 대까지 들어온다
VERSION = '3'        # 주고받는 말이 바뀌면 올린다. 옛 화면이 그대로 들어오는 것을 막는다


def public_files():
    """내줘도 되는 파일 목록. 주소를 파일 경로로 바꾸지 않고 이 목록에서만 찾는다."""
    out = {'/': 'index.html', '/index.html': 'index.html'}
    for folder, ext in (('css', '.css'), ('js', '.js')):
        for name in os.listdir(os.path.join(ROOT, folder)):
            if name.endswith(ext):
                out['/%s/%s' % (folder, name)] = os.path.join(folder, name)
    return out


class Conn:
    """웹소켓 연결 하나"""

    def __init__(self, sock, rfile):
        self.sock, self.rfile, self.out = sock, rfile, queue.Queue(MAX_WAIT)
        threading.Thread(target=self._write, daemon=True).start()

    def send(self, data, op=1):
        """보낼 줄에 세운다. 한 휴대폰이 느려도 다른 휴대폰은 기다리지 않는다."""
        n = len(data)
        head = bytes([0x80 | op]) + (bytes([n]) if n < 126 else struct.pack('!BH', 126, n) if n < 65536 else struct.pack('!BQ', 127, n))
        try:
            self.out.put_nowait(head + data)
        except queue.Full:
            self.close()

    def finish(self):
        """줄에 남은 것까지 보내고 닫는다."""
        try:
            self.out.put_nowait(None)
        except queue.Full:
            self.close()

    def _write(self):
        try:
            while True:
                data = self.out.get()
                if data is None:
                    break
                self.sock.sendall(data)
        except (OSError, ValueError):
            pass
        self.close()

    def close(self):
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

    def _read(self, n):
        data = self.rfile.read(n)
        if len(data) < n:
            raise ConnectionError
        return data

    def recv(self):
        """완성된 글 메시지 하나를 돌려준다. 닫히면 None."""
        buf = b''
        while True:
            a, b = self._read(2)
            op, n = a & 15, b & 127
            if not b & 0x80:  # 브라우저는 항상 가려서 보낸다
                return None
            if n == 126:
                n = struct.unpack('!H', self._read(2))[0]
            elif n == 127:
                n = struct.unpack('!Q', self._read(8))[0]
            if n + len(buf) > MAX_MSG:
                return None
            mask, data = self._read(4), self._read(n)
            data = (int.from_bytes(data, 'big') ^ int.from_bytes((mask * (n // 4 + 1))[:n], 'big')).to_bytes(n, 'big') if n else b''
            if op == 8:
                return None
            if op == 9:
                self.send(data, 10)
            elif op in (0, 1):
                buf += data
                if a & 0x80:
                    return buf
            elif op != 10:
                return None


class Room:
    def __init__(self):
        self.code = '%04d' % secrets.randbelow(10000)
        self.lock = threading.RLock()
        self.conns = dict.fromkeys(('host',) + SEATS)
        self.tokens = dict.fromkeys(SEATS)
        self.held = dict.fromkeys(SEATS, -99.0)  # 입장권만 받고 아직 연결하지 않은 자리
        self.left = dict.fromkeys(SEATS, -99.0)
        self.fails = []

    def enter(self, code):
        """방 번호를 확인하고 (상태, 입장권)을 돌려준다."""
        now = time.monotonic()
        with self.lock:
            self.fails = [t for t in self.fails if now - t < 60]
            if len(self.fails) >= MAX_FAILS:
                return 429, None
            if not hmac.compare_digest(code.encode(), self.code.encode()):
                self.fails.append(now)
                return 403, None
            free = [s for s in SEATS if not self.conns[s] and now - self.held[s] > 5]
            if not free:
                return 409, None
            # 아무도 안 쓴 자리부터, 그다음은 나간 지 오래된 자리부터 준다
            seat = min(free, key=lambda s: (self.tokens[s] is not None, self.left[s]))
            self.tokens[seat], self.held[seat] = secrets.token_urlsafe(18), now
            return 200, self.tokens[seat]

    def seat_of(self, token):
        with self.lock:
            for seat, t in self.tokens.items():
                if t and hmac.compare_digest(token.encode(), t.encode()):
                    return seat
        return None

    def tell(self, role, word):
        c = self.conns.get(role)
        if c:
            c.send(word)

    def friends(self):
        return [s for s in SEATS if self.conns[s]]

    def run(self, role, conn):
        """role은 'host' 또는 친구 자리 번호. 친구의 말에는 자리 번호를 붙여 방장에게 주고,
        방장의 말은 앞에 붙은 자리 번호의 친구에게(없으면 모두에게) 준다."""
        host = role == 'host'
        with self.lock:
            old, self.conns[role] = self.conns[role], conn
            if not host:
                self.held[role] = -99.0
        if old:
            old.send(b'!replaced')
            old.finish()
        for seat in self.friends() if host else [role] if self.conns['host'] else []:
            self.tell('host', b'!on' + seat.encode())
            self.tell(seat, b'!peer-on')
        if not host:
            print('  친구가 들어왔어요. (지금 친구 %d명)' % len(self.friends()), flush=True)
        try:
            while True:
                msg = conn.recv()
                if msg is None:
                    break
                if msg[:1] == b'!':  # '!'로 시작하는 말은 서버만 할 수 있다
                    continue
                if not host:
                    self.tell('host', role.encode() + msg)
                elif msg[:1] == b'{':
                    for seat in SEATS:
                        self.tell(seat, msg)
                elif msg[:1].isdigit() and msg[1:2] == b'{':
                    self.tell(msg[:1].decode(), msg[1:])
        except (OSError, ConnectionError, ValueError):
            pass
        finally:
            conn.finish()
            with self.lock:
                mine = self.conns[role] is conn
                if mine:
                    self.conns[role] = None
                    if not host:
                        self.left[role] = time.monotonic()
            if mine and host:
                for seat in SEATS:
                    self.tell(seat, b'!peer-off')
            elif mine:
                self.tell('host', b'!off' + role.encode())
                print('  친구가 나갔어요. (지금 친구 %d명)' % len(self.friends()), flush=True)


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    server_version, sys_version = 'taeyeop', ''
    timeout = IDLE
    room = files = address = None

    def setup(self):
        super().setup()
        self.connection.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

    def log_message(self, *args):
        pass

    def is_host_pc(self):
        """이 PC의 브라우저가 localhost 주소로 연 경우만 방장이 될 수 있다."""
        name = (self.headers.get('Host') or '').rsplit(':', 1)[0]
        return ipaddress.ip_address(self.client_address[0]).is_loopback and name in ('localhost', '127.0.0.1')

    def reply(self, status, body, kind='application/json'):
        if not isinstance(body, bytes):
            body = json.dumps(body).encode()
        self.send_response(status)
        for k, v in (('Content-Type', kind), ('Content-Length', str(len(body))), ('Cache-Control', 'no-store'), ('X-Content-Type-Options', 'nosniff'), ('X-Frame-Options', 'SAMEORIGIN')):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        ip = ipaddress.ip_address(self.client_address[0])
        if not (ip.is_loopback or ip.is_private):
            return self.reply(403, {'error': 'outside'})
        url = urllib.parse.urlsplit(self.path)
        if url.path in ('/ws/host', '/ws/guest'):
            return self.websocket(url)
        if url.path == '/info':
            if not self.is_host_pc():
                return self.reply(403, {'app': 'taeyeop', 'seats': len(SEATS)})
            return self.reply(200, {'app': 'taeyeop', 'seats': len(SEATS), 'code': self.room.code, 'address': self.address})
        if url.path == '/join':
            if self.headers.get('X-Game') != VERSION:
                return self.reply(426, {'error': 'reload'})
            # 전용 머리말을 요구해서 다른 웹사이트가 몰래 부르지 못하게 한다
            status, token = self.room.enter((self.headers.get('X-Room-Code') or '')[:8])
            return self.reply(status, {'token': token})
        if url.path in self.files:
            name = self.files[url.path]
            try:
                with open(os.path.join(ROOT, name), 'rb') as f:
                    return self.reply(200, f.read(), TYPES[os.path.splitext(name)[1]])
            except OSError:
                pass
        self.reply(404, {'error': 'not found'})

    def websocket(self, url):
        role = url.path.rsplit('/', 1)[1]
        key, origin = self.headers.get('Sec-WebSocket-Key'), self.headers.get('Origin') or ''
        ok = key and (self.headers.get('Upgrade') or '').lower() == 'websocket' and urllib.parse.urlsplit(origin).netloc == self.headers.get('Host')
        if role == 'host':
            ok = ok and self.is_host_pc()
        else:
            role = ok and self.room.seat_of(urllib.parse.parse_qs(url.query).get('token', [''])[0])
            ok = bool(role)
        if not ok:
            return self.reply(403, {'error': 'refused'})
        accept = base64.b64encode(hashlib.sha1((key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').encode()).digest()).decode()
        self.send_response(101)
        for k, v in (('Upgrade', 'websocket'), ('Connection', 'Upgrade'), ('Sec-WebSocket-Accept', accept)):
            self.send_header(k, v)
        self.end_headers()
        self.wfile.flush()
        self.close_connection = True
        self.room.run(role, Conn(self.connection, self.rfile))


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        if not isinstance(sys.exc_info()[1], (OSError, ConnectionError)):
            super().handle_error(request, client_address)


def wifi_address():
    """이 PC의 와이파이(또는 유선) 사설 주소 하나"""
    found = []
    if sys.platform == 'darwin':
        for i in range(8):
            r = subprocess.run(['/usr/sbin/ipconfig', 'getifaddr', 'en%d' % i], capture_output=True, text=True)
            found.append(r.stdout.strip())
    else:
        try:
            found = socket.gethostbyname_ex(socket.gethostname())[2]
        except OSError:
            pass
    for a in found:
        try:
            ip = ipaddress.ip_address(a)
        except ValueError:
            continue
        if ip.is_private and not ip.is_loopback and not ip.is_link_local:
            return a
    return None


def main():
    ap = argparse.ArgumentParser(description="태엽 대작전 '같이 하기' 서버")
    ap.add_argument('--local', action='store_true', help='이 PC 안에서만 열기 (테스트용)')
    ap.add_argument('--port', type=int, default=8123)
    ap.add_argument('--no-open', action='store_true', help='브라우저를 자동으로 열지 않기')
    args = ap.parse_args()

    lan = None if args.local else wifi_address()
    if not args.local and not lan:
        sys.exit('와이파이 주소를 찾지 못했어요. 와이파이에 연결한 뒤 다시 켜 주세요.')
    servers = []
    for port in range(args.port, args.port + 8):
        try:
            for host in ['127.0.0.1'] + ([lan] if lan else []):
                servers.append(Server((host, port), Handler))
            break
        except OSError:
            for s in servers:
                s.server_close()
            servers = []
    if not servers:
        sys.exit('빈 연결 번호를 찾지 못했어요. 이미 켜져 있는 창이 있으면 닫고 다시 켜 주세요.')

    Handler.room, Handler.files = Room(), public_files()
    Handler.address = '%s:%d' % (lan, port) if lan else None
    for s in servers:
        threading.Thread(target=s.serve_forever, daemon=True).start()
    print("\n  태엽 대작전 '같이 하기'가 켜졌어요.\n")
    print('  이 PC에서      http://localhost:%d' % port)
    if lan:
        print('  휴대폰에서     http://%s' % Handler.address)
        print('  방 번호        %s' % Handler.room.code)
        print('\n  집 와이파이에서만 켜 주세요. 다 놀았으면 Ctrl+C를 누르거나 이 창을 닫으면 꺼져요.\n', flush=True)
    if not args.no_open:
        webbrowser.open('http://localhost:%d/#together' % port)
    try:
        while True:
            time.sleep(3600)
    except KeyboardInterrupt:
        print('\n  껐어요.')


if __name__ == '__main__':
    main()
