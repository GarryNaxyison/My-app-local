"""Synthetic ordinary-main smoke. Linux CI only; refuses unproved namespace isolation."""
import argparse
import contextlib
import hashlib
import http.cookiejar
import json
import os
from pathlib import Path
import re
import signal
import socketserver
import sqlite3
import ssl
import subprocess
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

HOST = "api.telegram.org"
TOKEN = "synthetic-fixture-token"
PASSWORD = "synthetic-fixture-password"
LOGINS = ("mainqaowner", "mainqaother")
PRIOR = "c7828b563ddadc78cfb529e3e204e5337db66568"
CANDIDATE = "c6d079f9812cf3d660fbf786d0d84e00acd526ef"


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def verify_isolation(host_uid, outside_ns):
    require(host_uid > 0, "host must be unprivileged")
    require(os.readlink("/proc/self/ns/net") != outside_ns, "network namespace not distinct")
    mapping = Path("/proc/self/uid_map").read_text().split()
    require(mapping == ["0", str(host_uid), "1"], "unexpected user namespace mapping")
    status = dict(line.split(":", 1) for line in Path("/proc/self/status").read_text().splitlines() if ":" in line)
    for key in ("CapEff", "CapPrm", "CapBnd", "CapAmb", "CapInh"):
        require(int(status[key].strip(), 16) == 0, "capabilities not dropped")
    require(status["NoNewPrivs"].strip() == "1", "no-new-privs missing")
    links = json.loads(subprocess.check_output(["ip", "-j", "link", "show"]))
    require(len(links) == 1 and links[0]["ifname"] == "lo" and "UP" in links[0]["flags"], "only UP loopback permitted")
    for family in ("-4", "-6"):
        routes = json.loads(subprocess.check_output(["ip", "-j", family, "route", "show", "table", "all"]))
        require(all(x.get("dev") == "lo" and x.get("dst") != "default" for x in routes), "non-loopback route present")


def read_headers(sock):
    data = bytearray()
    while not data.endswith(b"\r\n\r\n"):
        if len(data) >= 8192:
            raise RuntimeError("oversized fixture request")
        byte = sock.recv(1)
        if not byte:
            raise EOFError()
        data.extend(byte)
    return bytes(data).decode("ascii").split("\r\n")


class Proxy(socketserver.ThreadingTCPServer):
    allow_reuse_address = False
    daemon_threads = True
    def __init__(self, context):
        super().__init__(("127.0.0.1", 0), Handler)
        self.context = context
        self.processed = 0
        self.rejected = 0
        self.lock = threading.Lock()
    def handle_error(self, request, client_address):
        # Never emit traceback/request bytes (even synthetic credentials).
        self.count(False)
    def count(self, good):
        with self.lock:
            if good:
                self.processed += 1
            else:
                self.rejected += 1


class Handler(socketserver.BaseRequestHandler):
    def handle(self):
        # There is deliberately no outbound connect or forwarding implementation.
        self.request.settimeout(8)
        try:
            line = read_headers(self.request)[0]
            require(line in (f"CONNECT {HOST}:443 HTTP/1.1", f"CONNECT {HOST}:443 HTTP/1.0"), "unapproved CONNECT")
            self.request.sendall(b"HTTP/1.1 200 Connection Established\r\n\r\n")
            with self.server.context.wrap_socket(self.request, server_side=True) as tls:
                lines = read_headers(tls)
                method, target, version = lines[0].split(" ")
                url = urllib.parse.urlsplit(target)
                query = urllib.parse.parse_qs(url.query, strict_parsing=True)
                require(method == "GET" and version == "HTTP/1.1" and not url.scheme and not url.netloc, "unexpected HTTPS method")
                require(url.path == f"/bot{TOKEN}/getUpdates" and not url.fragment, "unexpected Telegram path")
                hosts = [line.split(":", 1)[1].strip() for line in lines[1:] if line.lower().startswith("host:")]
                require(hosts in ([HOST], [HOST + ":443"]), "unexpected Telegram host header")
                require(query.keys() == {"offset", "timeout", "allowed_updates"} and query["timeout"] == ["30"] and len(query["allowed_updates"]) == 1 and len(query["offset"]) == 1 and re.fullmatch(r"[0-9]+", query["offset"][0]), "unexpected Telegram query")
                require(json.loads(query["allowed_updates"][0]) == ["message", "pre_checkout_query", "callback_query"], "unexpected updates")
                self.server.count(True)
                time.sleep(0.2)
                body = b'{"ok":true,"result":[]}'
                tls.sendall(b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nConnection: close\r\nContent-Length: " + str(len(body)).encode() + b"\r\n\r\n" + body)
        except (EOFError, OSError, ssl.SSLError):
            # Graceful app SIGTERM can close an in-flight poll; no network forwarding.
            pass
        except (RuntimeError, ValueError, UnicodeError):
            self.server.count(False)


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def client():
    return urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect(), urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def request(opener, port, route, expected, body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(f"http://127.0.0.1:{port}{route}", data=data,
                                 headers={"Content-Type": "application/json"} if data is not None else {})
    try:
        response = opener.open(req, timeout=5)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        raw = response.read(1 << 20)
        require(response.status == expected, f"{route}: expected HTTP {expected}, got {response.status}")
        return raw


def check_notes(opener, port, expected):
    result = json.loads(request(opener, port, "/api/phrasebook", 200))
    notes = {item["phrase"]: item["note"] for item in result.get("items") or []}
    require(notes == expected, "synthetic account note isolation/persistence mismatch")


def add_note(opener, port, phrase, note):
    request(opener, port, "/api/phrasebook", 200, {"phrase": phrase, "translation": "Fixture", "note": note})


def fixture_owner(db):
    # Read only the synthetic database, never a real DB. No IDs printed.
    with contextlib.closing(sqlite3.connect(db.as_uri() + "?mode=ro", uri=True)) as conn:
        rows = conn.execute("SELECT login_normalized,user_id FROM web_accounts ORDER BY login_normalized").fetchall()
    ids = dict(rows)
    require(set(ids) == set(LOGINS) and all(x < 0 for x in ids.values()) and len(set(ids.values())) == 2, "unexpected synthetic identities")
    return str(ids[LOGINS[0]])


def check_sqlite(root):
    for name in ("main.sqlite", "tutor.sqlite", "activation.sqlite", "vocabulary.sqlite"):
        path = root / name
        require(path.is_file(), "synthetic SQLite family incomplete")
        with contextlib.closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True)) as conn:
            require(conn.execute("PRAGMA quick_check").fetchall() == [("ok",)], "synthetic SQLite integrity failed")


def run_phase(name, executable, checkout, fixture, proxy, cert, owner_id):
    port = 18087  # isolated namespace; no host binding
    work = fixture / ("work-" + name)
    work.mkdir()
    (work / "web").symlink_to(checkout / "web", target_is_directory=True)
    env = {
        "PATH": "/usr/bin:/bin", "HOME": str(fixture / "home"), "TZ": "UTC",
        "TELEGRAM_BOT_TOKEN": TOKEN, "OPENROUTER_API_KEY": "synthetic-unused-provider",
        "WEB_API_SESSION_SECRET": "synthetic-main-signature-only-never-production",
        "WEB_COOKIE_SECURE": "false", "NERIVA_OWNER_ID": owner_id or "",
        "HTTPS_PROXY": f"http://127.0.0.1:{proxy.server_address[1]}",
        "HTTP_PROXY": f"http://127.0.0.1:{proxy.server_address[1]}",
        "NO_PROXY": "127.0.0.1,localhost", "SSL_CERT_FILE": str(cert),
        "SSL_CERT_DIR": str(fixture / "empty-ca"), "WEBHOOK_LISTEN_ADDR": f"127.0.0.1:{port}",
        "DATABASE_PATH": str(fixture / "main.sqlite"), "AI_TUTOR_DATABASE_PATH": str(fixture / "tutor.sqlite"),
        "ACTIVATION_KEYS_DATABASE_PATH": str(fixture / "activation.sqlite"),
        "ACTIVATION_KEYS_FILE": str(fixture / "empty-activation.txt"),
        "VOCABULARY_DATABASE_PATH": str(fixture / "vocabulary.sqlite"),
        "DATA_PATH": str(fixture / "absent-import.json"),
        "SQLITE_BACKUP_DIR": str(fixture / "synthetic-backups"),
        "SQLITE_BACKUP_HOUR": str((time.gmtime().tm_hour + 12) % 24),
        "REMINDER_HOUR": str((time.gmtime().tm_hour + 12) % 24), "REMINDER_UTC_OFFSET_MINUTES": "0",
        "STORAGE_DRIVER": "sqlite"
    }
    initial = proxy.processed
    # Never print child raw logs: even fixture provider errors could contain tokens.
    with (work / "private-main.log").open("wb") as log:
        process = subprocess.Popen([str(executable)], cwd=work, env=env, stdout=log, stderr=log, close_fds=True)
        try:
            deadline = time.monotonic() + 45
            while time.monotonic() < deadline:
                require(process.poll() is None, f"{name}: ordinary main exited before readiness")
                try:
                    if request(client(), port, "/healthz", 200) == b"ok" and proxy.processed > initial:
                        break
                except (OSError, urllib.error.URLError):
                    pass
                time.sleep(0.2)
            else:
                raise RuntimeError(f"{name}: readiness or synthetic poll missing")
            require(b"NERIVA" in request(client(), port, "/app/", 200), "ordinary app shell missing")
            guest, first, second = client(), client(), client()
            request(guest, port, "/api/owner/overview", 401)
            for opener, login in zip((first, second), LOGINS):
                if name == "seed":
                    request(opener, port, "/api/auth/register", 200, {"login": login, "password": PASSWORD, "password_confirm": PASSWORD})
                else:
                    request(opener, port, "/api/auth/login", 200, {"login": login, "password": PASSWORD})
            if name == "seed":
                add_note(first, port, "Synthetic owner baseline", "Owner note")
                add_note(second, port, "Synthetic second account", "Second note")
                request(first, port, "/api/owner/overview", 403)
            else:
                request(first, port, "/api/owner/overview", 200)
            request(second, port, "/api/owner/overview", 403)
            baseline = {"Synthetic owner baseline": "Owner note"}
            if name == "upgrade":
                check_notes(first, port, baseline)
                add_note(first, port, "Synthetic candidate write", "Candidate note")
            if name != "seed":
                baseline["Synthetic candidate write"] = "Candidate note"
            check_notes(first, port, baseline)
            check_notes(second, port, {"Synthetic second account": "Second note"})
            require(process.poll() is None and proxy.rejected == 0, f"{name}: unexpected provider interaction or main exit")
        finally:
            if process.poll() is None:
                process.send_signal(signal.SIGTERM)
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait(timeout=5)
                raise RuntimeError(f"{name}: ordinary main did not terminate cleanly")
    require(process.returncode == 0 and proxy.rejected == 0, f"{name}: nonzero shutdown or unexpected provider interaction")
    check_sqlite(fixture)
    return fixture_owner(fixture / "main.sqlite")


def main():
    parser = argparse.ArgumentParser()
    for key in ("fixture", "prior", "candidate", "prior-checkout", "candidate-checkout", "summary"):
        parser.add_argument("--" + key, required=True, type=Path)
    parser.add_argument("--host-uid", required=True, type=int)
    parser.add_argument("--outside-netns", required=True)
    args = parser.parse_args()
    verify_isolation(args.host_uid, args.outside_netns)
    fixture = args.fixture.resolve(strict=True)
    require(not any(fixture.iterdir()), "fresh fixture directory required")
    for dirname in ("home", "empty-ca", "synthetic-backups"):
        (fixture / dirname).mkdir()
    (fixture / "empty-activation.txt").touch()
    cert, key = fixture / "mock-ca.pem", fixture / "mock-key.pem"
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-sha256", "-nodes",
                    "-keyout", str(key), "-out", str(cert), "-days", "1",
                    "-subj", f"/CN={HOST}", "-addext", f"subjectAltName=DNS:{HOST}",
                    "-addext", "basicConstraints=critical,CA:TRUE"],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, key)
    with Proxy(context) as proxy:
        thread = threading.Thread(target=proxy.serve_forever, daemon=True)
        thread.start()
        try:
            owner = ""
            for phase, binary, checkout in (
                ("seed", args.prior, args.prior_checkout), ("upgrade", args.candidate, args.candidate_checkout),
                ("rollback", args.prior, args.prior_checkout), ("restart", args.candidate, args.candidate_checkout)):
                current = run_phase(phase, binary.resolve(strict=True), checkout.resolve(strict=True), fixture, proxy, cert, owner)
                require(not owner or owner == current, "synthetic identity changed")
                owner = current
                print(f"ordinary main {phase}: PASS", flush=True)
        finally:
            proxy.shutdown()
            thread.join(timeout=5)
    require(proxy.processed >= 4 and proxy.rejected == 0, "unexpected synthetic proxy activity")
    digest = hashlib.sha256(args.candidate.read_bytes()).hexdigest()
    args.summary.write_text(
        f"Candidate source: {CANDIDATE}\nPrior source: {PRIOR}\n"
        f"Candidate ELF SHA256: {digest}\nDistinct user/network namespace, no capabilities, only loopback: PASS\n"
        "Synthetic local TLS Telegram getUpdates only; no forwarding: PASS\n"
        "Ordinary main prior seed -> candidate upgrade -> prior rollback -> candidate restart: PASS\n"
        "Health, app shell, registration/login, owner authorization, account notes, SQLite quick_check and graceful exit: PASS\n"
        "Not tested against deployed executable, production data, real external provider or CDN.\n",
        encoding="utf-8")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Do not print arbitrary subprocess, TLS, HTTP or DB error details.
        if isinstance(error, RuntimeError):
            print(f"QA BLOCKED/FAILED: {error}")
        else:
            print(f"QA BLOCKED/FAILED: {type(error).__name__}")
        raise SystemExit(1)
