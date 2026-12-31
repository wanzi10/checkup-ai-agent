"""Persistent semantic retrieval with Ollama embeddings, Qdrant and rank fusion.

Only the currently supplied version/content IDs are searched. No user session or
private order information belongs in this shared knowledge collection.
"""
import asyncio
import hashlib
import ipaddress
import json
import logging
import math
import os
import threading
import uuid
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import httpx

log = logging.getLogger(__name__)
_LOCK = threading.Lock()  # local Qdrant directory cannot be opened twice
_BATCH = 24
_RRF_K = 60
_DIMENSIONS = 512
_FAST_MODELS = {}
_FAST_DEFAULT = "BAAI/bge-small-zh-v1.5"


def _chunks(docs):
    records = {}
    for doc in docs:
        title, body = str(doc["title"]), str(doc["body"])
        version = doc.get("version_no", 1)
        for offset in range(0, len(body), 220):
            chunk = body[max(0, offset - 30):offset + 220]
            if not chunk.strip():
                continue
            item = {"title": title, "version": version, "text": chunk}
            encoded = json.dumps([title, version, offset, chunk], ensure_ascii=False,
                                 separators=(",", ":"))
            point_id = str(uuid.uuid5(uuid.NAMESPACE_URL, encoded))
            records[point_id] = item
    return records


def _key(item):
    return (item["title"], item["version"], item["text"])


def _embedding_endpoint(chat_url, embedding_url):
    if embedding_url:
        return embedding_url
    parsed = urlsplit(chat_url)
    # Only derive an Ollama endpoint when the chat URL uses the known native API layout.
    host = parsed.hostname or ""
    local = host in {"localhost", "ollama", "model", "host.docker.internal"}
    try:
        address = ipaddress.ip_address(host)
        local = local or address.is_loopback or address.is_private
    except ValueError:
        pass
    if not local or not parsed.path.endswith("/v1/chat/completions"):
        raise ValueError("explicit embedding endpoint required")
    prefix = parsed.path[:-len("/v1/chat/completions")]
    return urlunsplit((parsed.scheme, parsed.netloc, prefix + "/api/embed", "", ""))


def _embed(client, url, model, texts):
    payload = {"model": model, "input": texts, "dimensions": _DIMENSIONS}
    response = client.post(url, json=payload)
    response.raise_for_status()
    vectors = response.json()["embeddings"]
    if len(vectors) != len(texts) or not vectors:
        raise ValueError("embedding response count mismatch")
    output = []
    for vector in vectors:
        if (not isinstance(vector, list) or not vector
                or any(not isinstance(x, (int, float)) or not math.isfinite(x) for x in vector)):
            raise ValueError("invalid embedding coordinates")
        norm = math.sqrt(sum(x*x for x in vector))
        if not norm:
            raise ValueError("zero embedding")
        output.append([float(x)/norm for x in vector])
    if len({len(v) for v in output}) != 1:
        raise ValueError("inconsistent embedding dimensions")
    return output


def _fastembed(state_dir, model_name, texts, *, query):
    from fastembed import TextEmbedding
    key = (str(Path(state_dir).resolve()), model_name)
    if key not in _FAST_MODELS:
        cache = Path(state_dir) / "embedding-models"
        cache.mkdir(parents=True, exist_ok=True)
        options = {"local_files_only": os.getenv("CHECKUP_EMBEDDING_LOCAL_ONLY", "0") == "1"}
        pinned = cache / "pinned-bge-small-zh-v1.5"
        required = ("config.json", "tokenizer.json", "special_tokens_map.json",
                    "tokenizer_config.json", "vocab.txt", "ort_config.json", "model_optimized.onnx")
        if model_name == _FAST_DEFAULT and all((pinned / f).is_file() for f in required):
            # Official Qdrant model revision 46fbe35fd4374a00fee7de77dfddaeb6dd6a2c59.
            digest = hashlib.sha256()
            with (pinned / "model_optimized.onnx").open("rb") as model_file:
                for chunk in iter(lambda: model_file.read(1024*1024), b""):
                    digest.update(chunk)
            if digest.hexdigest() == "1294ea4b6331115a353d81f96b85e8c8d7fdcc284453d5b2fab5b016230aad38":
                options.update(specific_model_path=str(pinned), local_files_only=True)
        _FAST_MODELS[key] = TextEmbedding(model_name=model_name, cache_dir=str(cache), threads=2,
                                         **options)
    model = _FAST_MODELS[key]
    raw = list(model.query_embed(texts) if query else model.passage_embed(texts))
    vectors = [[float(x) for x in v] for v in raw]
    if len(vectors) != len(texts) or not vectors:
        raise ValueError("fastembed response count mismatch")
    output = []
    for vector in vectors:
        if not vector or any(not math.isfinite(x) for x in vector):
            raise ValueError("invalid FastEmbed coordinates")
        norm = math.sqrt(sum(x*x for x in vector))
        if not norm:
            raise ValueError("zero embedding")
        output.append([x/norm for x in vector])
    return output


def _dense(question, docs, state_dir, chat_url, embedding_url, embedding_model, provider):
    from qdrant_client import QdrantClient, models

    records = _chunks(docs)
    if not records:
        return []
    url = _embedding_endpoint(chat_url, embedding_url) if provider == "ollama" else "local-fastembed"
    # Different providers/endpoints/models/dimensions use different collections. No mixing.
    ident = hashlib.sha256(json.dumps([provider, url, embedding_model, _DIMENSIONS]).encode()).hexdigest()[:18]
    collection = "checkup_kb_" + ident
    server = os.getenv("CHECKUP_VECTOR_URL")
    with _LOCK, httpx.Client(timeout=httpx.Timeout(35, connect=4), trust_env=False) as http:
        # Embed query first; then initialize/index only missing content-addressed points.
        if provider == "fastembed":
            query = _fastembed(state_dir, embedding_model, [question], query=True)[0]
        elif provider == "ollama":
            query = _embed(http, url, embedding_model,
                           ["Instruct: Given a health check appointment service question, retrieve relevant passages that answer it.\nQuery: " + question])[0]
        else:
            raise ValueError("unsupported embedding provider")
        if server:
            db = QdrantClient(url=server, timeout=10)
        else:
            path = Path(state_dir) / "qdrant"
            path.mkdir(parents=True, exist_ok=True)
            db = QdrantClient(path=str(path))
        try:
            if not db.collection_exists(collection):
                db.create_collection(collection_name=collection,
                                     vectors_config=models.VectorParams(
                                         size=len(query), distance=models.Distance.COSINE))
            ids = list(records)
            for start in range(0, len(ids), _BATCH):
                batch_ids = ids[start:start+_BATCH]
                known = {str(p.id) for p in db.retrieve(collection, ids=batch_ids,
                                                        with_payload=False, with_vectors=False)}
                missing = [i for i in batch_ids if i not in known]
                if not missing:
                    continue
                texts = [records[i]["title"] + "\n" + records[i]["text"] for i in missing]
                vectors = (_fastembed(state_dir, embedding_model, texts, query=False) if provider == "fastembed" else _embed(http, url, embedding_model, texts))
                if any(len(v) != len(query) for v in vectors):
                    raise ValueError("embedding dimension mismatch")
                points = [models.PointStruct(id=i, vector=v, payload=records[i])
                          for i, v in zip(missing, vectors)]
                db.upsert(collection_name=collection, points=points, wait=True)
            result = db.query_points(collection_name=collection, query=query,
                query_filter=models.Filter(must=[models.HasIdCondition(has_id=ids)]),
                limit=min(8, len(ids)), with_payload=False, with_vectors=False)
            # Source text is resolved against the current corpus, never from an old payload.
            return [(records[str(hit.id)], float(hit.score)) for hit in result.points
                    if str(hit.id) in records]
        finally:
            db.close()


def _fuse(sparse, dense, dense_threshold, dense_only_threshold):
    # With no lexical evidence, require stronger semantic relevance. Do not automatically
    # cite every nearest vector. Thresholds are tunable and should be measured on eval data.
    candidates = {}
    scores = {}
    sparse_keys = {_key(item) for item in sparse}
    for rank, item in enumerate(sparse, 1):
        key = _key(item)
        candidates[key] = item
        scores[key] = scores.get(key, 0) + 1 / (_RRF_K + rank)
    # For a semantic-only question, keep only candidates close to the best match.
    # This avoids adding marginally relevant passages simply because a corpus is small.
    semantic_cutoff = dense_only_threshold
    if not sparse and dense:
        semantic_cutoff = max(semantic_cutoff, max(score for _, score in dense) - .06)
    accepted = [(item, similarity) for item, similarity in dense
                if similarity >= (dense_threshold if _key(item) in sparse_keys else semantic_cutoff)]
    for rank, (item, similarity) in enumerate(accepted, 1):
        key = _key(item)
        candidates[key] = item
        scores[key] = scores.get(key, 0) + 1 / (_RRF_K + rank)
    ordered = sorted(scores, key=lambda k: (-scores[k], k[0], str(k[1]), k[2]))
    return [candidates[k] for k in ordered[:3]], accepted


async def hybrid_search(question, docs, sparse_rank, *, state_dir, chat_url,
                        embedding_url=None, embedding_model="qwen3-embedding:0.6b"):
    """Return (sources, metadata); sparse retrieval is always a safe fallback.

    CHECKUP_VECTOR_URL selects optional Qdrant server; otherwise uses local persistent
    state_dir/qdrant. Optional CHECKUP_DENSE_THRESHOLD / CHECKUP_DENSE_ONLY_THRESHOLD
    tune cosine cutoffs. Errors never fabricate vector results.
    """
    sparse = sparse_rank(question, docs)
    provider = os.getenv("CHECKUP_EMBEDDING_PROVIDER", "ollama").lower().strip()
    if provider == "fastembed":
        embedding_model = os.getenv("CHECKUP_FASTEMBED_MODEL", _FAST_DEFAULT)
    base = {"embedding_model": embedding_model, "embedding_provider": provider, "vector_used": False,
            "dense_hits": 0, "sparse_hits": len(sparse)}
    if not docs:
        return [], {**base, "retrieval_mode": "no_match"}
    try:
        threshold = float(os.getenv("CHECKUP_DENSE_THRESHOLD", "0.48" if provider == "fastembed" else "0.52"))
        dense_only = float(os.getenv("CHECKUP_DENSE_ONLY_THRESHOLD", "0.50" if provider == "fastembed" else "0.64"))
        if not -1 <= threshold <= dense_only <= 1:
            raise ValueError("invalid cosine thresholds")
        dense = await asyncio.to_thread(_dense, question, docs, state_dir,
                                        chat_url, embedding_url, embedding_model, provider)
        sources, accepted = _fuse(sparse, dense, threshold, dense_only)
        mode = "hybrid" if sparse and accepted else "dense" if accepted else "sparse_only" if sparse else "no_match"
        return sources, {**base, "retrieval_mode": mode, "vector_used": True,
                         "dense_hits": len(accepted),
                         "vector_store": "qdrant-server" if os.getenv("CHECKUP_VECTOR_URL") else "qdrant-local"}
    except Exception as exc:
        # Exception type only: avoid leaking endpoint credentials, context or source data.
        log.warning("semantic retrieval unavailable: %s", type(exc).__name__)
        return sparse, {**base, "retrieval_mode": "sparse_fallback",
                        "retrieval_error": type(exc).__name__}

