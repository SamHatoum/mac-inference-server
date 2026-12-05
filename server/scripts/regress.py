"""Smoke + speed test of every oMLX-served model through llama-swap after an oMLX upgrade."""
import json, sys, time, urllib.request

K = open(__import__("os").path.expanduser("~/inference/api-key")).read().strip()
B = "http://127.0.0.1:8000"
H = {"authorization": "Bearer " + K}


def post(path, body, timeout=900, raw=False):
    req = urllib.request.Request(B + path, json.dumps(body).encode(), {**H, "content-type": "application/json"})
    t = time.time()
    with urllib.request.urlopen(req, timeout=timeout) as r:
        data = r.read()
    return (data if raw else json.loads(data)), time.time() - t


def gen_rate(model):
    body = {"model": model, "messages": [{"role": "user", "content": "Write about 300 words on how tides work."}],
            "max_tokens": 400, "stream": True, "stream_options": {"include_usage": True}, "chat_template_kwargs": {"enable_thinking": False}}
    req = urllib.request.Request(B + "/v1/chat/completions", json.dumps(body).encode(), {**H, "content-type": "application/json"})
    first = None; usage = None
    with urllib.request.urlopen(req, timeout=900) as r:
        for line in r:
            line = line.decode().strip()
            if not line.startswith("data:") or line.endswith("[DONE]"):
                continue
            d = json.loads(line[5:])
            usage = d.get("usage") or usage
            ch = d.get("choices") or []
            if ch and first is None and ((ch[0].get("delta") or {}).get("content") or (ch[0].get("delta") or {}).get("reasoning_content")):
                first = time.time()
    end = time.time()
    return usage["completion_tokens"] / (end - first)


TOOLS = [{"type": "function", "function": {"name": "get_weather", "description": "Weather for a city",
          "parameters": {"type": "object", "properties": {"city": {"type": "string"}}, "required": ["city"]}}}]

chat = sys.argv[1].split(",") if len(sys.argv) > 1 else []
for m in chat:
    try:
        t0 = time.time()
        post("/v1/chat/completions", {"model": m, "messages": [{"role": "user", "content": "hi"}], "max_tokens": 4})
        load = time.time() - t0
        rate = gen_rate(m)
        r, _ = post("/v1/chat/completions", {"model": m, "messages": [{"role": "user", "content": "Weather in Lisbon?"}], "tools": TOOLS, "max_tokens": 1500})
        tc = r["choices"][0]["message"].get("tool_calls")
        print(f"{m:24s} OK  load {load:5.1f}s  gen {rate:5.1f} tok/s  tool-call {'yes' if tc else 'no'}", flush=True)
    except Exception as e:
        print(f"{m:24s} FAIL {str(e)[:150]}", flush=True)

# speech + embeddings
checks = [
    ("tts-kokoro", lambda: post("/v1/audio/speech", {"model": "tts-kokoro", "input": "Testing one two.", "voice": "af_heart"}, raw=True)),
    ("tts-ming", lambda: post("/v1/audio/speech", {"model": "tts-ming", "input": "Testing one two.", "voice": "US_Emma"}, raw=True)),
    ("tts-qwen3-clone", lambda: post("/v1/audio/speech", {"model": "tts-qwen3-clone", "input": "Testing one two.", "voice": "default"}, raw=True)),
    ("voice-lfm3-omni", lambda: post("/v1/audio/speech", {"model": "voice-lfm3-omni", "input": "Testing one two.", "voice": "female"}, raw=True)),
    ("embed-gemma2", lambda: post("/v1/embeddings", {"model": "embed-gemma2", "input": ["hello"]})),
]
wav = None
for name, fn in checks:
    try:
        out, dt = fn()
        size = len(out) if isinstance(out, bytes) else len(out["data"][0]["embedding"])
        if name == "tts-kokoro":
            wav = out
        print(f"{name:24s} OK  {dt:5.1f}s  {'bytes' if isinstance(out, bytes) else 'dims'}={size}", flush=True)
    except Exception as e:
        print(f"{name:24s} FAIL {str(e)[:150]}", flush=True)

# transcription round trip of the Kokoro clip
import subprocess
open("/tmp/rt.wav", "wb").write(wav or b"")
for m in ["stt-qwen3-asr", "stt-nemotron"]:
    try:
        t = time.time()
        out = subprocess.run(["curl", "-s", "-m", "600", "-H", f"Authorization: Bearer {K}", "-F", f"model={m}", "-F", "file=@/tmp/rt.wav",
                              B + "/v1/audio/transcriptions"], capture_output=True, text=True).stdout
        print(f"{m:24s} OK  {time.time()-t:5.1f}s  text={json.loads(out).get('text','')[:60]!r}", flush=True)
    except Exception as e:
        print(f"{m:24s} FAIL {str(e)[:150]} {out[:150]!r}", flush=True)
