import json, sys, urllib.request, time
K=open(__import__("os").path.expanduser("~/inference/api-key")).read().strip()
def run(model, extra):
    body={"model":model,"messages":[{"role":"user","content":"A bat and ball cost $1.10; the bat costs $1 more than the ball. Ball price?"}],"max_tokens":3000,"stream":False,**extra}
    r=urllib.request.Request("http://127.0.0.1:8000/v1/chat/completions",json.dumps(body).encode(),{"authorization":"Bearer "+K,"content-type":"application/json"})
    t=time.time()
    try:
        d=json.load(urllib.request.urlopen(r,timeout=900)); m=d["choices"][0]["message"]
        rs=m.get("reasoning_content") or m.get("reasoning") or ""
        print(f"  {json.dumps(extra):70s} reasoning={len(rs):5d} answer={(m.get('content') or '')[:40]!r} {time.time()-t:.1f}s",flush=True)
    except urllib.error.HTTPError as e:
        print(f"  {json.dumps(extra):70s} HTTP {e.code} {e.read()[:160]}",flush=True)
tests={
 "chat-qwen3.8-27b":[{},{"chat_template_kwargs":{"reasoning_effort":"low"}},{"reasoning_effort":"low"},{"chat_template_kwargs":{"enable_thinking":False}},{"thinking_budget":64}],
 "chat-gpt-oss-120b":[{"reasoning_effort":"low"},{"reasoning_effort":"high"},{"chat_template_kwargs":{"reasoning_effort":"low"}}],
 "chat-inkling2-mini":[{},{"chat_template_kwargs":{"reasoning_effort":0.1}},{"reasoning_effort":"0.1"}],
 "chat-qwen4-35b":[{},{"chat_template_kwargs":{"reasoning_effort":"low"}},{"chat_template_kwargs":{"reasoning_effort":"off"}},{"chat_template_kwargs":{"enable_thinking":False}}],
 "chat-kolibri1-78b":[{},{"chat_template_kwargs":{"reasoning_effort":"none"}},{"chat_template_kwargs":{"reasoning_effort":"low"}}],
}
for m in sys.argv[1:] or tests:
    print(m,flush=True)
    for e in tests[m]: run(m,e)
