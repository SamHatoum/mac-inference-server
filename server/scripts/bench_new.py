import json, sys, time, urllib.request, random

K = open(__import__("os").path.expanduser("~/inference/api-key")).read().strip()
U = "http://127.0.0.1:8000/v1/chat/completions"


def call(body, timeout=1800):
    req = urllib.request.Request(U, json.dumps(body).encode(),
                                 {"content-type": "application/json", "authorization": "Bearer " + K})
    t = time.time()
    r = json.load(urllib.request.urlopen(req, timeout=timeout))
    return r, time.time() - t


def stream_rate(model, prompt, max_tokens):
    body = {"model": model, "messages": [{"role": "user", "content": prompt}], "max_tokens": max_tokens,
            "stream": True, "stream_options": {"include_usage": True}, "temperature": 0.7}
    req = urllib.request.Request(U, json.dumps(body).encode(),
                                 {"content-type": "application/json", "authorization": "Bearer " + K})
    t0 = time.time(); first = None; usage = None
    with urllib.request.urlopen(req, timeout=1800) as resp:
        for line in resp:
            line = line.decode().strip()
            if not line.startswith("data:") or line.endswith("[DONE]"):
                continue
            d = json.loads(line[5:])
            if d.get("usage"):
                usage = d["usage"]
            ch = d.get("choices") or []
            if ch and first is None and ((ch[0].get("delta") or {}).get("content") or (ch[0].get("delta") or {}).get("reasoning_content")):
                first = time.time()
    end = time.time()
    n = usage["completion_tokens"]; p = usage["prompt_tokens"]
    return p, n, first - t0, n / (end - first)


model = sys.argv[1]
t = time.time(); call({"model": model, "messages": [{"role": "user", "content": "Hi"}], "max_tokens": 4}); print(f"load+first call {time.time()-t:.0f}s")

p, n, ttft, rate = stream_rate(model, "Write a detailed 500-word explanation of how a B-tree works, with an example.", 600)
print(f"short prompt: {p} tok prompt, {n} tok out, TTFT {ttft:.2f}s, gen {rate:.1f} tok/s")

random.seed(1)
filler = " ".join(random.choice(["alpha", "river", "stone", "cloud", "metric", "lantern", "harbor", "violet"]) for _ in range(6000))
needle = "The secret passphrase is MANGO-7421."
mid = len(filler) // 2
doc = filler[:mid] + " " + needle + " " + filler[mid:]
p, n, ttft, rate = stream_rate(model, doc + "\n\nWhat is the secret passphrase? Answer with just the passphrase.", 64)
r, _ = call({"model": model, "messages": [{"role": "user", "content": doc + "\n\nWhat is the secret passphrase? Answer with just the passphrase."}], "max_tokens": 300})
ans = r["choices"][0]["message"].get("content") or ""
print(f"long prompt: {p} tok, prefill {p/ttft:.0f} tok/s (TTFT {ttft:.1f}s, cache-cold), needle {'PASS' if 'MANGO-7421' in ans else 'FAIL: '+ans[:80]!r}")

tools = [{"type": "function", "function": {"name": "get_weather", "description": "Get current weather for a city",
          "parameters": {"type": "object", "properties": {"city": {"type": "string"}}, "required": ["city"]}}}]
r, dt = call({"model": model, "messages": [{"role": "user", "content": "What's the weather in Lisbon right now?"}], "tools": tools, "max_tokens": 800})
tc = r["choices"][0]["message"].get("tool_calls")
print(f"tool call: {'PASS ' + tc[0]['function']['name'] + tc[0]['function']['arguments'] if tc else 'FAIL'} ({dt:.1f}s)")

schema = {"type": "object", "properties": {"language": {"type": "string"}, "year": {"type": "integer"}}, "required": ["language", "year"], "additionalProperties": False}
r, dt = call({"model": model, "messages": [{"role": "user", "content": "Which language did Guido van Rossum create and in what year was it first released?"}],
              "response_format": {"type": "json_schema", "json_schema": {"name": "ans", "schema": schema, "strict": True}}, "max_tokens": 800})
c = r["choices"][0]["message"].get("content") or ""
try:
    j = json.loads(c); ok = set(j) == {"language", "year"} and isinstance(j["year"], int)
except Exception:
    ok = False
print(f"json schema: {'PASS' if ok else 'FAIL'} {c[:80]!r}")
