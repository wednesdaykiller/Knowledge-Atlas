"""Knowledge Atlas local HTTP service, based on V1.0."""

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse
import argparse, hashlib, json, threading, webbrowser, os, tempfile
from graph import act, validate, stats
from local_model import suggest

MODEL = None

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data.json"
LOCK = threading.RLock()
MAX_BYTES = 16 * 1024 * 1024
ASSETS = {
    "/": ("index.html", "text/html"),
    "/atlas.js": ("atlas.js", "text/javascript"),
    "/atlas.css": ("atlas.css", "text/css"),
}


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, allow_nan=False).encode()


def revision(d):
    return hashlib.sha256(encode(d)).hexdigest()


def atomic(path, content):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        tmp = Path(f.name)
        try:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
            f.close()
            tmp.replace(path)
        finally:
            tmp.unlink(missing_ok=True)


def save(data, restore=False):
    content = encode(data)
    if len(content) > 12 * 1024 * 1024:
        raise ValueError("知识库超过 12 MB，请先拆分。")
    if DATA.exists():
        old = DATA.read_bytes()
        if old == content and not restore:
            return
        atomic(DATA.with_suffix(".bak.json"), old)
        if restore:
            atomic(DATA.with_suffix(".before-import.json"), old)
    atomic(DATA, content)


def load():
    if not DATA.exists():
        save(validate(json.loads((ROOT / "example.json").read_text("utf-8"))))
    try:
        return validate(json.loads(DATA.read_text("utf-8")))
    except (ValueError, TypeError, KeyError, AttributeError, RecursionError) as exc:
        raise ValueError(
            "无法读取 data.json，已保留原文件。请检查文件或用备份恢复。"
        ) from exc


def state(d):
    return {**d, "stats": stats(d), "revision": revision(d), "model": MODEL}


class Handler(BaseHTTPRequestHandler):
    def send(self, payload, status=200, kind="application/json"):
        self.send_response(status)
        for k, v in [
            ("Content-Type", kind + "; charset=utf-8"),
            ("Content-Length", str(len(payload))),
            ("Cache-Control", "no-store"),
            ("X-Content-Type-Options", "nosniff"),
            (
                "Content-Security-Policy",
                "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            ),
        ]:
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(payload)

    def send_json(self, obj, status=200):
        self.send(encode(obj), status)

    def local(self):
        host = self.headers.get("Host", "")
        return host in (
            f"127.0.0.1:{self.server.server_port}",
            f"localhost:{self.server.server_port}",
        ) and self.headers.get("Origin") in (None, "http://" + host)

    def do_GET(self):
        if not self.local():
            return self.send_json({"error": "仅限本机访问"}, 403)
        path = urlparse(self.path).path
        try:
            if path == "/favicon.ico":
                return self.send(b"", 204)
            if path in ASSETS:
                name, kind = ASSETS[path]
                return self.send((ROOT / name).read_bytes(), kind=kind)
            if path in ("/api/state", "/api/export"):
                with LOCK:
                    d = load()
                return self.send_json(state(d) if path.endswith("state") else d)
            self.send_json({"error": "Not found"}, 404)
        except (ValueError, OSError) as exc:
            self.send_json({"error": str(exc)}, 500)

    def do_POST(self):
        if urlparse(self.path).path != "/api/action":
            return self.send_json({"error": "Not found"}, 404)
        if not self.local() or self.headers.get_content_type() != "application/json":
            return self.send_json({"error": "请从本机应用提交 JSON"}, 403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_BYTES:
                raise ValueError("请求为空或超过 16 MB。")
            p = json.loads(self.rfile.read(size))
            if not isinstance(p, dict):
                raise ValueError("无效请求。")
            if p.get("action") == "suggest":
                return self.send_json({"definition": suggest(MODEL, p.get("note", ""))})
            with LOCK:
                d = load()
                if p.get("revision") != revision(d):
                    return self.send_json(
                        {"error": "数据已变化，请刷新页面后重试。"}, 409
                    )
                msg = act(d, p)
                d = validate(d)
                if not p.get("preview"):
                    save(d, p["action"] == "restore")
            result = state(d)
            if p.get("preview"):
                # A preview describes a candidate, but never advances the stored revision.
                result["revision"] = p["revision"]
            self.send_json({**result, "message": msg})
        except (ValueError, TypeError, KeyError, AttributeError, RecursionError) as exc:
            self.send_json(
                {
                    "error": (
                        str(exc)
                        if isinstance(exc, ValueError)
                        else "文件或字段格式错误。"
                    )
                },
                400,
            )
        except OSError:
            self.send_json({"error": "读写失败，请检查目录权限和磁盘空间。"}, 500)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    parser.add_argument("--data", type=Path, default=DATA)
    parser.add_argument("--model", help="本机已安装的 Ollama 模型名")
    args = parser.parse_args()
    MODEL = args.model
    DATA = args.data.resolve()
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    url = f"http://127.0.0.1:{server.server_port}/"
    print("Knowledge Atlas:", url, flush=True)
    print("按 Ctrl+C 停止。", flush=True)
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
