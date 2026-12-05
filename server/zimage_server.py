"""OpenAI-style /v1/images/generations wrapper around mflux Z-Image Turbo (managed by llama-swap)."""
import base64, json, os, random, sys, tempfile, threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from mflux.models.z_image.cli.z_image_turbo_generate import ZImageTurboCommand, build_parser

MODEL_ID = "Z-Image-Turbo-mflux-8bit"
PATH = os.path.expanduser("~/media-models-mflux/z-image-turbo-8bit")
port = int(sys.argv[1])
def parse(a):
    sys.argv = ["zimage"] + a
    return build_parser().parse_args()

base = parse(["--model", PATH, "--base-model", "z-image-turbo", "--prompt", "x", "--steps", "9"])
model = ZImageTurboCommand.load(base)
lock = threading.Lock()

class H(BaseHTTPRequestHandler):
    def _send(self, code, obj):
        b = json.dumps(obj).encode(); self.send_response(code)
        self.send_header("content-type", "application/json"); self.send_header("content-length", str(len(b)))
        self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        if self.path.startswith("/health"): return self._send(200, {"status": "ok"})
        if self.path.startswith("/v1/models"): return self._send(200, {"object": "list", "data": [{"id": MODEL_ID, "object": "model"}]})
        self._send(404, {"error": "not found"})
    def do_POST(self):
        if not self.path.startswith("/v1/images/generations"): return self._send(404, {"error": "not found"})
        try:
            req = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"{}")
            if not req.get("prompt"): return self._send(400, {"error": {"message": "missing 'prompt'"}})
            w, h = (int(x) for x in str(req.get("size", "1024x1024")).lower().split("x"))
            args = parse(["--model", PATH, "--base-model", "z-image-turbo", "--prompt", req["prompt"],
                                              "--width", str(w), "--height", str(h), "--steps", str(req.get("steps", 9))])
            seed = int(req.get("seed", random.randint(0, 2**31 - 1)))
            with lock:
                img = ZImageTurboCommand.generate(model, args, seed, req["prompt"])
            with tempfile.TemporaryDirectory() as d:
                p = os.path.join(d, "o.png"); img.save(path=p)
                data = base64.b64encode(open(p, "rb").read()).decode()
            self._send(200, {"created": 0, "data": [{"b64_json": data, "seed": seed}]})
        except Exception as e:
            self._send(500, {"error": {"message": f"{type(e).__name__}: {e}"}})
    def log_message(self, *a): pass

HTTPServer(("127.0.0.1", port), H).serve_forever()
