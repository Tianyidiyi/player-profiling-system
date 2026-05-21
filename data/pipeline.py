from __future__ import annotations

import argparse
import csv
import json
import re
from dataclasses import dataclass
from html.parser import HTMLParser
from pathlib import Path
from typing import Any, Iterable
from urllib.parse import urlparse
from urllib.request import Request, urlopen


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_OUTPUT_JSON = PROJECT_ROOT / "data" / "processed" / "players.json"
DEFAULT_OUTPUT_CSV = PROJECT_ROOT / "data" / "processed" / "players.csv"
DEFAULT_JSON_ROOT_CANDIDATES = ("players", "data", "results", "items")
DEFAULT_BREF_SEASON_END = 2025
DEFAULT_BREF_RAW_OUTPUT = PROJECT_ROOT / "data" / "raw" / f"basketball_reference_{DEFAULT_BREF_SEASON_END}_per_game.html"
DEFAULT_GIST_NBA_URL = "https://gist.githubusercontent.com/cooneycw/a90ce2c2adf1208cfc6359c4fa83d928/raw/nba_stats.csv"
REQUEST_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
    )
}
CORE_FIELDS = ("player_id", "name", "team", "season", "points", "assists", "rebounds")
EXTENDED_FIELDS = (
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
    "position",
    "age",
)
CANONICAL_FIELDS = CORE_FIELDS + EXTENDED_FIELDS
FIELD_ALIASES = {
    "player_id": ("player_id", "id", "playerid", "player_id_code"),
    "name": ("name", "player_name", "fullname", "full_name", "player"),
    "team": ("team", "team_name", "club", "squad", "tm", "team_id", "team_abbreviation"),
    "season": ("season", "year", "season_year", "season_end"),
    "season_label": ("season",),
    "points": ("points", "pts", "ppg", "avg_points", "pts_per_g"),
    "assists": ("assists", "ast", "apg", "avg_assists", "ast_per_g"),
    "rebounds": ("rebounds", "reb", "rpg", "avg_rebounds", "trb_per_g", "trb"),
    "games_played": ("games_played", "g", "gp"),
    "minutes": ("minutes", "mp", "mp_per_g", "min"),
    "fg_pct": ("fg_pct", "fgpercentage"),
    "three_pct": ("three_pct", "fg3_pct", "3ppct"),
    "ft_pct": ("ft_pct", "ftpct"),
    "offensive_rebounds": ("offensive_rebounds", "orb", "orb_per_g"),
    "defensive_rebounds": ("defensive_rebounds", "drb", "drb_per_g"),
    "steals": ("steals", "stl", "stl_per_g"),
    "blocks": ("blocks", "blk", "blk_per_g"),
    "turnovers": ("turnovers", "tov", "tov_per_g"),
    "position": ("position", "pos"),
    "age": ("age",),
}
FLOAT_FIELDS = {
    "points",
    "assists",
    "rebounds",
    "minutes",
    "fg_pct",
    "three_pct",
    "ft_pct",
    "offensive_rebounds",
    "defensive_rebounds",
    "steals",
    "blocks",
    "turnovers",
}
INTEGER_FIELDS = {"season", "games_played", "age"}
BREF_COLUMN_MAP = {
    "player_id": "player_id",
    "player": "name",
    "name_display": "name",
    "team_id": "team",
    "team_name_abbr": "team",
    "pos": "position",
    "age": "age",
    "g": "games_played",
    "games": "games_played",
    "mp_per_g": "minutes",
    "fg_pct": "fg_pct",
    "fg3_pct": "three_pct",
    "ft_pct": "ft_pct",
    "orb_per_g": "offensive_rebounds",
    "drb_per_g": "defensive_rebounds",
    "stl_per_g": "steals",
    "blk_per_g": "blocks",
    "tov_per_g": "turnovers",
    "pts_per_g": "points",
    "ast_per_g": "assists",
    "trb_per_g": "rebounds",
}
MISSING_TEAM = "Unknown Team"
UNKNOWN_POSITION = "Unknown"


@dataclass
class PipelineConfig:
    source: str | None = None
    source_format: str = "auto"
    json_root: str | None = None
    encoding: str = "utf-8-sig"
    default_season: int | None = None
    limit: int | None = None
    output_json: Path = DEFAULT_OUTPUT_JSON
    output_csv: Path = DEFAULT_OUTPUT_CSV
    season_end: int | None = None
    season_label: str | None = None
    raw_output: Path | None = None


@dataclass
class PipelineReport:
    fetched_rows: int = 0
    written_rows: int = 0
    skipped_rows: int = 0
    generated_player_ids: int = 0
    filled_missing_teams: int = 0
    filled_missing_positions: int = 0
    coerced_missing_stats: int = 0
    duplicate_player_ids: int = 0
    source_mode: str = "generic"


class BasketballReferencePerGameParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.in_target_table = False
        self.in_body = False
        self.in_row = False
        self.current_cell_stat: str | None = None
        self.current_cell_attrs: dict[str, str] = {}
        self.current_cell_data: list[str] = []
        self.current_row: dict[str, str] = {}
        self.rows: list[dict[str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attrs_dict = dict(attrs)
        if tag == "table" and attrs_dict.get("id") == "per_game_stats":
            self.in_target_table = True
        elif self.in_target_table and tag == "tbody":
            self.in_body = True
        elif self.in_body and tag == "tr":
            row_classes = set((attrs_dict.get("class") or "").split())
            if "thead" in row_classes:
                return
            self.in_row = True
            self.current_row = {}
        elif self.in_row and tag in {"th", "td"}:
            self.current_cell_stat = attrs_dict.get("data-stat")
            self.current_cell_attrs = {
                key: value
                for key, value in attrs_dict.items()
                if value is not None
            }
            self.current_cell_data = []

    def handle_data(self, data: str) -> None:
        if self.current_cell_stat is not None:
            self.current_cell_data.append(data)

    def handle_endtag(self, tag: str) -> None:
        if self.in_row and tag in {"th", "td"} and self.current_cell_stat is not None:
            if self.current_cell_stat in {"player", "name_display"}:
                player_code = self.current_cell_attrs.get("data-append-csv")
                if player_code:
                    self.current_row["player_id"] = player_code
            self.current_row[self.current_cell_stat] = "".join(self.current_cell_data).strip()
            self.current_cell_stat = None
            self.current_cell_attrs = {}
            self.current_cell_data = []
        elif self.in_body and tag == "tr" and self.in_row:
            if self.current_row.get("player") or self.current_row.get("name_display"):
                self.rows.append(self.current_row)
            self.in_row = False
        elif self.in_target_table and tag == "tbody":
            self.in_body = False
        elif self.in_target_table and tag == "table":
            self.in_target_table = False


def is_url(value: str) -> bool:
    parsed = urlparse(value)
    return parsed.scheme in {"http", "https"}


def infer_source_format(source: str | None, explicit_format: str) -> str:
    if explicit_format != "auto":
        return explicit_format
    if not source:
        raise ValueError("Cannot infer source format without --source. Pass --source-format explicitly.")

    suffix = Path(urlparse(source).path).suffix.lower()
    if suffix == ".json":
        return "json"
    if suffix == ".csv":
        return "csv"
    if suffix in {".html", ".htm"}:
        return "html"
        raise ValueError("Cannot infer source format. Please pass --source-format csv/json/html/bref/gist-nba.")


def read_text(source: str, encoding: str) -> str:
    if is_url(source):
        request = Request(source, headers=REQUEST_HEADERS)
        with urlopen(request) as response:  # noqa: S310 - source is user-provided by design.
            return response.read().decode(encoding, errors="replace")

    return Path(source).expanduser().read_text(encoding=encoding)


def basketball_reference_url(season_end: int) -> str:
    return f"https://www.basketball-reference.com/leagues/NBA_{season_end}_per_game.html"


def fetch_basketball_reference_rows(config: PipelineConfig) -> tuple[list[dict[str, Any]], str]:
    season_end = config.season_end or config.default_season or DEFAULT_BREF_SEASON_END
    source = config.source or basketball_reference_url(season_end)
    html = read_text(source, config.encoding)

    if config.raw_output:
        config.raw_output.parent.mkdir(parents=True, exist_ok=True)
        config.raw_output.write_text(html, encoding="utf-8")

    parser = BasketballReferencePerGameParser()
    parser.feed(html)
    if not parser.rows:
        raise ValueError(
            "Failed to parse Basketball-Reference per-game table. "
            "If the site returns an anti-bot page, save the HTML locally and rerun with --source-format html."
        )

    rows = [normalize_bref_row(row, season_end) for row in parser.rows]
    return rows, source


def normalize_bref_row(row: dict[str, str], season_end: int) -> dict[str, Any]:
    normalized = {"season": season_end}
    for source_key, target_key in BREF_COLUMN_MAP.items():
        value = row.get(source_key)
        if value not in {None, ""}:
            normalized[target_key] = value
    return normalized


def load_rows(config: PipelineConfig) -> tuple[list[dict[str, Any]], str]:
    source_format = infer_source_format(config.source, config.source_format)

    if source_format == "bref":
        return fetch_basketball_reference_rows(config)
    if source_format == "gist-nba":
        config.source = config.source or DEFAULT_GIST_NBA_URL

    if not config.source:
        raise ValueError("--source is required unless --source-format bref is used.")

    text = read_text(config.source, config.encoding)
    if config.raw_output:
        config.raw_output.parent.mkdir(parents=True, exist_ok=True)
        config.raw_output.write_text(text, encoding="utf-8")

    if source_format in {"csv", "gist-nba"}:
        return list(csv.DictReader(text.splitlines())), config.source
    if source_format == "html":
        parser = BasketballReferencePerGameParser()
        parser.feed(text)
        season_end = config.season_end or config.default_season or DEFAULT_BREF_SEASON_END
        rows = [normalize_bref_row(row, season_end) for row in parser.rows]
        return rows, config.source

    payload = json.loads(text)
    return extract_json_rows(payload, config.json_root), config.source


def extract_json_rows(payload: Any, json_root: str | None) -> list[dict[str, Any]]:
    if isinstance(payload, list):
        return [row for row in payload if isinstance(row, dict)]

    if not isinstance(payload, dict):
        raise ValueError("JSON source must be an object or an array of objects.")

    if json_root:
        rows = payload.get(json_root, [])
        if not isinstance(rows, list):
            raise ValueError(f"JSON root '{json_root}' is not a list.")
        return [row for row in rows if isinstance(row, dict)]

    for candidate in DEFAULT_JSON_ROOT_CANDIDATES:
        rows = payload.get(candidate)
        if isinstance(rows, list):
            return [row for row in rows if isinstance(row, dict)]

    return [payload]


def canonicalize_key(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", value.strip().lower())


def build_lookup(row: dict[str, Any]) -> dict[str, Any]:
    return {
        canonicalize_key(str(key)): value
        for key, value in row.items()
        if key is not None
    }


def extract_value(row: dict[str, Any], field_name: str) -> Any:
    stats = row.get("stats")
    if isinstance(stats, dict):
        for alias in FIELD_ALIASES.get(field_name, ()):
            if alias in stats:
                return stats[alias]

    lookup = build_lookup(row)
    for alias in FIELD_ALIASES[field_name]:
        key = canonicalize_key(alias)
        if key in lookup:
            return lookup[key]

    return None


def clean_text(value: Any) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def parse_int(value: Any) -> int | None:
    if value is None or value == "":
        return None
    try:
        return int(float(str(value).strip()))
    except ValueError:
        return None


def parse_season_end(value: Any) -> int | None:
    if value is None:
        return None
    text = str(value).strip()
    if not text:
        return None
    direct = parse_int(text)
    if direct is not None:
        return direct
    match = re.fullmatch(r"(\d{4})-(\d{2,4})", text)
    if not match:
        return None
    start_year = int(match.group(1))
    end_fragment = match.group(2)
    if len(end_fragment) == 2:
        century = (start_year // 100) * 100
        end_year = century + int(end_fragment)
        if end_year < start_year:
            end_year += 100
        return end_year
    return int(end_fragment)


def parse_float(value: Any) -> float | None:
    if value is None or value == "":
        return None
    try:
        return float(str(value).strip())
    except ValueError:
        return None


def slugify(value: str) -> str:
    lowered = value.lower().strip()
    collapsed = re.sub(r"[^a-z0-9]+", "-", lowered)
    return collapsed.strip("-") or "player"


def generate_player_id(name: str, season: int, index: int) -> str:
    return f"{slugify(name)}-{season}-{index:04d}"


def normalize_number_field(field_name: str, row: dict[str, Any], report: PipelineReport) -> int | float | None:
    raw_value = extract_value(row, field_name)
    if field_name in INTEGER_FIELDS:
        return parse_int(raw_value)
    parsed = parse_float(raw_value)
    if parsed is None:
        report.coerced_missing_stats += 1
        return 0.0
    return round(parsed, 3)


def normalize_row(
    row: dict[str, Any],
    index: int,
    config: PipelineConfig,
    report: PipelineReport,
) -> dict[str, Any] | None:
    name = clean_text(extract_value(row, "name"))
    if not name:
        report.skipped_rows += 1
        return None
    if name == "Player":
        report.skipped_rows += 1
        return None

    season = parse_season_end(extract_value(row, "season"))
    if season is None:
        season = config.default_season
    if season is None:
        report.skipped_rows += 1
        return None

    player_id = clean_text(extract_value(row, "player_id"))
    if not player_id:
        player_id = generate_player_id(name, season, index)
        report.generated_player_ids += 1

    team = clean_text(extract_value(row, "team"))
    if not team:
        team = MISSING_TEAM
        report.filled_missing_teams += 1

    position = clean_text(extract_value(row, "position"))
    if not position:
        position = UNKNOWN_POSITION
        report.filled_missing_positions += 1

    stats = {
        stat_name: normalize_number_field(stat_name, row, report)
        for stat_name in ("points", "assists", "rebounds")
    }

    normalized = {
        "player_id": player_id,
        "name": name,
        "team": team,
        "season": season,
        "stats": stats,
        "position": position,
    }

    age = normalize_number_field("age", row, report)
    if age is not None:
        normalized["age"] = age

    for field_name in ("games_played", "minutes", "fg_pct", "three_pct", "ft_pct", "offensive_rebounds", "defensive_rebounds", "steals", "blocks", "turnovers"):
        normalized[field_name] = normalize_number_field(field_name, row, report)

    return normalized


def normalize_rows(rows: Iterable[dict[str, Any]], config: PipelineConfig) -> tuple[list[dict[str, Any]], PipelineReport]:
    report = PipelineReport(source_mode=config.source_format)
    normalized_by_id: dict[str, dict[str, Any]] = {}

    for index, row in enumerate(rows, start=1):
        report.fetched_rows += 1
        normalized = normalize_row(row, index, config, report)
        if not normalized:
            continue
        existing = normalized_by_id.get(normalized["player_id"])
        if existing:
            report.duplicate_player_ids += 1
            if existing["team"] == "2TM":
                continue
            if normalized["team"] != "2TM":
                continue
        normalized_by_id[normalized["player_id"]] = normalized
        if config.limit and len(normalized_by_id) >= config.limit:
            break

    normalized_rows = list(normalized_by_id.values())
    normalized_rows.sort(key=lambda item: (item["season"], item["player_id"]))
    report.written_rows = len(normalized_rows)
    return normalized_rows, report


def select_rows(rows: list[dict[str, Any]], config: PipelineConfig) -> list[dict[str, Any]]:
    selected = rows

    if config.season_label:
        if config.season_label == "latest":
            season_values = [
                parse_season_end(extract_value(row, "season"))
                for row in selected
            ]
            valid_seasons = [value for value in season_values if value is not None]
            if valid_seasons:
                latest = max(valid_seasons)
                selected = [
                    row for row in selected
                    if parse_season_end(extract_value(row, "season")) == latest
                ]
        else:
            target = parse_season_end(config.season_label)
            if target is not None:
                selected = [
                    row for row in selected
                    if parse_season_end(extract_value(row, "season")) == target
                ]

    if config.source_format == "gist-nba":
        selected = sorted(
            selected,
            key=lambda row: (
                -(parse_int(extract_value(row, "games_played")) or 0),
                -(parse_float(extract_value(row, "points")) or 0.0),
                clean_text(extract_value(row, "name")) or "",
            ),
        )

    return selected


def write_outputs(rows: list[dict[str, Any]], config: PipelineConfig) -> None:
    config.output_json.parent.mkdir(parents=True, exist_ok=True)
    config.output_csv.parent.mkdir(parents=True, exist_ok=True)

    with config.output_json.open("w", encoding="utf-8") as file:
        json.dump({"players": rows}, file, ensure_ascii=False, indent=2)
        file.write("\n")

    with config.output_csv.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=CANONICAL_FIELDS)
        writer.writeheader()
        for row in rows:
            writer.writerow(
                {
                    "player_id": row["player_id"],
                    "name": row["name"],
                    "team": row["team"],
                    "season": row["season"],
                    "points": row["stats"]["points"],
                    "assists": row["stats"]["assists"],
                    "rebounds": row["stats"]["rebounds"],
                    "games_played": row.get("games_played"),
                    "minutes": row.get("minutes"),
                    "fg_pct": row.get("fg_pct"),
                    "three_pct": row.get("three_pct"),
                    "ft_pct": row.get("ft_pct"),
                    "offensive_rebounds": row.get("offensive_rebounds"),
                    "defensive_rebounds": row.get("defensive_rebounds"),
                    "steals": row.get("steals"),
                    "blocks": row.get("blocks"),
                    "turnovers": row.get("turnovers"),
                    "position": row.get("position"),
                    "age": row.get("age"),
                }
            )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fetch and clean player data into the project contract.")
    parser.add_argument("--source", help="Local file path or HTTP(S) URL of the raw data.")
    parser.add_argument(
        "--source-format",
        choices=("auto", "json", "csv", "html", "bref", "gist-nba"),
        default="auto",
        help="Raw source format. Use bref for Basketball-Reference or gist-nba for a 100+ player public CSV.",
    )
    parser.add_argument("--json-root", help="Root key of the player list when the source is JSON.")
    parser.add_argument("--encoding", default="utf-8-sig", help="Input encoding. Defaults to utf-8-sig.")
    parser.add_argument("--default-season", type=int, help="Fallback season value when the source is missing it.")
    parser.add_argument("--season-end", type=int, help="Basketball-Reference season end year, e.g. 2025 for 2024-25.")
    parser.add_argument("--season-label", help="Filter source rows by season label, e.g. 2021-22 or latest.")
    parser.add_argument("--limit", type=int, help="Maximum number of cleaned players to keep.")
    parser.add_argument("--raw-output", type=Path, help="Optional path to store fetched raw HTML/CSV/JSON.")
    parser.add_argument(
        "--output-json",
        type=Path,
        default=DEFAULT_OUTPUT_JSON,
        help=f"Output JSON path. Defaults to {DEFAULT_OUTPUT_JSON}.",
    )
    parser.add_argument(
        "--output-csv",
        type=Path,
        default=DEFAULT_OUTPUT_CSV,
        help=f"Output CSV path. Defaults to {DEFAULT_OUTPUT_CSV}.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if args.source_format not in {"bref", "gist-nba"} and not args.source:
        raise ValueError("--source is required unless --source-format bref is used.")

    config = PipelineConfig(
        source=args.source,
        source_format=args.source_format,
        json_root=args.json_root,
        encoding=args.encoding,
        default_season=args.default_season,
        limit=args.limit,
        output_json=args.output_json,
        output_csv=args.output_csv,
        season_end=args.season_end,
        season_label=args.season_label,
        raw_output=args.raw_output,
    )
    rows, resolved_source = load_rows(config)
    rows = select_rows(rows, config)
    normalized_rows, report = normalize_rows(rows, config)
    write_outputs(normalized_rows, config)

    summary = {
        "source": resolved_source,
        "source_format": config.source_format,
        "fetched_rows": report.fetched_rows,
        "written_rows": report.written_rows,
        "skipped_rows": report.skipped_rows,
        "generated_player_ids": report.generated_player_ids,
        "filled_missing_teams": report.filled_missing_teams,
        "filled_missing_positions": report.filled_missing_positions,
        "coerced_missing_stats": report.coerced_missing_stats,
        "duplicate_player_ids": report.duplicate_player_ids,
        "output_json": str(config.output_json),
        "output_csv": str(config.output_csv),
        "raw_output": str(config.raw_output) if config.raw_output else None,
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
