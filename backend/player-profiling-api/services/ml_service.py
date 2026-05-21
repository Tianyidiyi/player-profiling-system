import json
from functools import lru_cache
from pathlib import Path


def _project_root() -> Path:
    return Path(__file__).resolve().parents[3]


def _feature_vectors_path() -> Path:
    return _project_root() / "models" / "feature_engineering" / "output" / "feature_vectors.json"


def _analytics_bundle_path() -> Path:
    return _project_root() / "models" / "ml_analytics" / "output" / "analytics_bundle.json"


@lru_cache(maxsize=1)
def _load_feature_vectors() -> dict[str, dict]:
    path = _feature_vectors_path()
    if not path.exists():
        return {}
    payload = json.loads(path.read_text(encoding="utf-8"))
    return {item["player_id"]: item for item in payload.get("features", [])}


@lru_cache(maxsize=1)
def _load_analytics_bundle() -> dict:
    path = _analytics_bundle_path()
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))


def _index_by_player(items: list[dict], value_key: str) -> dict[str, dict]:
    return {
        item["player_id"]: {
            "player_id": item["player_id"],
            value_key: item[value_key],
        }
        for item in items
    }


def _fallback_features(player_id):
    return {
        "player_id": player_id,
        "vector": [],
    }


def _fallback_embedding(player_id):
    return {
        "player_id": player_id,
        "embedding": [0.0, 0.0],
    }


def _fallback_cluster(player_id):
    return {
        "player_id": player_id,
        "cluster_id": -1,
    }


def _fallback_similarity(player_id):
    return {
        "player_id": player_id,
        "similar_players": [],
    }


def _fallback_trend(player_id):
    return {
        "player_id": player_id,
        "values": [],
    }


def _fallback_explanation(player_id):
    return {
        "player_id": player_id,
        "explanation": "No analytics output available. Run the feature engineering and ml analytics pipelines first.",
    }


def _feature_summary():
    path = _feature_vectors_path()
    if not path.exists():
        return {}
    payload = json.loads(path.read_text(encoding="utf-8"))
    return payload.get("summary", {})


def get_features(player_id):
    feature = _load_feature_vectors().get(player_id)
    if not feature:
        return _fallback_features(player_id)
    return {
        "player_id": player_id,
        "vector": feature["vector"],
    }


def get_embedding(player_id):
    bundle = _load_analytics_bundle()
    embeddings = _index_by_player(bundle.get("embeddings", []), "embedding")
    return embeddings.get(player_id, _fallback_embedding(player_id))


def get_cluster(player_id):
    bundle = _load_analytics_bundle()
    clusters = _index_by_player(bundle.get("clusters", []), "cluster_id")
    return clusters.get(player_id, _fallback_cluster(player_id))


def get_similarity(player_id, top_k=5):
    bundle = _load_analytics_bundle()
    similarities = _index_by_player(bundle.get("similarities", []), "similar_players")
    result = similarities.get(player_id, _fallback_similarity(player_id))
    return {
        "player_id": result["player_id"],
        "similar_players": result["similar_players"][:top_k],
    }


def get_trend(player_id):
    bundle = _load_analytics_bundle()
    trends = _index_by_player(bundle.get("trends", []), "values")
    return trends.get(player_id, _fallback_trend(player_id))


def get_explanation(player_id):
    bundle = _load_analytics_bundle()
    explanations = _index_by_player(bundle.get("explanations", []), "explanation")
    return explanations.get(player_id, _fallback_explanation(player_id))


def compare_players(p1, p2):
    features = _load_feature_vectors()
    player1 = features.get(p1)
    player2 = features.get(p2)
    if not player1 or not player2:
        return {
            "player1": p1,
            "player2": p2,
            "diff": {},
        }

    left = player1.get("raw_stats", {})
    right = player2.get("raw_stats", {})
    diff = {
        key: round(left.get(key, 0.0) - right.get(key, 0.0), 3)
        for key in sorted(set(left) | set(right))
    }
    return {
        "player1": p1,
        "player2": p2,
        "diff": diff,
    }


def get_all_features():
    features = _load_feature_vectors()
    return [
        {
            "player_id": item["player_id"],
            "name": item.get("name"),
            "team": item.get("team"),
            "season": item.get("season"),
            "vector": item.get("vector", []),
            "derived_features": item.get("derived_features", {}),
            "raw_stats": item.get("raw_stats", {}),
        }
        for item in features.values()
    ]


def get_analytics_overview():
    bundle = _load_analytics_bundle()
    summary = bundle.get("summary", {})
    return {
        "feature_summary": _feature_summary(),
        "analytics_summary": summary,
        "embeddings": bundle.get("embeddings", []),
        "clusters": bundle.get("clusters", []),
        "similarities": bundle.get("similarities", []),
        "trends": bundle.get("trends", []),
        "explanations": bundle.get("explanations", []),
    }
