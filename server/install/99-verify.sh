#!/usr/bin/env bash
# Smoke tests on the server. Full regression: python3 ~/inference/regress.py <chat ids, comma-separated>
source "$(dirname "$0")/common.sh"
K=$(cat "$I/api-key"); B=http://127.0.0.1:8000
echo "no key  -> $(curl -s -o /dev/null -w %{http_code} $B/v1/models) (expect 401)"
echo "key     -> $(curl -s -o /dev/null -w %{http_code} -H "Authorization: Bearer $K" $B/v1/models) (expect 200)"
echo "models  -> $(curl -s -H "Authorization: Bearer $K" $B/v1/models | python3 -c 'import json,sys;print(len(json.load(sys.stdin)["data"]))')"
echo "chat    -> $(curl -s -m 600 -H "Authorization: Bearer $K" -H 'content-type: application/json' $B/v1/chat/completions \
   -d '{"model":"chat-qwen3.6-35b","max_tokens":20,"messages":[{"role":"user","content":"Say hi"}],"chat_template_kwargs":{"enable_thinking":false}}' \
   | python3 -c 'import json,sys;print(json.load(sys.stdin)["choices"][0]["message"]["content"][:60])')"
echo "caddy   -> $(curl -s -o /dev/null -w %{http_code} http://127.0.0.1:8080/v1/models) (expect 403 without a Tailscale login header)"
echo "wired   -> $(sysctl -n iogpu.wired_limit_mb) MB"
echo "console -> $(stat -f %Su /dev/console) (root = nobody logged in)"
/opt/homebrew/bin/tailscale serve status 2>/dev/null | head -8
