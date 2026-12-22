"""Separate standard Docker isolation proof; never a fallback from unshare QA."""
import argparse
import fcntl
import hashlib
import os
from pathlib import Path
import shutil
import socket
import ssl
import struct
import subprocess
import threading

import neriva_main_qa as ordinary

BASE = "docker.io/library/python@sha256:139b4d7d7a59d354cc889099e972f4b3e1652b71ee03209024e74c76660d8ac7"
HARNESS_SHA = "085efc84e9336be4cc1a78467d5d708f27654d9893e33b64f82c88f94a08af35"
require = ordinary.require


def verify_container(outside_ns):
    require(os.getuid() == 65534 and os.getgid() == 65534, "unexpected container UID/GID")
    require(os.readlink("/proc/self/ns/net") != outside_ns, "network namespace not distinct")
    status = dict(line.split(":", 1) for line in Path("/proc/self/status").read_text().splitlines() if ":" in line)
    for key in ("CapEff", "CapPrm", "CapBnd", "CapAmb", "CapInh"):
        require(int(status[key].strip(), 16) == 0, "container capabilities not dropped")
    require(status["NoNewPrivs"].strip() == "1", "container no-new-privs missing")
    require(status["Seccomp"].strip() == "2", "container seccomp filter missing")
    require([name for _, name in socket.if_nameindex()] == ["lo"], "only loopback interface permitted")
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        flags = struct.unpack("H", fcntl.ioctl(s.fileno(), 0x8913, struct.pack("16sH14x", b"lo", 0))[16:18])[0]
        require(flags & 1 and flags & 8, "loopback is not UP")
    # /proc route tables are scoped to this network namespace. No routable default.
    ipv4 = Path("/proc/net/route").read_text().splitlines()
    require(all(row.split()[0] == "lo" and row.split()[1] != "00000000" for row in ipv4[1:] if row.strip()), "unexpected IPv4 route")
    for row in Path("/proc/net/ipv6_route").read_text().splitlines():
        fields = row.split()
        if not fields:
            continue
        require(len(fields) == 10 and fields[-1] == "lo", "unexpected IPv6 interface")
        if fields[0] == "0" * 32 and fields[1] == "00":
            # Kernel reject-default entry is not a forwarding route.
            require(int(fields[8], 16) & 0x200 and fields[5].lower() == "ffffffff", "routable IPv6 default")
    require(not Path("/run/docker.sock").exists() and not Path("/var/run/docker.sock").exists(), "host Docker socket exposed")
    require(bool(os.statvfs("/").f_flag & os.ST_RDONLY), "root filesystem not read-only")
    require(bool(os.statvfs("/input").f_flag & os.ST_RDONLY), "input mount not read-only")
    require(not bool(os.statvfs("/fixture").f_flag & os.ST_RDONLY), "fixture scratch not writable")
    require(shutil.which("openssl") is not None, "pinned official image lacks openssl; no install")
    require(hashlib.sha256(Path("/input/neriva_main_qa.py").read_bytes()).hexdigest() == HARNESS_SHA, "reviewed ordinary harness hash mismatch")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--outside-netns", required=True)
    parser.add_argument("--prior-sha256", required=True)
    parser.add_argument("--candidate-sha256", required=True)
    args = parser.parse_args()
    verify_container(args.outside_netns)
    prior, candidate = Path("/input/prior-linux-amd64"), Path("/input/neriva-linux-amd64")
    for binary, expected in ((prior,args.prior_sha256),(candidate,args.candidate_sha256)):
        require(hashlib.sha256(binary.read_bytes()).hexdigest() == expected, "ELF SHA mismatch before execution")
    fixture = Path("/fixture")
    require(not any(fixture.iterdir()), "fresh fixture tmpfs required")
    for dirname in ("home", "empty-ca", "synthetic-backups"):
        (fixture / dirname).mkdir()
    (fixture / "empty-activation.txt").touch()
    cert, key = fixture / "mock-ca.pem", fixture / "mock-key.pem"
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-sha256", "-nodes",
                    "-keyout", str(key), "-out", str(cert), "-days", "1",
                    "-subj", f"/CN={ordinary.HOST}", "-addext", f"subjectAltName=DNS:{ordinary.HOST}",
                    "-addext", "basicConstraints=critical,CA:TRUE"],
                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert,key)
    with ordinary.Proxy(context) as proxy:
        worker=threading.Thread(target=proxy.serve_forever,daemon=True);worker.start()
        try:
            owner=""
            for phase,binary,checkout in (
                ("seed",prior,Path("/input/prior-fixture")),("upgrade",candidate,Path("/input/candidate-fixture")),
                ("rollback",prior,Path("/input/prior-fixture")),("restart",candidate,Path("/input/candidate-fixture"))):
                current=ordinary.run_phase(phase,binary,checkout,fixture,proxy,cert,owner)
                require(not owner or owner==current,"synthetic identity changed")
                owner=current
                print(f"ordinary main {phase}: PASS",flush=True)
        finally:
            proxy.shutdown();worker.join(timeout=5)
    require(proxy.processed>=4 and proxy.rejected==0,"unexpected synthetic proxy activity")
    verify_container(args.outside_netns)
    for binary, expected in ((prior,args.prior_sha256),(candidate,args.candidate_sha256)):
        require(hashlib.sha256(binary.read_bytes()).hexdigest()==expected,"ELF SHA mismatch after execution")
    Path("/proof/SUMMARY.txt").write_text(
        f"Candidate source: {ordinary.CANDIDATE}\nPrior source: {ordinary.PRIOR}\n"
        f"Candidate ELF SHA256: {args.candidate_sha256}\nPrior ELF SHA256: {args.prior_sha256}\n"
        f"Official pinned base: {BASE}\nDocker private distinct network namespace, only UP loopback, no external/default forwarding route, UID/GID 65534, zero caps, no-new-privs, seccomp and read-only root/input: PASS\n"
        "Synthetic local TLS Telegram getUpdates only; no forwarding: PASS\n"
        "Ordinary main prior seed -> candidate upgrade -> prior rollback -> candidate restart: PASS\n"
        "Health, app shell, registration/login, owner authorization, account notes, SQLite quick_check and graceful exit: PASS\n"
        "Not tested against deployed executable, production data, real external provider or CDN.\n",encoding="utf8")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # Never expose raw child logs, synthetic token/password, TLS or HTTP bodies.
        if isinstance(error,RuntimeError):
            print(f"CONTAINER QA BLOCKED/FAILED: {error}")
        else:
            print(f"CONTAINER QA BLOCKED/FAILED: {type(error).__name__}")
        raise SystemExit(1)
