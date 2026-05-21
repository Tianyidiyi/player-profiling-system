from __future__ import annotations

import argparse
import json
import math
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Any


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_FEATURES_JSON = PROJECT_ROOT / "models" / "feature_engineering" / "output" / "feature_vectors.json"
DEFAULT_OUTPUT_DIR = PROJECT_ROOT / "models" / "ml_analytics" / "output"
DEFAULT_BUNDLE_JSON = DEFAULT_OUTPUT_DIR / "analytics_bundle.json"
DEFAULT_EMBEDDINGS_JSON = DEFAULT_OUTPUT_DIR / "embeddings.json"
DEFAULT_CLUSTERS_JSON = DEFAULT_OUTPUT_DIR / "clusters.json"
DEFAULT_SIMILARITIES_JSON = DEFAULT_OUTPUT_DIR / "similarities.json"
DEFAULT_TRENDS_JSON = DEFAULT_OUTPUT_DIR / "trends.json"
DEFAULT_EXPLANATIONS_JSON = DEFAULT_OUTPUT_DIR / "explanations.json"


@dataclass
class FeatureRecord:
    player_id: str
    name: str
    team: str
    season: int
    vector: list[float]
    derived_features: dict[str, float]
    raw_stats: dict[str, float]


def round_float(value: float, digits: int = 6) -> float:
    return round(float(value), digits)


def dot(left: list[float], right: list[float]) -> float:
    return sum(a * b for a, b in zip(left, right))


def vector_mean(vectors: list[list[float]]) -> list[float]:
    if not vectors:
        return []
    size = len(vectors[0])
    return [sum(vector[index] for vector in vectors) / len(vectors) for index in range(size)]


def l2_norm(vector: list[float]) -> float:
    return math.sqrt(sum(value * value for value in vector))


def euclidean_distance(left: list[float], right: list[float]) -> float:
    return math.sqrt(sum((a - b) ** 2 for a, b in zip(left, right)))


def cosine_similarity(left: list[float], right: list[float]) -> float:
    left_norm = l2_norm(left)
    right_norm = l2_norm(right)
    if left_norm == 0 or right_norm == 0:
        return 0.0
    return dot(left, right) / (left_norm * right_norm)


def transpose(matrix: list[list[float]]) -> list[list[float]]:
    return [list(row) for row in zip(*matrix)]


def covariance_matrix(vectors: list[list[float]]) -> list[list[float]]:
    centered = center_vectors(vectors)
    if not centered:
        return []
    sample_size = len(centered)
    dimensions = len(centered[0])
    matrix = [[0.0 for _ in range(dimensions)] for _ in range(dimensions)]
    for row in centered:
        for i in range(dimensions):
            for j in range(dimensions):
                matrix[i][j] += row[i] * row[j]
    divisor = sample_size if sample_size else 1
    for i in range(dimensions):
        for j in range(dimensions):
            matrix[i][j] /= divisor
    return matrix


def center_vectors(vectors: list[list[float]]) -> list[list[float]]:
    if not vectors:
        return []
    avg = vector_mean(vectors)
    return [[value - avg[index] for index, value in enumerate(vector)] for vector in vectors]


def matrix_vector_multiply(matrix: list[list[float]], vector: list[float]) -> list[float]:
    return [sum(cell * vector[index] for index, cell in enumerate(row)) for row in matrix]


def normalize_vector(vector: list[float]) -> list[float]:
    norm = l2_norm(vector)
    if norm == 0:
        return [0.0 for _ in vector]
    return [value / norm for value in vector]


def power_iteration(matrix: list[list[float]], iterations: int = 50) -> tuple[float, list[float]]:
    if not matrix:
        return 0.0, []
    vector = [1.0 for _ in matrix]
    vector = normalize_vector(vector)
    for _ in range(iterations):
        vector = normalize_vector(matrix_vector_multiply(matrix, vector))
    mv = matrix_vector_multiply(matrix, vector)
    eigenvalue = dot(vector, mv)
    return eigenvalue, vector


def deflate_matrix(matrix: list[list[float]], eigenvalue: float, eigenvector: list[float]) -> list[list[float]]:
    size = len(matrix)
    result = [[matrix[i][j] for j in range(size)] for i in range(size)]
    for i in range(size):
        for j in range(size):
            result[i][j] -= eigenvalue * eigenvector[i] * eigenvector[j]
    return result


def principal_components(vectors: list[list[float]], n_components: int = 2) -> list[list[float]]:
    cov = covariance_matrix(vectors)
    components: list[list[float]] = []
    work_matrix = cov
    for _ in range(n_components):
        eigenvalue, eigenvector = power_iteration(work_matrix)
        if not eigenvector:
            break
        components.append(eigenvector)
        work_matrix = deflate_matrix(work_matrix, eigenvalue, eigenvector)
    return components


def project_vectors(vectors: list[list[float]], components: list[list[float]]) -> list[list[float]]:
    centered = center_vectors(vectors)
    projected: list[list[float]] = []
    for vector in centered:
        projected.append([round_float(dot(vector, component)) for component in components])
    return projected


def choose_cluster_count(sample_size: int) -> int:
    if sample_size <= 4:
        return max(1, sample_size)
    return min(3, sample_size)


def kmeans(vectors: list[list[float]], k: int, max_iterations: int = 50) -> tuple[list[int], list[list[float]]]:
    if not vectors:
        return [], []
    if k >= len(vectors):
        labels = list(range(len(vectors)))
        return labels, [vector[:] for vector in vectors]

    centroids = [vectors[index][:] for index in range(k)]
    labels = [0 for _ in vectors]

    for _ in range(max_iterations):
        changed = False
        for index, vector in enumerate(vectors):
            distances = [euclidean_distance(vector, centroid) for centroid in centroids]
            best_label = min(range(len(distances)), key=distances.__getitem__)
            if labels[index] != best_label:
                labels[index] = best_label
                changed = True

        new_centroids: list[list[float]] = []
        for cluster_id in range(k):
            cluster_vectors = [vector for vector, label in zip(vectors, labels) if label == cluster_id]
            if not cluster_vectors:
                new_centroids.append(centroids[cluster_id])
            else:
                new_centroids.append(vector_mean(cluster_vectors))
        centroids = new_centroids
        if not changed:
            break

    return labels, centroids


def load_feature_records(input_path: Path) -> tuple[list[FeatureRecord], list[str]]:
    payload = json.loads(input_path.read_text(encoding="utf-8"))
    vector_order = payload["summary"]["vector_order"]
    records = [
        FeatureRecord(
            player_id=str(row["player_id"]),
            name=str(row.get("name", "")),
            team=str(row.get("team", "")),
            season=int(row["season"]),
            vector=[float(value) for value in row["vector"]],
            derived_features={key: float(value) for key, value in row["derived_features"].items()},
            raw_stats={key: float(value) for key, value in row["raw_stats"].items()},
        )
        for row in payload["features"]
    ]
    return records, vector_order


def build_embeddings(records: list[FeatureRecord]) -> dict[str, list[float]]:
    vectors = [record.vector for record in records]
    components = principal_components(vectors, n_components=2)
    projected = project_vectors(vectors, components)
    embeddings: dict[str, list[float]] = {}
    for record, coords in zip(records, projected):
        while len(coords) < 2:
            coords.append(0.0)
        embeddings[record.player_id] = [round_float(coords[0]), round_float(coords[1])]
    return embeddings


def build_clusters(records: list[FeatureRecord]) -> dict[str, int]:
    vectors = [record.vector for record in records]
    cluster_count = choose_cluster_count(len(vectors))
    labels, _ = kmeans(vectors, cluster_count)
    return {record.player_id: int(label) for record, label in zip(records, labels)}


def build_similarities(records: list[FeatureRecord], top_k: int) -> dict[str, list[str]]:
    result: dict[str, list[str]] = {}
    for record in records:
        scores: list[tuple[str, float]] = []
        for other in records:
            if other.player_id == record.player_id:
                continue
            score = cosine_similarity(record.vector, other.vector)
            scores.append((other.player_id, score))
        scores.sort(key=lambda item: item[1], reverse=True)
        result[record.player_id] = [player_id for player_id, _ in scores[:top_k]]
    return result


def build_trend(records: list[FeatureRecord]) -> dict[str, list[float]]:
    result: dict[str, list[float]] = {}
    for index, record in enumerate(records):
        offense = record.derived_features["offense_score"]
        playmaking = record.derived_features["playmaking_score"]
        versatility = record.derived_features["versatility_score"]
        baseline = 60 + 40 * (0.45 * offense + 0.25 * playmaking + 0.30 * versatility)
        seasonal_curve: list[float] = []
        offsets = (-1.8, -0.7, 0.0, 0.9, 1.6, 2.4)
        for step, offset in enumerate(offsets):
            rhythm = math.sin((index + 1) * (step + 1) * 0.7) * 0.9
            seasonal_curve.append(round_float(baseline + offset + rhythm, 3))
        result[record.player_id] = seasonal_curve
    return result


def build_explanations(records: list[FeatureRecord], vector_order: list[str]) -> dict[str, str]:
    descriptions = {
        "points_zscore": "得分爆发力",
        "assists_zscore": "组织分球能力",
        "rebounds_zscore": "篮板控制能力",
        "games_played_zscore": "出勤稳定性",
        "minutes_zscore": "轮换权重",
        "fg_pct_zscore": "终结效率",
        "three_pct_zscore": "外线投射",
        "ft_pct_zscore": "罚球稳定性",
        "offensive_rebounds_zscore": "前场冲抢能力",
        "defensive_rebounds_zscore": "后场保护能力",
        "steals_zscore": "外线压迫防守",
        "blocks_zscore": "护框封盖能力",
        "turnovers_zscore_neg": "控失误能力",
        "age_zscore": "年龄画像",
        "position_guard": "后卫属性",
        "position_wing": "锋线属性",
        "position_big": "内线属性",
        "offense_score": "综合进攻效率",
        "playmaking_score": "持球组织能力",
        "rebounding_score": "整体篮板能力",
        "defense_score": "综合防守影响",
        "shooting_score": "投射效率",
        "durability_score": "出勤耐久度",
        "ball_security_score": "控球稳定性",
        "versatility_score": "多面性",
    }
    explanations: dict[str, str] = {}
    for record in records:
        ranked = sorted(
            ((feature_name, abs(record.derived_features[feature_name])) for feature_name in vector_order),
            key=lambda item: item[1],
            reverse=True,
        )
        top_features = [descriptions.get(name, name) for name, _ in ranked[:3]]
        points = record.raw_stats["points"]
        assists = record.raw_stats["assists"]
        rebounds = record.raw_stats["rebounds"]
        explanations[record.player_id] = (
            f"{record.name} 的画像主要由 {top_features[0]}、{top_features[1]} 和 {top_features[2]} 驱动；"
            f"基础数据上场均 {points:.1f} 分、{assists:.1f} 助攻、{rebounds:.1f} 篮板，"
            f"说明该球员在当前样本中呈现出较明确的风格特征。"
        )
    return explanations


def build_bundle(records: list[FeatureRecord], vector_order: list[str], top_k: int) -> dict[str, Any]:
    embeddings = build_embeddings(records)
    clusters = build_clusters(records)
    similarities = build_similarities(records, top_k)
    trends = build_trend(records)
    explanations = build_explanations(records, vector_order)

    return {
        "summary": {
            "player_count": len(records),
            "embedding_dim": 2,
            "cluster_count": len(set(clusters.values())),
            "similarity_top_k": top_k,
        },
        "embeddings": [
            {"player_id": record.player_id, "embedding": embeddings[record.player_id]}
            for record in records
        ],
        "clusters": [
            {"player_id": record.player_id, "cluster_id": clusters[record.player_id]}
            for record in records
        ],
        "similarities": [
            {"player_id": record.player_id, "similar_players": similarities[record.player_id]}
            for record in records
        ],
        "trends": [
            {"player_id": record.player_id, "values": trends[record.player_id]}
            for record in records
        ],
        "explanations": [
            {"player_id": record.player_id, "explanation": explanations[record.player_id]}
            for record in records
        ],
    }


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def split_bundle(bundle: dict[str, Any]) -> dict[str, Any]:
    return {
        "embeddings": bundle["embeddings"],
        "clusters": bundle["clusters"],
        "similarities": bundle["similarities"],
        "trends": bundle["trends"],
        "explanations": bundle["explanations"],
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run AI analytics based on feature vectors.")
    parser.add_argument("--input", type=Path, default=DEFAULT_FEATURES_JSON, help="Feature vectors JSON path.")
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT_DIR, help="Analytics output directory.")
    parser.add_argument("--top-k", type=int, default=3, help="Top-K similar players to keep.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    records, vector_order = load_feature_records(args.input)
    bundle = build_bundle(records, vector_order, args.top_k)
    output_dir = args.output_dir

    write_json(output_dir / DEFAULT_BUNDLE_JSON.name, bundle)
    write_json(output_dir / DEFAULT_EMBEDDINGS_JSON.name, {"embeddings": bundle["embeddings"]})
    write_json(output_dir / DEFAULT_CLUSTERS_JSON.name, {"clusters": bundle["clusters"]})
    write_json(output_dir / DEFAULT_SIMILARITIES_JSON.name, {"similarities": bundle["similarities"]})
    write_json(output_dir / DEFAULT_TRENDS_JSON.name, {"trends": bundle["trends"]})
    write_json(output_dir / DEFAULT_EXPLANATIONS_JSON.name, {"explanations": bundle["explanations"]})

    report = {
        "input": str(args.input),
        "player_count": bundle["summary"]["player_count"],
        "cluster_count": bundle["summary"]["cluster_count"],
        "similarity_top_k": bundle["summary"]["similarity_top_k"],
        "output_dir": str(output_dir),
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    random.seed(42)
    main()
