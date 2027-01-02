import sys, threading, unittest, urllib.error, urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent.parent / "may-tim-anh"))
import may_tim_anh as m

T = "https://ts1.mm.bing.net/th?id="
row = lambda title, thumb, url="https://a.com/x": {"title": title, "thumbnail": thumb, "url": url}


class Test(unittest.TestCase):
    def test_choose(self):
        rows = [row("Resilience at work", T + "1"), row("New Year wallpaper", T + "2"), row("Resilient", "https://ts1.explicit.bing.net/th?id=3"),
                row("Resilient again", T + "1"), row("Ảnh", T + "4", "http://b.com/resilient-people"), row("Resilient", "https://evil.test/5")]
        self.assertEqual([r["thumb"][-1] for r in m.choose(rows, "resilient")], ["1", "4"])
        self.assertTrue(all(r["url"].startswith("https:") for r in m.choose(rows, "resilient")))

    def test_image_host(self):
        for u in ("http://ts1.mm.bing.net/x", "https://127.0.0.1/", "https://ts1.mm.bing.net.evil.test/", "https://ts1.mm.bing.net@evil.test/", "file:///etc/passwd"):
            with self.assertRaises(PermissionError): m.image(u)

    def test_only_app(self):
        s = ThreadingHTTPServer(("127.0.0.1", 0), m.Handler); threading.Thread(target=s.serve_forever, daemon=True).start()
        m.HOSTS.add(host := f"127.0.0.1:{s.server_port}"); ok = "https://hc19082001.github.io"
        def get(**h):
            try:
                with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(urllib.request.Request(f"http://{host}/ping", headers=h)) as r: return r.status, r.headers["Access-Control-Allow-Origin"]
            except urllib.error.HTTPError as e: return e.code, e.headers["Access-Control-Allow-Origin"]
        self.assertEqual(get(Origin=ok), (200, ok)); self.assertEqual(get(Origin="https://evil.test"), (403, None))
        self.assertEqual(get(), (403, None)); self.assertEqual(get(Origin=ok, Host="evil.test"), (403, None)); s.shutdown()


unittest.main()
