import json, os, re, glob, sys
sys.path.insert(0, os.path.expanduser("~/inference"))
M=os.path.expanduser("~/.omlx/models")
cfg=open(os.path.expanduser("~/inference/llama-swap.yaml")).read() if os.path.exists(os.path.expanduser("~/inference/llama-swap.yaml")) else ""
for d in sorted(glob.glob(M+"/*/*")):
    t=""
    for f in ("chat_template.jinja","chat_template.json","tokenizer_config.json"):
        p=os.path.join(d,f)
        if os.path.exists(p):
            s=open(p,errors="ignore").read()
            if f=="tokenizer_config.json":
                try: s=json.loads(s).get("chat_template") or ""; s=s if isinstance(s,str) else json.dumps(s)
                except Exception: s=""
            t+=s
    if not t: continue
    feats=[k for k in ("enable_thinking","reasoning_effort","thinking_budget","<think>","<|channel|>") if k in t]
    eff=sorted(set(re.findall(r"reasoning_effort\s*==\s*['\"](\w+)['\"]",t)))
    print(f"{os.path.basename(d)[:44]:44s} {' '.join(feats):60s} {','.join(eff)}")
