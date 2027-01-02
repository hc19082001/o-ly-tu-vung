"""Máy tìm ảnh cho app Ô Ly: chạy trên máy của bạn, tìm ảnh Bing bằng thư viện ddgs.

Chỉ máy này gọi được (127.0.0.1), và chỉ trang web của app được đọc kết quả.
"""
import json
import re
import sys
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

PORT = 8777
ORIGINS = {"https://hc19082001.github.io"}
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}
THUMB = re.compile(r"(ts|tse)\d+\.mm\.bing\.net")  # không gồm *.explicit.bing.net (ảnh nhạy cảm)
MAX_IMAGE = 3_000_000


def bing(query, page):
    from ddgs.engines.bing_images import BingImages

    class SafeBing(BingImages):
        # ddgs bỏ qua safesearch khi dùng Bing, nên phải tự bật bộ lọc nghiêm ngặt
        def build_payload(self, *a, **k):
            return {**super().build_payload(*a, **k), "adlt": "strict", "setlang": "en", "cc": "US"}

    rows = SafeBing(timeout=8).search(query, page=page + 1, max_results=35) or []
    return [{"title": r.title, "thumbnail": r.thumbnail, "url": r.url} for r in rows]


def duckduckgo(query, page):
    from ddgs import DDGS
    from ddgs.exceptions import DDGSException

    try:
        return DDGS(timeout=8).images(query, safesearch="on", page=page + 1, max_results=35, backend="duckduckgo")
    except DDGSException:
        return []


def choose(rows, query):
    """Bỏ ảnh nhạy cảm, trùng, hoặc không nhắc gì tới từ đang tra (Bing đôi khi trả ảnh lạc đề)."""
    stems = [w[:max(4, len(w) - 3)] for w in re.findall(r"[a-z]{3,}", query.lower())]
    out, seen = [], set()
    for r in rows:
        title, thumb, url = (r.get(k) or "" for k in ("title", "thumbnail", "url"))
        words = re.findall(r"[a-z]+", f"{title} {url}".lower())
        if (THUMB.fullmatch(urlsplit(thumb).hostname or "") and thumb not in seen
                and any(w.startswith(s) for s in stems for w in words)):
            seen.add(thumb)
            out.append({"thumb": re.sub("^http:", "https:", thumb), "title": title[:200],
                        "site": (urlsplit(url).hostname or "").removeprefix("www."), "url": re.sub("^http:", "https:", url)})
    return out[:24]


def find(query, page):
    last = None
    for engine in (bing, duckduckgo):
        try:
            if rows := choose(engine(query, page), query):
                return rows
        except Exception as e:  # thư viện hoặc trang tìm kiếm thay đổi: thử nguồn kế tiếp
            last = e
            print(f"  {engine.__name__}: {type(e).__name__}", file=sys.stderr)
    if last:
        raise last
    return []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_):
        return None


def image(url):
    u = urlsplit(url)
    if u.scheme != "https" or u.port or not THUMB.fullmatch(u.hostname or ""):
        raise PermissionError("host")
    with urllib.request.build_opener(NoRedirect).open(url, timeout=10) as r:
        kind, data = r.headers.get_content_type(), r.read(MAX_IMAGE + 1)
    if kind not in ("image/jpeg", "image/png", "image/webp") or len(data) > MAX_IMAGE:
        raise ValueError("image")
    return kind, data


class Handler(BaseHTTPRequestHandler):
    def allowed(self):
        return self.headers.get("Host") in HOSTS and self.headers.get("Origin") in ORIGINS

    def reply(self, code, body=b"", kind="application/json"):
        if not isinstance(body, bytes):
            body = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        if self.allowed():
            self.send_header("Access-Control-Allow-Origin", self.headers["Origin"])
            self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Vary", "Origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.reply(204 if self.allowed() else 403)

    def do_GET(self):
        if not self.allowed():
            return self.reply(403, {"error": "Chỉ app Ô Ly được dùng máy tìm ảnh này."})
        u = urlsplit(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        try:
            if u.path == "/ping":
                return self.reply(200, {"ok": True})
            if u.path == "/search":
                word, page = q.get("q", "").strip()[:80], min(max(int(q.get("page", 0)), 0), 5)
                return self.reply(200, {"results": find(word, page) if word else []})
            if u.path == "/img":
                kind, data = image(q.get("u", ""))
                return self.reply(200, data, kind)
            return self.reply(404, {"error": "not found"})
        except (PermissionError, ValueError) as e:
            return self.reply(400, {"error": str(e)})
        except Exception as e:
            return self.reply(502, {"error": type(e).__name__})

    def log_message(self, fmt, *args):
        print("  " + fmt % args)


if __name__ == "__main__":
    for s in (sys.stdout, sys.stderr):
        s.reconfigure(encoding="utf-8", errors="replace")
    import ddgs  # noqa: F401  báo lỗi ngay nếu chưa cài
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        sys.exit(f"Cổng {PORT} đang được dùng. Có thể máy tìm ảnh đã chạy ở cửa sổ khác.")
    print("Máy tìm ảnh đang chạy. Giữ cửa sổ này mở khi dùng app, đóng lại để tắt.")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
