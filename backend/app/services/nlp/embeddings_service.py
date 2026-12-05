import hashlib
import math
import re
from collections import Counter
from typing import Sequence

import httpx

from app.config import get_settings


class EmbeddingsService:
    """Sentence embedding abstraction with API provider support and local semantic vector fallback."""

    LOCAL_DIM = 256

    def __init__(self) -> None:
        self.settings = get_settings()

    @property
    def active_provider(self) -> str:
        if self.settings.EMBEDDING_PROVIDER.lower() == "openai" and self.settings.EMBEDDING_API_KEY:
            return f"openai:{self.settings.EMBEDDING_MODEL}"
        return "local-semantic-ngram-256d"

    def embed_texts(self, texts: Sequence[str]) -> list[list[float]]:
        if not texts:
            return []

        if self.settings.EMBEDDING_PROVIDER.lower() == "openai" and self.settings.EMBEDDING_API_KEY:
            try:
                return self._embed_openai(list(texts))
            except Exception:
                # Graceful fallback to local deterministic embeddings
                pass

        return [self._embed_local(t) for t in texts]

    def _embed_openai(self, texts: list[str]) -> list[list[float]]:
        base_url = self.settings.LLM_BASE_URL.rstrip("/")
        headers = {
            "Authorization": f"Bearer {self.settings.EMBEDDING_API_KEY}",
            "Content-Type": "application/json",
        }
        payload = {
            "model": self.settings.EMBEDDING_MODEL,
            "input": texts,
        }
        with httpx.Client(timeout=12.0) as client:
            resp = client.post(f"{base_url}/embeddings", json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()
            items = sorted(data.get("data", []), key=lambda x: x["index"])
            return [item["embedding"] for item in items]

    def _embed_local(self, text: str) -> list[float]:
        vec = [0.0] * self.LOCAL_DIM
        normalized = re.sub(r"[^a-z0-9\s]", " ", text.lower())
        tokens = [tok for tok in normalized.split() if len(tok) > 1]

        features: list[tuple[str, float]] = []
        for tok, count in Counter(tokens).items():
            features.append((f"w:{tok}", 1.5 * count))
            if len(tok) >= 3:
                for i in range(len(tok) - 2):
                    features.append((f"tri:{tok[i:i+3]}", 0.5))

        for i in range(len(tokens) - 1):
            features.append((f"bg:{tokens[i]}_{tokens[i+1]}", 1.2))

        for feat, weight in features:
            digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
            idx = int.from_bytes(digest[:4], "big") % self.LOCAL_DIM
            sign = 1.0 if (digest[4] & 1) == 0 else -1.0
            vec[idx] += sign * weight

        norm = math.sqrt(sum(v * v for v in vec))
        if norm > 0:
            vec = [v / norm for v in vec]
        return vec

    @staticmethod
    def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
        if not vec_a or not vec_b or len(vec_a) != len(vec_b):
            return 0.0
        dot = sum(a * b for a, b in zip(vec_a, vec_b))
        norm_a = math.sqrt(sum(a * a for a in vec_a))
        norm_b = math.sqrt(sum(b * b for b in vec_b))
        if norm_a == 0.0 or norm_b == 0.0:
            return 0.0
        return max(-1.0, min(1.0, dot / (norm_a * norm_b)))
