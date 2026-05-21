# Player Profiling System

面向体育分析场景的球员画像系统。项目把原始球员数据、特征工程、AI 分析结果和可视化 Dashboard 串成一条完整链路，支持球员画像、风格聚类、相似球员推荐、趋势分析和解释性展示。

## 当前状态

当前仓库已经打通 A/B/C/D/E 五个部分：

- A：数据获取与清洗
- B：特征工程
- C：AI 分析与建模
- D：可视化 Dashboard
- E：系统集成、接口、部署文档

当前标准数据版本：

- 球员数：`100`
- 赛季：`2024-25`，`season_end=2025`
- 清洗扩展字段：`12` 项
- 特征向量维度：`25`
- 聚类数：`3`
- 相似球员默认 Top-K：`3`

## 模块分工

| 模块 | 作用 | 目录 |
|---|---|---|
| A | 采集原始数据并清洗为统一契约 | `data/` |
| B | 构建能力向量、位置编码和聚合评分 | `models/feature_engineering/` |
| C | 生成 embedding、cluster、similarity、trend、explanation | `models/ml_analytics/` |
| D | 展示球员卡片、雷达图、散点图、趋势图、相似网络和对比图 | `frontend/player-profiling-dashboard/` |
| E | 提供 API、聚合接口、部署与联调文档 | `backend/player-profiling-api/`, `deployment/`, `docs/engineering/` |

## 项目结构

```text
player-profiling-system/
├── README.md
├── backend/
│   └── player-profiling-api/
├── frontend/
│   └── player-profiling-dashboard/
├── data/
│   ├── raw/
│   └── processed/
├── models/
│   ├── feature_engineering/
│   └── ml_analytics/
├── deployment/
└── docs/
    ├── engineering/
    └── project/
```

## 数据流

```text
Basketball-Reference HTML
  -> data/pipeline.py
  -> data/processed/players.json
  -> models/feature_engineering/pipeline.py
  -> models/feature_engineering/output/feature_vectors.json
  -> models/ml_analytics/pipeline.py
  -> models/ml_analytics/output/analytics_bundle.json
  -> backend/player-profiling-api
  -> frontend/player-profiling-dashboard
```

## 数据来源

当前标准数据来自 `Basketball-Reference` 的 NBA 赛季 `Per Game` 页面，使用的是 `2024-25` 赛季球员场均统计页。

项目内的可复现实例原始文件是：

- [bref_2025_per_game.html](data/raw/bref_2025_per_game.html)

采集方式是：

1. 在浏览器中打开 `Basketball-Reference` 页面。
2. 将完整页面保存为本地 HTML 快照。
3. 使用 `data/pipeline.py` 解析 HTML 表格并清洗为项目标准数据。

这样做的原因是 `Basketball-Reference` 对脚本直连抓取有反爬限制，而本地 HTML 快照更稳定，也更容易复现。

当前使用的数据页核心字段包括：

- `Player`：球员姓名
- `Team`：球队缩写
- `Pos`：场上位置
- `Age`：年龄
- `G`：出场场次
- `MP`：场均出场时间
- `FG%`：投篮命中率
- `3P%`：三分命中率
- `FT%`：罚球命中率
- `ORB`：场均前场篮板
- `DRB`：场均后场篮板
- `STL`：场均抢断
- `BLK`：场均盖帽
- `TOV`：场均失误
- `PTS`：场均得分
- `AST`：场均助攻
- `TRB`：场均总篮板

除了当前这条 HTML 路径，A 块脚本也支持本地或远程 `CSV / JSON / HTML`，但项目默认交付版本以这份 `Basketball-Reference` 快照为准。

## 清洗后数据说明

`data/processed/players.json` 和 `data/processed/players.csv` 是 A 块输出的标准数据。每条球员记录的主要字段含义如下：

| 字段 | 类型 | 含义 |
|---|---|---|
| `player_id` | `string` | 球员唯一标识。优先使用数据源中的稳定标识；缺失时自动生成。 |
| `name` | `string` | 球员姓名。 |
| `team` | `string` | 球队缩写，例如 `MIA`、`DEN`。 |
| `season` | `int` | 赛季结束年，`2025` 表示 `2024-25` 赛季。 |
| `stats.points` | `float` | 场均得分。 |
| `stats.assists` | `float` | 场均助攻。 |
| `stats.rebounds` | `float` | 场均总篮板。 |
| `position` | `string` | 场上位置，例如 `PG`、`SG`、`SF`、`PF`、`C`。 |
| `age` | `int` | 球员年龄。 |
| `games_played` | `int` | 出场场次。 |
| `minutes` | `float` | 场均出场时间。 |
| `fg_pct` | `float` | 投篮命中率。 |
| `three_pct` | `float` | 三分命中率。 |
| `ft_pct` | `float` | 罚球命中率。 |
| `offensive_rebounds` | `float` | 场均前场篮板。 |
| `defensive_rebounds` | `float` | 场均后场篮板。 |
| `steals` | `float` | 场均抢断。 |
| `blocks` | `float` | 场均盖帽。 |
| `turnovers` | `float` | 场均失误。 |

清洗规则要点：

- 自动统一字段别名，例如 `player`、`name_display`、`pts_per_g`、`team_name_abbr` 等。
- 缺失 `player_id` 时自动生成稳定 ID。
- 缺失 `team` 时填 `Unknown Team`，缺失 `position` 时填 `Unknown`。
- 关键数值缺失时按 `0.0` 回填。
- 对同一球员的多条记录做去重；如果存在 `2TM` 汇总行，会优先保留汇总行。

## 特征工程说明

B 块基于清洗后的 `15` 个输入字段构建 `25` 维特征向量，输出在：

- [feature_vectors.json](models/feature_engineering/output/feature_vectors.json)
- [feature_metadata.json](models/feature_engineering/output/feature_metadata.json)

这 25 维特征可以分成四组理解：

1. `zscore` 特征  
   表示该球员某项指标相对样本均值的位置，正值说明高于样本平均，负值说明低于样本平均。

2. 位置编码特征  
   `position_guard`、`position_wing`、`position_big` 把具体位置映射成后卫、锋线、内线三个大类。

3. 聚合能力评分  
   这些值都在 `0-1` 附近，越大表示该能力越强：
   `offense_score`、`playmaking_score`、`rebounding_score`、`defense_score`、`shooting_score`、`durability_score`、`ball_security_score`

4. 综合画像  
   `versatility_score` 反映球员在多项能力上的综合均衡程度。

几个关键聚合评分的含义：

| 特征 | 含义 |
|---|---|
| `offense_score` | 结合得分、助攻和投篮效率的综合进攻评分。 |
| `playmaking_score` | 结合助攻与控失误能力的组织评分。 |
| `rebounding_score` | 结合前后场篮板能力的篮板评分。 |
| `defense_score` | 结合抢断、盖帽和后场篮板的防守评分。 |
| `shooting_score` | 结合 `FG% / 3P% / FT%` 的投射效率评分。 |
| `durability_score` | 结合出场场次与场均时间的耐久度评分。 |
| `ball_security_score` | 基于失误反向映射得到的控球稳定性评分。 |
| `versatility_score` | 综合进攻、篮板、防守、投射和出勤的多面性评分。 |

## AI 分析结果说明

C 块输出位于 `models/ml_analytics/output/`，其中最重要的是：

- [analytics_bundle.json](models/ml_analytics/output/analytics_bundle.json)

各类分析结果的含义如下：

| 输出 | 含义 |
|---|---|
| `embedding` | 将 25 维特征投影到二维平面后的坐标，用于散点图展示风格空间。 |
| `cluster` | 使用 `k-means` 得到的风格类别编号。当前版本聚为 `3` 类。 |
| `similarity` | 基于余弦相似度计算得到的相似球员 Top-K 列表。 |
| `trend` | 基于聚合评分生成的趋势序列，用于前端趋势折线图。 |
| `explanation` | 根据主要特征贡献生成的解释文本，帮助理解球员画像。 |

当前 C 块实现方式：

- 降维：PCA 风格主成分投影
- 聚类：纯 Python `k-means`
- 相似度：余弦相似度
- 解释：基于向量主特征和原始统计的模板化说明

## 快速启动

在项目根目录先生成数据和模型产物：

```bash
python3 data/pipeline.py --source data/raw/bref_2025_per_game.html --source-format html --season-end 2025 --limit 100
python3 models/feature_engineering/pipeline.py
python3 models/ml_analytics/pipeline.py
```

然后启动后端：

```bash
cd backend/player-profiling-api
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn main:app --reload
```

再开一个终端启动前端：

```bash
cd frontend/player-profiling-dashboard
python3 -m http.server 8080
```

访问地址：

- 前端 Dashboard: [http://127.0.0.1:8080](http://127.0.0.1:8080)
- API 文档: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- 健康检查: [http://127.0.0.1:8000/api/v1/health](http://127.0.0.1:8000/api/v1/health)
- 示例画像: [http://127.0.0.1:8000/api/v1/players/adebaba01/profile](http://127.0.0.1:8000/api/v1/players/adebaba01/profile)

## Docker 启动

```bash
docker compose -f deployment/docker-compose.yml up --build
```

容器方式会同时启动：

- API: `http://127.0.0.1:8000`
- Dashboard: `http://127.0.0.1:8080`

## 关键产物

原始和清洗数据：

- [bref_2025_per_game.html](data/raw/bref_2025_per_game.html)
- [players.json](data/processed/players.json)
- [players.csv](data/processed/players.csv)

特征工程输出：

- [feature_vectors.json](models/feature_engineering/output/feature_vectors.json)
- [feature_vectors.csv](models/feature_engineering/output/feature_vectors.csv)
- [feature_metadata.json](models/feature_engineering/output/feature_metadata.json)

AI 分析输出：

- [analytics_bundle.json](models/ml_analytics/output/analytics_bundle.json)
- [embeddings.json](models/ml_analytics/output/embeddings.json)
- [clusters.json](models/ml_analytics/output/clusters.json)
- [similarities.json](models/ml_analytics/output/similarities.json)
- [trends.json](models/ml_analytics/output/trends.json)
- [explanations.json](models/ml_analytics/output/explanations.json)

## 前端展示

Dashboard 当前包含：

- 球员画像卡片
- 8 项能力评分雷达图
- 25 维 embedding 散点图
- 趋势折线图
- 相似球员网络图
- 能力评分差值对比图
- 可解释性文本和扩展原始统计面板

前端目录：

- [index.html](frontend/player-profiling-dashboard/index.html)
- [styles.css](frontend/player-profiling-dashboard/styles.css)
- [app.js](frontend/player-profiling-dashboard/app.js)

## 后端接口

常用接口：

- `GET /api/v1/health`
- `GET /api/v1/players`
- `GET /api/v1/players/{player_id}`
- `GET /api/v1/players/{player_id}/profile`
- `GET /api/v1/players/{player_id}/features`
- `GET /api/v1/players/{player_id}/embedding`
- `GET /api/v1/players/{player_id}/cluster`
- `GET /api/v1/players/{player_id}/similarity`
- `GET /api/v1/players/{player_id}/trend`
- `GET /api/v1/players/{player_id}/explanation`
- `GET /api/v1/players/compare?player1=adebaba01&player2=antetgi01`
- `GET /api/v1/analytics/overview`

## 快速验收

后端启动后可以直接检查：

```bash
curl -s http://127.0.0.1:8000/api/v1/health
curl -s http://127.0.0.1:8000/api/v1/players
curl -s http://127.0.0.1:8000/api/v1/analytics/overview
curl -s http://127.0.0.1:8000/api/v1/players/adebaba01/profile
curl -s "http://127.0.0.1:8000/api/v1/players/compare?player1=adebaba01&player2=antetgi01"
```

期望结果：

- 健康检查返回 `active_source=real`
- `/players` 返回 `100` 名球员
- `/analytics/overview` 返回 `100` 条特征数据和 `vector_size=25`
- 前端页面可以正常渲染雷达图、散点图和趋势图

## 文档索引

- 项目需求：[VR.md](docs/project/VR.md)
- 团队分工：[分工.md](docs/project/分工.md)
- 数据契约：[Data Contract Table.md](docs/project/Data%20Contract%20Table.md)
- API 契约：[api.yaml](docs/project/api.yaml)
- 集成说明：[E_BLOCK_INTEGRATION.md](docs/engineering/E_BLOCK_INTEGRATION.md)
- 部署说明：[DEPLOYMENT.md](docs/engineering/DEPLOYMENT.md)
- 性能优化：[PERFORMANCE_OPTIMIZATION.md](docs/engineering/PERFORMANCE_OPTIMIZATION.md)
- GitHub 指南：[GITHUB_GUIDE.md](docs/engineering/GITHUB_GUIDE.md)
