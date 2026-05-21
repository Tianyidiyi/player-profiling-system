# Feature Engineering

B 块目录，用于放置球员能力指标体系、特征工程脚本、标准化逻辑和评分模型。

建议输出：

- Feature Vector
- Player Embedding 的基础输入
- 标准化评分
- 特征说明文档

## 已实现内容

- `pipeline.py`：从 `data/processed/players.json` 或 `players.csv` 读取清洗后的球员数据
- 输出标准特征向量 `feature_vectors.json`
- 输出扁平化特征表 `feature_vectors.csv`
- 输出特征字段说明 `feature_metadata.json`

## 运行方式

```bash
python3 models/feature_engineering/pipeline.py
```

也可以显式指定输入文件：

```bash
python3 models/feature_engineering/pipeline.py --input data/processed/players.json
```

默认输出目录：

```text
models/feature_engineering/output/
```

## 当前特征设计

当前版本已经升级为基于 `15` 个清洗后字段构造 `25` 维特征向量，覆盖基础产出、效率、防守、篮板、耐久度和位置画像。

输入字段包括：

- 基础统计：`points`、`assists`、`rebounds`
- 扩展统计：`games_played`、`minutes`、`fg_pct`、`three_pct`、`ft_pct`
- 防守与篮板：`offensive_rebounds`、`defensive_rebounds`、`steals`、`blocks`、`turnovers`
- 球员画像：`position`、`age`

输出特征分为四层：

- `zscore` 特征：刻画球员在样本中的相对位置
- `position_*` 特征：把位置映射到 `guard / wing / big` 三个桶
- 聚合评分：`offense_score`、`playmaking_score`、`rebounding_score`、`defense_score`、`shooting_score`、`durability_score`、`ball_security_score`
- 综合画像：`versatility_score`

## 输出格式

`feature_vectors.json` 的核心结构为：

```json
{
  "summary": {
    "player_count": 5,
    "vector_size": 25,
    "vector_order": [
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
      "versatility_score"
    ]
  },
  "features": [
    {
      "player_id": "1",
      "vector": [0.0, 0.0, 0.0, "..."]
    }
  ]
}
```

`feature_metadata.json` 中包含字段顺序、中文说明、样本均值/标准差/最值，以及位置桶映射，便于后续 C 块建模和 E 块接口集成。
