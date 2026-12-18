"""Company knowledge base: markdown files under knowledge/<namespace>/, indexed into the database.

Retrieval here is keyword ranking (BM25-style) done in Python, which is fine for hundreds of
documents and works on SQLite and Postgres alike. The planned upgrade is Postgres full-text
plus pgvector embeddings from a self-hosted embedding model (see docs/12).
"""

from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from .db import KnowledgeDoc

_WORD = re.compile(r"[a-z0-9]+")
_STOP = set("a an and are as at be by for from has have how i in is it of on or that the this to was what when where which who why will with you your".split())


def tokens(text: str) -> list[str]:
    return [w for w in _WORD.findall(text.lower()) if w not in _STOP and len(w) > 1]


async def index_directory(session: AsyncSession, root: Path) -> int:
    """(Re)load every markdown file. Returns the number of documents indexed."""
    await session.execute(delete(KnowledgeDoc))
    count = 0
    for path in sorted(root.glob("**/*.md")):
        rel = path.relative_to(root).as_posix()
        if rel.lower() == "readme.md":
            continue
        text = path.read_text(encoding="utf-8")
        title_match = re.search(r"^#\s+(.+)$", text, re.M)
        namespace = rel.split("/")[0] if "/" in rel else "company"
        session.add(KnowledgeDoc(path=rel, namespace=namespace, title=title_match.group(1).strip() if title_match else rel, content=text))
        count += 1
    await session.flush()
    return count


@dataclass
class Hit:
    path: str
    title: str
    section: str
    excerpt: str
    score: float


def _chunks(doc: KnowledgeDoc) -> list[tuple[str, str]]:
    parts = re.split(r"(?m)^(?=#{1,3}\s)", doc.content)
    out = []
    for p in parts:
        p = p.strip()
        if not p:
            continue
        heading = p.splitlines()[0].lstrip("# ").strip() if p.startswith("#") else doc.title
        out.append((heading, p))
    return out or [(doc.title, doc.content)]


def allowed(namespace: str, allowed_namespaces: list[str]) -> bool:
    return "*" in allowed_namespaces or namespace in allowed_namespaces


async def search(session: AsyncSession, query: str, namespaces: list[str], limit: int = 5) -> list[Hit]:
    docs = (await session.execute(select(KnowledgeDoc))).scalars().all()
    docs = [d for d in docs if allowed(d.namespace, namespaces)]
    chunks = [(d, h, c) for d in docs for h, c in _chunks(d)]
    if not chunks:
        return []
    q = tokens(query)
    if not q:
        return []
    tf = [Counter(tokens(h + " " + h + " " + c)) for _, h, c in chunks]
    n = len(chunks)
    avg_len = sum(sum(t.values()) for t in tf) / n
    hits: list[Hit] = []
    for (doc, heading, content), counts in zip(chunks, tf):
        length = sum(counts.values()) or 1
        score = 0.0
        for term in set(q):
            df = sum(1 for t in tf if term in t)
            if not df or term not in counts:
                continue
            idf = math.log(1 + (n - df + 0.5) / (df + 0.5))
            f = counts[term]
            score += idf * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * length / avg_len))
        if score > 0:
            hits.append(Hit(doc.path, doc.title, heading, content[:1200], score))
    hits.sort(key=lambda h: h.score, reverse=True)
    return hits[:limit]
