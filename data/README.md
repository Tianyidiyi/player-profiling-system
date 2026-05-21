# Data Module

A 块数据处理与数据工程目录。

## 目录说明

- `raw/`：原始数据，建议不直接在代码中使用
- `processed/`：清洗后的标准数据，可供模型和后端读取
- `pipeline.py`：数据获取与数据清洗脚本，负责把原始数据转换成项目标准格式

## 后端真实数据接入

后端 API 会优先读取：

```text
data/processed/players.json
```

如果没有该文件，会尝试读取：

```text
data/processed/players.csv
```

如果两个真实数据文件都不存在，后端会自动 fallback 到 mock 数据：

```text
backend/player-profiling-api/data/mock_db.py
```

## JSON 格式

推荐 A 组输出 `players.json`：

```json
{
  "players": [
    {
      "player_id": "real_001",
      "name": "Sample Star A",
      "team": "Demo Team",
      "season": 2024,
      "stats": {
        "points": 28.4,
        "assists": 7.2,
        "rebounds": 8.9
      }
    }
  ]
}
```

项目中提供了样例：

```text
data/processed/players.sample.json
```

真实使用时，可以复制一份并改名为：

```text
data/processed/players.json
```

临时测试样例文件时，也可以在启动后端时指定：

```bash
cd backend/player-profiling-api
PLAYERS_DATA_PATH=data/processed/players.sample.json uvicorn main:app --reload
```

## CSV 格式

如果只使用基础字段，CSV 可以是：

```csv
player_id,name,team,season,points,assists,rebounds
real_001,Sample Star A,Demo Team,2024,28.4,7.2,8.9
```

保存路径：

```text
data/processed/players.csv
```

如果使用扩展字段，推荐原始 CSV 至少包含：

```csv
player,team_id,season_end,pos,age,g,mp_per_g,fg_pct,fg3_pct,ft_pct,orb_per_g,drb_per_g,stl_per_g,blk_per_g,tov_per_g,pts_per_g,ast_per_g,trb_per_g
Nikola Jokic,DEN,2025,C,30,70,36.7,0.576,0.417,0.804,2.8,9.8,1.8,0.7,3.1,29.6,10.2,12.6
```

## 输出要求

数据模块应尽量输出统一字段：

- `player_id`
- `name`
- `team`
- `season`
- `stats.points`
- `stats.assists`
- `stats.rebounds`

详细字段以 `docs/project/Data Contract Table.md` 为准。

当前清洗脚本除核心字段外，还支持输出以下扩展字段：

- `games_played`
- `minutes`
- `fg_pct`
- `three_pct`
- `ft_pct`
- `offensive_rebounds`
- `defensive_rebounds`
- `steals`
- `blocks`
- `turnovers`
- `position`
- `age`

## 数据获取与清洗脚本

执行入口：

```bash
python3 data/pipeline.py --source data/raw/players_raw.sample.csv --source-format csv
```

如果你要直接从 Basketball-Reference 采集：

```bash
python3 data/pipeline.py \
  --source-format bref \
  --season-end 2025 \
  --raw-output data/raw/basketball_reference_2025_per_game.html
```

如果公开站点被反爬拦截，可以先把网页 HTML 手动保存到本地，再执行：

```bash
python3 data/pipeline.py \
  --source data/raw/basketball_reference_2025_per_game.html \
  --source-format html \
  --season-end 2025
```

如果你想直接拉取 100 名球员，可以使用公开的赛季 CSV：

```bash
python3 data/pipeline.py \
  --source-format gist-nba \
  --season-label latest \
  --limit 100 \
  --raw-output data/raw/nba_all_seasons.csv
```

默认输出：

```text
data/processed/players.json
data/processed/players.csv
```

### 支持的数据源

- 本地 `CSV`
- 本地 `JSON`
- 本地 `HTML`（Basketball-Reference 页面快照）
- HTTP(S) `CSV`
- HTTP(S) `JSON`
- HTTP(S) `HTML`
- `Basketball-Reference` 赛季 `Per Game` 页面
- 公共 `all_seasons.csv` 球员赛季数据源

### 清洗规则

- 自动兼容常见字段别名，例如 `player_name` / `team_abbreviation` / `ppg`
- 自动兼容 Basketball-Reference 字段，例如 `player` / `team_id` / `pts_per_g`
- 缺失 `player_id` 时自动生成稳定 ID
- 缺失 `team` 时填充为 `Unknown Team`
- 缺失 `position` 时填充为 `Unknown`
- 缺失或非法的 `points` / `assists` / `rebounds` 会回填为 `0.0`
- 缺失 `name` 或 `season` 的记录会被跳过
- 相同 `player_id` 的重复记录保留最后一条

### 常用参数

```bash
python3 data/pipeline.py \
  --source https://example.com/players.json \
  --source-format json \
  --json-root data \
  --default-season 2024
```

- `--source`：原始数据路径或 URL
- `--source-format`：`csv` / `json` / `html` / `bref` / `gist-nba` / `auto`
- `--json-root`：JSON 中球员数组所在的键
- `--default-season`：原始数据没有 `season` 时使用的默认赛季
- `--season-end`：Basketball-Reference 赛季结束年，例如 `2025`
- `--season-label`：按赛季筛选，例如 `2021-22` 或 `latest`
- `--raw-output`：保存原始抓取内容，便于复现和排查
- `--output-json` / `--output-csv`：自定义输出位置

仓库里已经附带一个扩展字段样例：

```text
data/raw/players_extended_raw.sample.csv
```

脚本执行完成后会打印一份摘要，包含抓取条数、清洗后条数、跳过条数和缺失值回填情况。

## GitHub 注意事项

`data/raw/` 和 `data/processed/` 下的真实数据默认不会上传到 GitHub，避免提交过大的数据文件或敏感数据。

可以上传的样例文件：

- `*.sample.json`
- `*.sample.csv`
