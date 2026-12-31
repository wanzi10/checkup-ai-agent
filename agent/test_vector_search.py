"""Isolated vector retrieval tests; mock Ollama HTTP, actual local Qdrant."""
import asyncio
import os
import tempfile
import unittest
from unittest.mock import patch

import httpx
from vector_search import hybrid_search, _chunks, _fuse


def sparse_none(q, docs):
    return []


def fake_embedding(text):
    if "取消" in text or "撤销" in text:
        return [1.0, 0.0, 0.0]
    if "排班" in text:
        return [0.0, 1.0, 0.0]
    return [0.0, 0.0, 1.0]


class VectorSearchTest(unittest.TestCase):
    def test_fusion_and_irrelevant(self):
        a = {"title": "A", "version": 1, "text": "x"}
        b = {"title": "B", "version": 1, "text": "y"}
        result, accepted = _fuse([a], [(b,.93),(a,.83)],.52,.64)
        self.assertEqual([a,b], result)
        self.assertEqual(len(accepted),2)
        self.assertEqual(_fuse([],[(a,.3)],.52,.64)[0],[])

    def test_persistent_semantics_and_version_filter(self):
        docs = [{"title":"取消规则","body":"取消预约请到个人中心。","version_no":1},
                {"title":"排班规则","body":"排班每天更新。","version_no":1}]
        calls=[]
        def post(client, url, json):
            calls.append(json["input"])
            return httpx.Response(200, request=httpx.Request("POST", url),
                json={"embeddings":[fake_embedding(t) for t in json["input"]]})
        with tempfile.TemporaryDirectory() as path, patch.object(httpx.Client, "post", post), patch.dict(os.environ, {"CHECKUP_VECTOR_URL":"","CHECKUP_EMBEDDING_PROVIDER":"ollama"}):
            async def search(q,d):
                return await hybrid_search(q,d,sparse_none,state_dir=path,
                   chat_url="http://localhost/v1/chat/completions")
            sources, meta=asyncio.run(search("撤销",docs))
            self.assertTrue(meta["vector_used"],meta)
            self.assertEqual(meta["retrieval_mode"],"dense")
            self.assertEqual(sources[0]["title"],"取消规则")
            first=len(calls)
            asyncio.run(search("撤销",docs))
            self.assertEqual(len(calls),first+1)  # reopen persisted index; query only
            updated=[{"title":"取消规则","body":"取消预约须在前一天。","version_no":2},docs[1]]
            sources,_=asyncio.run(search("撤销",updated))
            self.assertEqual(sources[0]["version"],2)
            self.assertNotIn("个人中心",sources[0]["text"])
            sources,_=asyncio.run(search("滑雪",updated))
            self.assertEqual(sources,[])
            sources,_=asyncio.run(search("撤销",[docs[1]]))
            self.assertEqual(sources,[])  # deleted current doc never leaks stale index

    def test_fastembed_provider_separates_query_and_passage(self):
        docs = [{"title":"取消规则","body":"取消预约到个人中心。"}]
        calls = []
        def fake_local(state, model, texts, *, query):
            calls.append((model, query))
            return [fake_embedding(t) for t in texts]
        with tempfile.TemporaryDirectory() as path, patch("vector_search._fastembed", fake_local), patch.dict(os.environ, {"CHECKUP_VECTOR_URL":"", "CHECKUP_EMBEDDING_PROVIDER":"fastembed","CHECKUP_FASTEMBED_MODEL":"BAAI/bge-small-zh-v1.5"}):
            sources, meta = asyncio.run(hybrid_search("撤销", docs, sparse_none, state_dir=path,
                chat_url="https://not-an-embedding-provider.example/v1/chat/completions"))
        self.assertEqual(calls, [("BAAI/bge-small-zh-v1.5",True),("BAAI/bge-small-zh-v1.5",False)])
        self.assertEqual(sources[0]["title"], "取消规则")
        self.assertEqual(meta["embedding_provider"], "fastembed")
        self.assertTrue(meta["vector_used"])

    def test_failure_reports_sparse_fallback(self):
        item={"title":"取消规则","version":1,"text":"取消预约"}
        def fail(*a,**kw): raise httpx.ConnectError("unavailable")
        with tempfile.TemporaryDirectory() as path, patch.object(httpx.Client,"post",fail), patch.dict(os.environ, {"CHECKUP_EMBEDDING_PROVIDER":"ollama"}):
            sources,meta=asyncio.run(hybrid_search("取消",[{"title":"取消规则","body":"取消预约"}],
                    lambda q,d:[item],state_dir=path,chat_url="http://localhost/v1/chat/completions"))
        self.assertEqual(sources,[item])
        self.assertFalse(meta["vector_used"])
        self.assertEqual(meta["retrieval_mode"],"sparse_fallback")


if __name__ == "__main__":
    unittest.main()

