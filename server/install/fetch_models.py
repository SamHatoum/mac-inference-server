"""Download the models in server/models.tsv at their pinned revisions.

Usage (on the server): python3 fetch_models.py ../models.tsv [llama-swap-id ...]
Runs huggingface_hub through `uv run`, so nothing is installed globally. Rows whose repo is "-" are
made by other install steps; rows whose destination already exists are skipped.
"""
import os, subprocess, sys

manifest, wanted = sys.argv[1], set(sys.argv[2:])
rows = []
for line in open(manifest):
    if not line.strip() or line.startswith("#"):
        continue
    mid, repo, rev, dest, gb, notes = line.rstrip("\n").split("\t")
    if repo == "-" or (wanted and mid not in wanted):
        continue
    dest = os.path.expanduser(dest)
    if os.path.isdir(dest) and os.listdir(dest):
        print(f"skip {mid}: {dest} exists")
        continue
    rows.append((mid, repo, rev, dest, gb, notes))

extra = []
for mid, repo, rev, dest, gb, notes in rows:
    if mid == "decide-jev-27b-vl":  # only the Q8_0 build, its projector and the llama.cpp patch
        extra = ["JEV-27B-VL-Q8_0.gguf", "mmproj-BF16.gguf", "llama.cpp-jev.patch", "README.md", "LICENSE"]
    else:
        extra = []
    print(f"== {mid}: {repo}@{rev[:10]} (~{gb} GB) -> {dest}", flush=True)
    cmd = ["uv", "run", "--quiet", "--with", "huggingface_hub[hf_xet]", "hf", "download", repo, *extra,
           "--revision", rev, "--local-dir", dest]
    subprocess.run(cmd, check=True)
print("done")
