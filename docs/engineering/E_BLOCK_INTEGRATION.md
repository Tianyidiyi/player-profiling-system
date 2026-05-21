# E 块：系统集成与模块联调说明

## 1. 职责范围

E 块负责把 A/B/C/D 四个模块整合成可运行系统：

- A 数据层：提供 100 名球员的基础数据与 12 项扩展统计
- B 特征工程：输出 25 维能力特征向量
- C AI 分析：输出聚类、相似度、趋势、解释性分析
- D 可视化层：消费 API 并渲染 Dashboard
- E 集成层：统一接口、统一响应、健康检查、部署与性能优化

## 2. 当前工程骨架

```text
frontend/player-profiling-dashboard
        |
        v
backend/player-profiling-api/api_main.py
        |
        v
backend/player-profiling-api/services/integration_service.py
        |
        +--> player_service.py -> DataSwitcher -> mock/real data
        |
        +--> ml_service.py -> features / embedding / cluster / similarity / trend / explanation
```

## 3. 模块接入规则

### 数据模块接入

A 组处理后的数据放在：

```text
data/processed/
```

推荐文件名：

```text
data/processed/players.json
```

或：

```text
data/processed/players.csv
```

后端真实数据读取逻辑接入：

```text
backend/player-profiling-api/data/real_db.py
```

如果真实数据不可用，系统会 fallback 到：

```text
backend/player-profiling-api/data/mock_db.py
```

### 特征工程模块接入

B 组代码放在：

```text
models/feature_engineering/
```

稳定输出应同步到后端：

```text
backend/player-profiling-api/services/ml_service.py
```

### AI 模块接入

C 组代码放在：

```text
models/ml_analytics/
```

后端服务层应保持以下函数名稳定：

- `get_features(player_id)`
- `get_embedding(player_id)`
- `get_cluster(player_id)`
- `get_similarity(player_id, top_k=5)`
- `get_trend(player_id)`
- `get_explanation(player_id)`
- `compare_players(p1, p2)`

### 可视化模块接入

D 组前端目录：

```text
frontend/player-profiling-dashboard/
```

前端优先使用聚合接口，减少多次请求：

- `/api/v1/players/{player_id}/profile`
- `/api/v1/players/{player_id}/dashboard`
- `/api/v1/players/compare?player1=adebaba01&player2=antetgi01`
- `/api/v1/analytics/overview`
- `/api/v1/players`

## 4. 统一响应格式

所有成功响应统一为：

```json
{
  "code": 200,
  "message": "success",
  "data": {}
}
```

前端读取业务字段时统一从 `response.data.data` 开始。

## 5. 联调检查清单

- 后端服务可以启动：`cd backend/player-profiling-api && python -m uvicorn main:app --reload`
- `/api/v1/health` 返回 `status=ok`
- 真实数据球员 `adebaba01` 能返回完整 profile
- 真实数据球员 `antetgi01` 能参与 compare
- 不存在的球员返回 404
- 前端只依赖 `/api/v1` 下的接口
- 新模型输出必须先更新 `docs/project/Data Contract Table.md`
- 真实数据文件存在时，`/api/v1/health` 中 `data_source.active_source` 应为 `real`
- `/api/v1/analytics/overview` 能返回 `players / features / analytics`
- `/api/v1/players` 能返回 100 名球员，且球员对象包含 `position / age / minutes / fg_pct / three_pct / ft_pct`
- 前端页面 `http://127.0.0.1:8080` 可以加载能力雷达图、散点图、趋势图、相似网络图和评分对比图

## 6. 当前 E 块最终接线

```text
data/pipeline.py
   -> data/processed/players.json
   -> data/processed/players.csv

models/feature_engineering/pipeline.py
   -> models/feature_engineering/output/feature_vectors.json  # 25 维向量
   -> models/feature_engineering/output/feature_metadata.json

models/ml_analytics/pipeline.py
   -> models/ml_analytics/output/analytics_bundle.json

backend/player-profiling-api
   -> 读取 data/ 与 models/ 输出
   -> 暴露 /api/v1/players 与 /api/v1/analytics/overview

frontend/player-profiling-dashboard
   -> 消费 /api/v1/analytics/overview
   -> 渲染完整 Dashboard，包括 8 项聚合评分和扩展原始统计
```
