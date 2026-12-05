# Table-driven llama-swap config: short role-prefixed IDs, readable names, old names kept as aliases.
# Source of truth lives in the repo (server/gen_config.py); deploy copies it to ~/inference/gen_config.py.
# Run on the server:  python3 ~/inference/gen_config.py && llama-swap -config ~/inference/config.yaml -validate
#                     && pkill -u "$USER" -x llama-swap   (launchd restarts it with the new config)
import os
H=os.path.expanduser("~"); I=H+"/inference"; M=H+"/.omlx/models"; MED=H+"/media-models"; DM=H+"/decision-models"; JHF=DM+"/hf/hub"
key=open(I+"/api-key").read().strip()
# (id, display name, description, kind, source path, real backend id, extra aliases)
T=[
 ("chat-qwen3.8-flash","Qwen3.8 Flash 125B-A6B","Strongest reasoning + coding here. MoE, ~50 tok/s","omlx",f"{M}/Jundot/Qwen3.8-Flash-Next-oQ4e-fp16-mtp",None,["qwen-flash","flagship"]),
 ("chat-qwen3.8-27b","Qwen3.8 27B","Dense all-rounder with vision, long context. Neural Engine prefill. ~25 tok/s","omlx",f"{M}/Jundot/Qwen3.8-27B-oQ8e-fp16-mtp",None,["qwen","qwen-27b"]),
 ("chat-qwen4-35b","Qwen4 35B-A3B","Newest Qwen (Dec 2026): fast MoE generalist with vision and tools, 1M context","omlx",f"{M}/mlx-community/Qwen4-35B-A3B-oQ8e-mtp",None,["qwen4"]),
 ("chat-qwen3.6-35b","Qwen3.6 35B-A3B","Fast general chat + code. MoE, Neural Engine prefill. ~95 tok/s","omlx",f"{M}/Jundot/Qwen3.6-35B-A3B-oQ8e-mtp",None,["qwen-fast","qwen-35b-a3b"]),
 ("chat-gemma4-26b","Gemma 4 26B-A4B","Google multimodal generalist. ~58 tok/s","omlx",f"{M}/Jundot/gemma-4-26B-A4B-it-oQ8e-mtp",None,["gemma","gemma-26b"]),
 ("chat-inkling2-mini","Inkling 2 Mini 26B-A3B","Thinking Machines generalist, 1M context. ~44 tok/s","omlx",f"{M}/mlx-community/Inkling-2-Mini-oQ4e-mtp",None,["inkling"]),
 ("chat-kimi-linear-48b","Kimi Linear 48B-A3B","Moonshot Kimi, linear attention, long context. ~82 tok/s","omlx",f"{M}/mlx-community/Kimi-Linear-48B-A3B-Instruct-4bit",None,["kimi"]),
 ("chat-gpt-oss-120b","GPT-OSS 120B","OpenAI open-weight reasoning + tool use. ~55 tok/s","omlx",f"{M}/mlx-community/gpt-oss-120b-MXFP4-Q8",None,["gpt-oss"]),
 ("chat-kolibri1-78b","Kolibri 1 78B","Aleph Alpha reasoning model (different lineage). ~86 tok/s","mlxserve",f"{M}/velaia/Kolibri-1-MLX-4bit",None,["kolibri"]),
 ("chat-qwen3-omni-30b","Qwen3 Omni 30B-A3B","Understands text, images and audio (send audio in chat messages; realtime via /v1/realtime). ~58 tok/s","omlx",f"{M}/mlx-community/Qwen3-Omni-30B-A3B-Instruct-4bit",None,["qwen-omni","omni"]),
 ("chat-qwen3.5-122b","Qwen3.5 122B-A10B","Large Qwen Instruct with vision; careful long-form answers. Neural Engine prefill","omlx",f"{M}/mlx-community/Qwen3.5-122B-A10B-oQ4-mtp",None,["qwen-122b","qwen3.5-122b"]),
 ("code-laguna-s","Laguna S 2.1 118B-A8B","poolside agentic coder: terminal and multi-file work, tool calling","omlx",f"{M}/mlx-community/Laguna-S-2.1-oQ4e",None,["laguna"]),
 ("code-flint-40b","Flint 40B-A2.5B","Fast agentic coder, tool calling. ~82 tok/s","omlx",f"{M}/mlx-community/flint-oQ4e",None,["flint","coder"]),
 ("vision-minicpm-v4.7","MiniCPM-V 4.7 35B-A3B","Images, video frames, OCR/documents. ~64 tok/s","omlx",f"{M}/mlx-community/MiniCPM-V-4.7-35B-A3B-4bit",None,["minicpm-v","vision","ocr"]),
 ("stt-nemotron","Nemotron 3.5 Transcribe 30B-A4B","Highest-accuracy transcription. /v1/audio/transcriptions","omlx",f"{M}/nvidia/NVIDIA-Nemotron-3.5-Transcribe-30B-A4B-NVFP4",None,["nemotron-transcribe","transcribe-best"]),
 ("stt-qwen3-asr","Qwen3 ASR 1.7B","Fast multilingual transcription. /v1/audio/transcriptions","speech",f"{M}/mlx-community/Qwen3-ASR-1.7B-8bit",None,["qwen-asr","transcribe","whisper-1"]),
 ("tts-kokoro","Kokoro 82M","Tiny, instant, 54 voices. /v1/audio/speech","speech",f"{M}/mlx-community/Kokoro-82M-bf16",None,["kokoro","tts","tts-1"]),
 ("tts-ming","Ming 3.0 TTS 0.5B","44.1 kHz long-form narration. /v1/audio/speech","speech",f"{M}/mlx-community/Ming-3.0-tts-0.5B-bf16",None,["ming-tts"]),
 ("tts-qwen3-clone","Qwen3 TTS 1.7B","Clones a voice from ~3 s of audio. /v1/audio/speech","speech",f"{M}/mlx-community/Qwen3-TTS-12Hz-1.7B-Base-8bit",None,["qwen-tts","voice-clone"]),
 ("voice-lfm3-omni","LFM3 Omni 2B","Low-latency speech-to-speech. /v1/realtime","speech",f"{M}/LiquidAI/LFM3-Omni-2B-MLX-8bit",None,["lfm3-omni","realtime"]),
 ("embed-gemma2","EmbeddingGemma 2","768-dim embeddings for search/RAG. /v1/embeddings","speech",f"{M}/Jundot/embeddinggemma-2-oQ8e",None,["embeddings","text-embedding-3-small"]),
 ("image-qwen-turbo","Qwen-Image 2.1 Turbo","Text-to-image, ~20 s @512², ~80 s @1024². /v1/images/generations","mlxserve",f"{MED}/Qwen-Image-2.1-Turbo-MLX-Serve-8bit",None,[]),
 ("image-minimax-h3","MiniMax H3 Image","Top open text-to-image, ~130 s @1024². /v1/images/generations","mlxserve",f"{MED}/MiniMax-H3-Image-MLX-Serve-4bit",None,[]),
 ("image-z-turbo","Z-Image Turbo","Photoreal text-to-image, ~70 s @1024². /v1/images/generations","mflux",f"{H}/media-models-mflux/z-image-turbo-8bit","Z-Image-Turbo-mflux-8bit",["z-image"]),
 ("edit-mage-flow","Mage Flow Edit Turbo","Edit an image from an instruction, ~15 s. /v1/images/edits","mlxserve",f"{MED}/Mage-Flow-Edit-Turbo-MLX-Serve-8bit",None,[]),
 ("video-ltx2.5","LTX 2.5","Text-to-video + audio, ~3 min for 4 s @704×480. POST /upstream/video-ltx2.5/v1/video/generations with model LTX-2.5-MLX-Serve-4bit in the body","mlxserve",f"{MED}/LTX-2.5-MLX-Serve-4bit",None,[]),
 ("decide-jev-0.8b","JevStyle 0.8B v3","Decision model: pick/score/yes-no with probabilities, text. POST /upstream/decide-jev-0.8b/v1/systemone","jevstyle",f"{JHF}/models--chaoliangUNSW--Jev-Style-0.8B-Decision-v3-MLX","jev-style-0.8b-decision-v3",["jev-0.8b"]),
 ("decide-jev-2b","JevStyle 2B v4","Decision model, text + images. POST /upstream/decide-jev-2b/v1/systemone; images go in assets with header TypeSafe-Danger-Zone-Images: true","jevstyle",f"{JHF}/models--chaoliangUNSW--Jev-Style-2B-Decision-v4","jev-style-2b-decision-v4",["jev-2b","jev"]),
 ("decide-w1-jev","W1-JEV 4B","Diffusion decision model. /v1/chat/completions with system = schema JSON, user = state JSON","w1",f"{DM}/W1-JEV","w1-jev",[]),
 ("decide-jev-27b-vl","JEV 27B VL","Largest decision model, text + images (patched llama.cpp). POST /upstream/decide-jev-27b-vl/v1/systemone; images as images: [data URLs]; score questions need 6 levels","jevllama",f"{DM}/JEV-27B-VL-GGUF","JEV-27B-VL-Q8_0",["jev-27b"]),
]
CAPS={
 "chat-qwen4-35b":(["text","image"],["text"],True),
 "chat-qwen3.5-122b":(["text","image"],["text"],True),
 "code-laguna-s":(["text"],["text"],True),
 "decide-jev-0.8b":(["text"],[],False),
 "decide-jev-2b":(["text","image"],[],False),
 "decide-w1-jev":(["text"],[],False),
 "decide-jev-27b-vl":(["text","image"],[],False),
 "chat-qwen3.8-flash":(["text"],["text"],False),
 "chat-qwen3.8-27b":(["text","image"],["text"],True),
 "chat-qwen3.6-35b":(["text"],["text"],False),
 "chat-gemma4-26b":(["text","image"],["text"],False),
 "chat-inkling2-mini":(["text","image"],["text"],True),
 "chat-kimi-linear-48b":(["text"],["text"],True),
 "chat-gpt-oss-120b":(["text"],["text"],True),
 "chat-kolibri1-78b":(["text"],["text"],True),
 "chat-qwen3-omni-30b":(["text","image"],["text"],False),
 "code-flint-40b":(["text"],["text"],True),
 "vision-minicpm-v4.7":(["text","image"],["text"],False),
 "stt-nemotron":(["audio"],["text"],False),
 "stt-qwen3-asr":(["audio"],["text"],False),
 "tts-kokoro":(["text"],["audio"],False),
 "tts-ming":(["text"],["audio"],False),
 "tts-qwen3-clone":(["text"],["audio"],False),
 "voice-lfm3-omni":(["audio","text"],["audio","text"],False),
 "embed-gemma2":(["text"],[],False),
 "image-qwen-turbo":(["text"],["image"],False),
 "image-minimax-h3":(["text"],["image"],False),
 "image-z-turbo":(["text"],["image"],False),
 "edit-mage-flow":(["text","image"],["image"],False),
 "video-ltx2.5":(["text","image"],["video"],False),
}
SMALL=("speech","jevstyle","w1")
ENV=f"\n    env:\n      - HF_HOME={DM}/hf\n      - HF_HUB_OFFLINE=1"

# How each chat model's thinking can be steered (verified against its chat template and
# by request in Dec 2026). Exposed to clients in /v1/models under meta.llamaswap.thinking;
# the playground's Thinking control adapts to it. "budget": oMLX's thinking_budget (max
# thinking tokens) works on that model.
#   toggle: enable_thinking on/off · levels: reasoning_effort values ("off" = enable_thinking false)
#   dial: numeric reasoning_effort · always: thinks, no switch · none: never thinks
_TOGGLE={"mode":"toggle","budget":True}
THINK={
 "chat-qwen3.8-flash":{"mode":"levels","levels":["off","low","medium","xhigh"],"default":"xhigh","budget":True},
 "chat-qwen3.8-27b":{"mode":"levels","levels":["off","low","medium","xhigh"],"default":"xhigh","budget":True},
 "chat-qwen4-35b":{"mode":"levels","levels":["off","low","high","xhigh"],"default":"high","budget":True},
 "chat-qwen3.6-35b":_TOGGLE, "chat-qwen3.5-122b":_TOGGLE, "code-laguna-s":_TOGGLE, "chat-gemma4-26b":_TOGGLE,
 "vision-minicpm-v4.7":_TOGGLE, "chat-qwen3-omni-30b":_TOGGLE,
 "chat-gpt-oss-120b":{"mode":"levels","levels":["low","medium","high"],"default":"medium","budget":True},
 "chat-inkling2-mini":{"mode":"dial","min":0,"max":0.99,"step":0.01,"default":0.9,"budget":True},
 "chat-kolibri1-78b":{"mode":"levels","levels":["none","low","medium","high"],"default":"high","budget":False},
 "code-flint-40b":{"mode":"always","budget":True},
 "chat-kimi-linear-48b":{"mode":"none"},
}

# What each image model accepts (from each pack's README and mlx-serve 26.11.4's own UI).
# Exposed as meta.llamaswap.controls; the playground's Images tab builds its panel from it.
#   steps: null = fixed by the model · guidance: CFG range (needs a negative prompt to act)
#   edit: max reference images besides the source · img2img: image + strength variations
_SQ=["1024x1024","1152x896","896x1152","1344x768","768x1344","768x768","512x512"]
MEDIA={
 "image-qwen-turbo":{"kind":"image","steps":None,"fixedSteps":8,"guidance":{"min":1,"max":10,"default":1},"negative":True,"edit":9,"img2img":True,"transparent":True,"sizes":_SQ,"min":256,"max":2048,"align":16},
 "image-minimax-h3":{"kind":"image","steps":None,"fixedSteps":6,"guidance":None,"negative":False,"edit":15,"img2img":False,"sizes":["2048x2048","2688x1536","1536x2688","2304x1792","1792x2304","4096x4096","1024x1024"],"min":16,"max":6272,"align":16},
 "image-z-turbo":{"kind":"image","steps":{"min":1,"max":20,"default":9},"guidance":None,"negative":False,"edit":0,"img2img":False,"sizes":_SQ,"min":256,"max":2048,"align":16},
 "edit-mage-flow":{"kind":"edit","steps":None,"fixedSteps":4,"guidance":None,"negative":False,"edit":3,"editOnly":True,"img2img":False,"sizes":["1024x1024","1152x896","896x1152","768x768"],"min":256,"max":2048,"align":16},
}
import json as _json
def metablock(mid):
    lines=[]
    if mid in THINK: lines.append(f"      thinking: {_json.dumps(THINK[mid])}")
    if mid in MEDIA: lines.append(f"      controls: {_json.dumps(MEDIA[mid])}")
    return "\n    metadata:\n"+"\n".join(lines) if lines else ""

def capblock(mid):
    i,o,t=CAPS[mid]
    b="\n    capabilities:\n      disableAuto: true\n      in: ["+", ".join(i)+"]"
    if o: b+="\n      out: ["+", ".join(o)+"]"
    if t: b+="\n      tools: true"
    return b
def ensure_link(d, src):
    os.makedirs(d, exist_ok=True); l=os.path.join(d, os.path.basename(src))
    if not os.path.islink(l): os.symlink(src, l)
OM=f"{H}/.omlx/bin/omlx serve --headless --no-hf-cache --base-path {I}/omlx-home --host 127.0.0.1 --port ${{PORT}} --paged-ssd-cache-max-size 100GB"
out=[f'''# Managed by Claude Code (generator: ~/inference/gen_config.py). Service: /Library/LaunchDaemons/com.local.llama-swap.plist
# IDs are role-prefixed (chat-, code-, vision-, stt-, tts-, voice-, embed-, image-, edit-, video-, decide-). Old names still work as aliases.
# Default swap group: one big model at a time. "speech": small audio/embedding models that stay up beside it. "decide": one small decision model at a time.
apiKeys:
  - "{key}"
healthCheckTimeout: 900
logLevel: info
startPort: 10001
groups:
  speech:
    swap: false
    exclusive: false
    persistent: true
    members: [{", ".join('"'+t[0]+'"' for t in T if t[3]=="speech" and os.path.isdir(t[4]))}]
  # small decision models: one at a time, beside the chat model; a big model loading clears them
  decide:
    swap: true
    exclusive: false
    persistent: false
    members: [{", ".join('"'+t[0]+'"' for t in T if t[3] in ("jevstyle","w1") and os.path.isdir(t[4]))}]
models:''']
for mid,name,desc,kind,src,real,al in T:
    if not os.path.isdir(src): continue
    real = real or os.path.basename(src)
    al = [a for a in al] + [real]
    if kind in ("omlx","speech"):
        d=f"{I}/models/{real}"; ensure_link(d, src); os.makedirs(f"{I}/cache/{real}", exist_ok=True)
        cmd=f"{OM} --model-dir {d} --paged-ssd-cache-dir {I}/cache/{real}"
    elif kind=="mlxserve":
        d=f"{I}/mlxserve/{real}"; ensure_link(d, src)
        cmd=f"/opt/homebrew/bin/mlx-serve serve --model-dir {d} --host 127.0.0.1 --port ${{PORT}}"
    elif kind=="jevstyle":
        rel={"decide-jev-0.8b":"--release 0.8b-v3 --backend mlx","decide-jev-2b":"--release 2b-v4 --backend torch --device mps"}[mid]
        cmd=f"{I}/jev-venv/bin/jev-style serve {rel} --host 127.0.0.1 --port ${{PORT}}"
    elif kind=="w1":
        cmd=f"{I}/jev-venv/bin/python {src}/structured_server_mps.py --host 127.0.0.1 --port ${{PORT}}"
    elif kind=="jevllama":
        cmd=f"{I}/llama.cpp-jev/build/bin/llama-server --model {src}/JEV-27B-VL-Q8_0.gguf --mmproj {src}/mmproj-BF16.gguf --alias {real} --n-gpu-layers 999 --ctx-size 4096 --flash-attn on --jinja --host 127.0.0.1 --port ${{PORT}}"
    elif kind=="mflux":
        cmd=f"{I}/mflux-venv/bin/python {I}/zimage_server.py ${{PORT}}"
    out.append(f'''  "{mid}":
    name: "{name}"
    description: "{desc}"
    useModelName: "{real}"
    cmd: {cmd}
    proxy: http://127.0.0.1:${{PORT}}
    checkEndpoint: {"/healthz" if kind=="jevstyle" else "/health"}{chr(10)+"    ttl: 600" if kind in SMALL else ""}{ENV if kind=="jevstyle" else ""}{capblock(mid)}{metablock(mid)}
    aliases: [{", ".join('"'+a+'"' for a in al)}]''')
# oMLX only knows a model by its directory name, and llama-swap rewrites the model
# name in JSON bodies but not in query strings or WebSocket URLs (/v1/audio/voices,
# /v1/realtime). Give each oMLX model its llama-swap ID as model_alias so both work.
import json as _json
_ms_path=I+"/omlx-home/model_settings.json"
# oMLX writes this file itself once it has seen a model; on a fresh install start empty.
_ms=_json.load(open(_ms_path)) if os.path.exists(_ms_path) else {"version":"1.0","models":{}}
for mid,name,desc,kind,src,real,al in T:
    if kind in ("omlx","speech") and os.path.isdir(src):
        _ms["models"].setdefault(real or os.path.basename(src), {})["model_alias"]=mid
# per-model oMLX settings that must survive regeneration
# Qwen4: ANE prefill reports "unavailable for this model" in oMLX 0.8.5, so it stays off
# Neural Engine (ANE) prefill: on for every model whose type oMLX allows (qwen3_5 / qwen3_5_moe).
# The owner wants it on for every capable model even where no gain was measured.
_EXTRA={
 "Qwen4-35B-A3B-oQ8e-mtp": {"trust_remote_code": True, "qwen35_ane_prefill_enabled": False},
 "Qwen3.8-27B-oQ8e-fp16-mtp": {"qwen35_ane_prefill_enabled": True},
 "Qwen3.6-35B-A3B-oQ8e-mtp": {"qwen35_ane_prefill_enabled": True},
 "Qwen3.5-122B-A10B-oQ4-mtp": {"qwen35_ane_prefill_enabled": True},
 "Qwen3.8-Flash-Next-oQ4e-fp16-mtp": {"max_context_window": 262144},
}
for _k,_v in _EXTRA.items():
    if _k in _ms["models"] or any(os.path.isdir(t[4]) and os.path.basename(t[4])==_k for t in T):
        _ms["models"].setdefault(_k, {}).update(_v)
os.makedirs(os.path.dirname(_ms_path), exist_ok=True)
_json.dump(_ms,open(_ms_path,"w"),indent=2)
open(I+"/config.yaml","w").write("\n".join(out)+"\n"); os.chmod(I+"/config.yaml",0o600)
print("entries:", sum(1 for t in T if os.path.isdir(t[4])))
