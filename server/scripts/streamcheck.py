import json, sys, urllib.request
K=open(__import__("os").path.expanduser("~/inference/api-key")).read().strip()
def run(body):
    body={**body,"stream":True,"stream_options":{"include_usage":True}}
    r=urllib.request.Request("http://127.0.0.1:8000/v1/chat/completions",json.dumps(body).encode(),{"authorization":"Bearer "+K,"content-type":"application/json"})
    content="";reason="";tcs=[];fin=None
    with urllib.request.urlopen(r,timeout=600) as f:
        for line in f:
            line=line.decode().strip()
            if not line.startswith("data:") or line.endswith("[DONE]"): continue
            d=json.loads(line[5:]); ch=(d.get("choices") or [{}])
            if not ch: continue
            dl=ch[0].get("delta") or {}
            content+=dl.get("content") or ""; reason+=dl.get("reasoning_content") or dl.get("reasoning") or ""
            if dl.get("tool_calls"): tcs+=dl["tool_calls"]
            fin=ch[0].get("finish_reason") or fin
    return content,reason,tcs,fin
M=sys.argv[1]
schema={"type":"object","properties":{"sentiment":{"type":"string","enum":["positive","neutral","negative"]},"confidence":{"type":"number"}},"required":["sentiment","confidence"],"additionalProperties":False}
c,r,_,f=run({"model":M,"messages":[{"role":"user","content":"I love this phone, battery is great."}],"response_format":{"type":"json_schema","json_schema":{"name":"s","schema":schema,"strict":True}},"chat_template_kwargs":{"enable_thinking":False},"max_tokens":300})
print("schema:",repr(c[:200]),"reasoning chars",len(r),f)
tools=[{"type":"function","function":{"name":"get_weather","description":"Weather for a city","parameters":{"type":"object","properties":{"city":{"type":"string"}},"required":["city"]}}}]
c,r,t,f=run({"model":M,"messages":[{"role":"user","content":"Weather in Lisbon?"}],"tools":tools,"tool_choice":"auto","max_tokens":800,"chat_template_kwargs":{"enable_thinking":False}})
print("tools:",json.dumps(t)[:300],f)
for th in (True,False):
    c,r,_,f=run({"model":M,"messages":[{"role":"user","content":"What is 17*23?"}],"chat_template_kwargs":{"enable_thinking":th},"max_tokens":1500})
    print("thinking",th,"reasoning chars",len(r),"answer",repr(c[:60]))
c,r,_,f=run({"model":M,"messages":[{"role":"user","content":"Count from 1 to 10 separated by commas"}],"stop":["5"],"seed":42,"presence_penalty":0.1,"max_tokens":100,"chat_template_kwargs":{"enable_thinking":False}})
print("stop/seed:",repr(c),f)
