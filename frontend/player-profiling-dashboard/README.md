# Frontend Dashboard

D 块可视化系统开发目录。

建议实现内容：

- 球员多维能力雷达图
- 风格空间散点图
- 球员对比视图
- 表现趋势折线图
- 相似球员网络图
- 可解释性特征贡献图

## 后端联调地址

本地后端默认地址：

```text
http://127.0.0.1:8000
```

优先使用聚合接口：

```text
GET /api/v1/players/{player_id}/profile
GET /api/v1/players/{player_id}/dashboard
GET /api/v1/players/compare?player1=adebaba01&player2=antetgi01
GET /api/v1/analytics/overview
```

## 当前实现

当前 D 块已经实现一个零依赖静态仪表盘，并已适配当前 `100` 名球员、`25` 维特征向量的数据版本：

- [index.html](index.html)
- [styles.css](styles.css)
- [app.js](app.js)

可视化内容包括：

- 球员画像卡片
- 8 项能力评分雷达图
- 风格空间散点图
- 趋势折线图
- 相似球员网络图
- 能力评分差值对比图
- 可解释性文本、Top 能力评分和扩展原始统计面板

## 新增后端聚合接口

为支持全量可视化，后端新增：

```text
GET /api/v1/players
GET /api/v1/analytics/overview
```

其中 `/api/v1/analytics/overview` 会返回：

- 全量球员基础数据
- 特征工程输出
- embedding / cluster / similarity / trend / explanation 全量结果

## 本地查看方式

1. 启动后端 API：

```bash
cd backend/player-profiling-api
source .venv/bin/activate
python -m uvicorn main:app --reload
```

2. 在前端目录启动一个静态文件服务，例如：

```bash
cd frontend/player-profiling-dashboard
python3 -m http.server 8080
```

3. 访问：

```text
http://127.0.0.1:8080
```

页面默认请求：

```text
http://127.0.0.1:8000/api/v1
```
