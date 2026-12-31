"""Cache the exact public BGE model used by the demo; no weights are committed."""
import argparse
import hashlib
import os
from pathlib import Path

REPO = "Qdrant/bge-small-zh-v1.5"
REVISION = "46fbe35fd4374a00fee7de77dfddaeb6dd6a2c59"
SHA256 = "1294ea4b6331115a353d81f96b85e8c8d7fdcc284453d5b2fab5b016230aad38"
FILES = ["config.json", "tokenizer.json", "special_tokens_map.json",
         "tokenizer_config.json", "vocab.txt", "ort_config.json", "model_optimized.onnx"]

def verified(path):
    if not all((path / name).is_file() for name in FILES):
        return False
    h = hashlib.sha256()
    with (path / "model_optimized.onnx").open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest() == SHA256

def main():
    p = argparse.ArgumentParser()
    p.add_argument("--state-dir", default=os.getenv("AGENT_STATE", ".runtime/agent"))
    args = p.parse_args()
    target = Path(args.state_dir) / "embedding-models" / "pinned-bge-small-zh-v1.5"
    if not verified(target):
        from huggingface_hub import snapshot_download
        snapshot_download(repo_id=REPO, revision=REVISION, local_dir=target,
                          allow_patterns=FILES)
    if not verified(target):
        raise SystemExit("Embedding model incomplete or SHA256 mismatch; do not use this cache.")
    print(f"Verified {REPO} ({REVISION}) with SHA256 {SHA256}")

if __name__ == "__main__":
    main()

