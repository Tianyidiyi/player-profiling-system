from __future__ import annotations

import argparse
import csv
import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_PLAYERS_JSON = PROJECT_ROOT / "data" / "processed" / "players.json"
DEFAULT_PLAYERS_CSV = PROJECT_ROOT / "data" / "processed" / "players.csv"
DEFAULT_OUTPUT_DIR = PROJECT_ROOT / "models" / "feature_engineering" / "output"
DEFAULT_FEATURES_JSON = DEFAULT_OUTPUT_DIR / "feature_vectors.json"
DEFAULT_FEATURES_CSV = DEFAULT_OUTPUT_DIR / "feature_vectors.csv"
DEFAULT_METADATA_JSON = DEFAULT_OUTPUT_DIR / "feature_metadata.json"
BASE_STATS = ("points", "assists", "rebounds")
EXTENDED_NUMERIC_STATS = (
    "games_played",
    "minutes",
    "fg_pct",
    "three_pct",
    "ft_pct",
    "offensive_rebounds",
    "defensive_rebounds",
    "steals",
    "blocks",
    "turnovers",
    "age",
)
ALL_NUMERIC_STATS = BASE_STATS + EXTENDED_NUMERIC_STATS
POSITION_BUCKETS = ("guard", "wing", "big")
VECTOR_ORDER = (
    "points_zscore",
    "assists_zscore",
    "rebounds_zscore",
    "games_played_zscore",
    "minutes_zscore",
    "fg_pct_zscore",
    "three_pct_zscore",
    "ft_pct_zscore",
    "offensive_rebounds_zscore",
    "defensive_rebounds_zscore",
    "steals_zscore",
    "blocks_zscore",
    "turnovers_zscore_neg",
    "age_zscore",
    "position_guard",
    "position_wing",
    "position_big",
    "offense_score",
    "playmaking_score",
    "rebounding_score",
    "defense_score",
    "shooting_score",
    "durability_score",
    "ball_security_score",
    "versatility_score",
)


@dataclass
class PlayerRecord:
    player_id: str
    name: str
    team: str
    season: int
    position: str
    raw_stats: dict[str, float]


@dataclass
class FeatureSummary:
    player_count: int
    vector_size: int
    seasons: list[int]
    stats_mean: dict[str, float]
    stats_std: dict[str, float]
    stats_min: dict[str, float]
    stats_max: dict[str, float]
    vector_order: list[str]


def load_players(input_path: Path) -> list[PlayerRecord]:
    if input_path.suffix.lower() == ".csv":
        return load_players_from_csv(input_path)
    return load_players_from_json(input_path)


def load_players_from_json(input_path: Path) -> list[PlayerRecord]:
    payload = json.loads(input_path.read_text(encoding="utf-8"))
    rows = payload["players"] if isinstance(payload, dict) else payload
    players: list[PlayerRecord] = []
    for row in rows:
        raw_stats = {
            "points": float(row["stats"]["points"]),
            "assists": float(row["stats"]["assists"]),
            "rebounds": float(row["stats"]["rebounds"]),
        }
        for stat in EXTENDED_NUMERIC_STATS:
            raw_stats[stat] = float(row.get(stat, 0.0))
        players.append(
            PlayerRecord(
                player_id=str(row["player_id"]),
                name=str(row.get("name", "")),
                team=str(row.get("team", "")),
                season=int(row["season"]),
                position=str(row.get("position", "Unknown")),
                raw_stats=raw_stats,
            )
        )
    return players


def load_players_from_csv(input_path: Path) -> list[PlayerRecord]:
    players: list[PlayerRecord] = []
    with input_path.open("r", encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        for row in reader:
            raw_stats = {stat: float(row[stat]) for stat in ALL_NUMERIC_STATS}
            players.append(
                PlayerRecord(
                    player_id=str(row["player_id"]),
                    name=str(row.get("name", "")),
                    team=str(row.get("team", "")),
                    season=int(row["season"]),
                    position=str(row.get("position", "Unknown")),
                    raw_stats=raw_stats,
                )
            )
    return players


def round_float(value: float, digits: int = 6) -> float:
    return round(float(value), digits)


def mean(values: list[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def std(values: list[float], avg: float) -> float:
    if not values:
        return 0.0
    variance = sum((value - avg) ** 2 for value in values) / len(values)
    return math.sqrt(variance)


def min_max(values: list[float]) -> tuple[float, float]:
    if not values:
        return 0.0, 0.0
    return min(values), max(values)


def normalize_stat(value: float, avg: float, deviation: float) -> float:
    if deviation == 0:
        return 0.0
    return (value - avg) / deviation


def normalize_min_max(value: float, lower: float, upper: float) -> float:
    if upper == lower:
        return 0.0
    return (value - lower) / (upper - lower)


def invert_min_max(value: float, lower: float, upper: float) -> float:
    return 1.0 - normalize_min_max(value, lower, upper)


def position_flags(position: str) -> dict[str, float]:
    normalized = position.upper().replace("/", "-").strip()
    if any(token in normalized for token in ("C", "PF-C", "C-PF", "F-C")):
        bucket = "big"
    elif any(token in normalized for token in ("SF", "G-F", "F-G", "F")):
        bucket = "wing"
    else:
        bucket = "guard"
    return {
        "position_guard": 1.0 if bucket == "guard" else 0.0,
        "position_wing": 1.0 if bucket == "wing" else 0.0,
        "position_big": 1.0 if bucket == "big" else 0.0,
    }


def build_feature_rows(players: list[PlayerRecord]) -> tuple[list[dict[str, Any]], FeatureSummary]:
    stats_mean: dict[str, float] = {}
    stats_std: dict[str, float] = {}
    stats_min: dict[str, float] = {}
    stats_max: dict[str, float] = {}

    for stat in ALL_NUMERIC_STATS:
        values = [player.raw_stats[stat] for player in players]
        stats_mean[stat] = mean(values)
        stats_std[stat] = std(values, stats_mean[stat])
        stats_min[stat], stats_max[stat] = min_max(values)

    feature_rows: list[dict[str, Any]] = []

    for player in players:
        stats = player.raw_stats
        normalized = {
            stat: normalize_min_max(stats[stat], stats_min[stat], stats_max[stat])
            for stat in ALL_NUMERIC_STATS
        }
        zscores = {
            stat: normalize_stat(stats[stat], stats_mean[stat], stats_std[stat])
            for stat in ALL_NUMERIC_STATS
        }

        shooting_score = (
            0.40 * normalized["fg_pct"]
            + 0.35 * normalized["three_pct"]
            + 0.25 * normalized["ft_pct"]
        )
        ball_security_score = invert_min_max(
            stats["turnovers"],
            stats_min["turnovers"],
            stats_max["turnovers"],
        )
        playmaking_score = 0.70 * normalized["assists"] + 0.30 * ball_security_score
        rebounding_score = (
            0.35 * normalized["offensive_rebounds"]
            + 0.65 * normalized["defensive_rebounds"]
        )
        defense_score = (
            0.45 * normalized["steals"]
            + 0.35 * normalized["blocks"]
            + 0.20 * normalized["defensive_rebounds"]
        )
        durability_score = (
            0.45 * normalized["games_played"]
            + 0.55 * normalized["minutes"]
        )
        offense_score = (
            0.50 * normalized["points"]
            + 0.25 * normalized["assists"]
            + 0.25 * shooting_score
        )
        versatility_score = (
            normalized["points"]
            + normalized["assists"]
            + normalized["rebounds"]
            + shooting_score
            + defense_score
            + durability_score
        ) / 6

        vector_map = {
            "points_zscore": round_float(zscores["points"]),
            "assists_zscore": round_float(zscores["assists"]),
            "rebounds_zscore": round_float(zscores["rebounds"]),
            "games_played_zscore": round_float(zscores["games_played"]),
            "minutes_zscore": round_float(zscores["minutes"]),
            "fg_pct_zscore": round_float(zscores["fg_pct"]),
            "three_pct_zscore": round_float(zscores["three_pct"]),
            "ft_pct_zscore": round_float(zscores["ft_pct"]),
            "offensive_rebounds_zscore": round_float(zscores["offensive_rebounds"]),
            "defensive_rebounds_zscore": round_float(zscores["defensive_rebounds"]),
            "steals_zscore": round_float(zscores["steals"]),
            "blocks_zscore": round_float(zscores["blocks"]),
            "turnovers_zscore_neg": round_float(-zscores["turnovers"]),
            "age_zscore": round_float(zscores["age"]),
            "offense_score": round_float(offense_score),
            "playmaking_score": round_float(playmaking_score),
            "rebounding_score": round_float(rebounding_score),
            "defense_score": round_float(defense_score),
            "shooting_score": round_float(shooting_score),
            "durability_score": round_float(durability_score),
            "ball_security_score": round_float(ball_security_score),
            "versatility_score": round_float(versatility_score),
        }
        vector_map.update(position_flags(player.position))

        feature_rows.append(
            {
                "player_id": player.player_id,
                "name": player.name,
                "team": player.team,
                "season": player.season,
                "position": player.position,
                "raw_stats": {
                    stat: round_float(stats[stat], 3)
                    for stat in ALL_NUMERIC_STATS
                },
                "derived_features": vector_map,
                "vector": [vector_map[name] for name in VECTOR_ORDER],
            }
        )

    feature_rows.sort(key=lambda item: (item["season"], item["player_id"]))

    summary = FeatureSummary(
        player_count=len(feature_rows),
        vector_size=len(VECTOR_ORDER),
        seasons=sorted({player.season for player in players}),
        stats_mean={stat: round_float(value) for stat, value in stats_mean.items()},
        stats_std={stat: round_float(value) for stat, value in stats_std.items()},
        stats_min={stat: round_float(value) for stat, value in stats_min.items()},
        stats_max={stat: round_float(value) for stat, value in stats_max.items()},
        vector_order=list(VECTOR_ORDER),
    )
    return feature_rows, summary


def write_features_json(feature_rows: list[dict[str, Any]], summary: FeatureSummary, output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "summary": {
            "player_count": summary.player_count,
            "vector_size": summary.vector_size,
            "seasons": summary.seasons,
            "stats_mean": summary.stats_mean,
            "stats_std": summary.stats_std,
            "stats_min": summary.stats_min,
            "stats_max": summary.stats_max,
            "vector_order": summary.vector_order,
        },
        "features": feature_rows,
    }
    output_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def write_features_csv(feature_rows: list[dict[str, Any]], output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = ["player_id", "name", "team", "season", "position", *VECTOR_ORDER]
    with output_path.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=fieldnames)
        writer.writeheader()
        for row in feature_rows:
            flat_row = {
                "player_id": row["player_id"],
                "name": row["name"],
                "team": row["team"],
                "season": row["season"],
                "position": row["position"],
            }
            flat_row.update(row["derived_features"])
            writer.writerow(flat_row)


def write_metadata_json(summary: FeatureSummary, output_path: Path) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    metadata = {
        "vector_order": summary.vector_order,
        "feature_descriptions": {
            "points_zscore": "得分产出相对样本均值的标准分数",
            "assists_zscore": "助攻产出相对样本均值的标准分数",
            "rebounds_zscore": "篮板产出相对样本均值的标准分数",
            "games_played_zscore": "出勤场次相对样本均值的标准分数",
            "minutes_zscore": "上场时间相对样本均值的标准分数",
            "fg_pct_zscore": "投篮命中率相对样本均值的标准分数",
            "three_pct_zscore": "三分命中率相对样本均值的标准分数",
            "ft_pct_zscore": "罚球命中率相对样本均值的标准分数",
            "offensive_rebounds_zscore": "前场篮板相对样本均值的标准分数",
            "defensive_rebounds_zscore": "后场篮板相对样本均值的标准分数",
            "steals_zscore": "抢断相对样本均值的标准分数",
            "blocks_zscore": "盖帽相对样本均值的标准分数",
            "turnovers_zscore_neg": "失误标准分数取反，值越大表示控失误越稳定",
            "age_zscore": "年龄相对样本均值的标准分数",
            "position_guard": "后卫位置桶编码",
            "position_wing": "锋线位置桶编码",
            "position_big": "内线位置桶编码",
            "offense_score": "结合得分、助攻和投篮效率的综合进攻评分",
            "playmaking_score": "结合助攻与控失误能力的组织评分",
            "rebounding_score": "结合前后场篮板能力的篮板评分",
            "defense_score": "结合抢断、盖帽和后场篮板的防守评分",
            "shooting_score": "结合 FG%/3P%/FT% 的投射效率评分",
            "durability_score": "结合出场场次与分钟数的耐久度评分",
            "ball_security_score": "基于失误 min-max 反向映射的控球稳定评分",
            "versatility_score": "综合进攻、篮板、防守、投射和出勤的多面性评分",
        },
        "position_bucket_mapping": {
            "guard": ["PG", "SG", "G"],
            "wing": ["SF", "G-F", "F-G", "F"],
            "big": ["PF", "C", "PF-C", "C-PF", "F-C"],
        },
        "stats_mean": summary.stats_mean,
        "stats_std": summary.stats_std,
        "stats_min": summary.stats_min,
        "stats_max": summary.stats_max,
    }
    output_path.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def resolve_input_path(explicit_input: str | None) -> Path:
    if explicit_input:
        return Path(explicit_input).expanduser()
    if DEFAULT_PLAYERS_JSON.exists():
        return DEFAULT_PLAYERS_JSON
    if DEFAULT_PLAYERS_CSV.exists():
        return DEFAULT_PLAYERS_CSV
    raise FileNotFoundError("No processed player data found. Run data/pipeline.py first or pass --input.")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Build player feature vectors from cleaned player data.")
    parser.add_argument("--input", help="Path to cleaned players.json or players.csv.")
    parser.add_argument("--output-json", type=Path, default=DEFAULT_FEATURES_JSON, help="Feature JSON output path.")
    parser.add_argument("--output-csv", type=Path, default=DEFAULT_FEATURES_CSV, help="Feature CSV output path.")
    parser.add_argument(
        "--metadata-json",
        type=Path,
        default=DEFAULT_METADATA_JSON,
        help="Feature metadata output path.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    input_path = resolve_input_path(args.input)
    players = load_players(input_path)
    feature_rows, summary = build_feature_rows(players)
    write_features_json(feature_rows, summary, args.output_json)
    write_features_csv(feature_rows, args.output_csv)
    write_metadata_json(summary, args.metadata_json)

    report = {
        "input": str(input_path),
        "player_count": summary.player_count,
        "vector_size": summary.vector_size,
        "output_json": str(args.output_json),
        "output_csv": str(args.output_csv),
        "metadata_json": str(args.metadata_json),
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
