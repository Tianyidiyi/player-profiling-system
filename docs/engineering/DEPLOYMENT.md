# 部署说明

## 1. 项目启动顺序

完整项目建议按以下顺序启动：

1. 先生成清洗数据
2. 再生成特征向量
3. 再生成 AI 分析结果
4. 最后启动后端与前端

---

## 2. 数据与模型产物准备

在项目根目录执行：

```bash
python3 data/pipeline.py --source data/raw/bref_2025_per_game.html --source-format html --season-end 2025 --limit 100
python3 models/feature_engineering/pipeline.py
python3 models/ml_analytics/pipeline.py
```

完成后应能看到：

```text
data/processed/players.json
data/processed/players.csv
models/feature_engineering/output/feature_vectors.json
models/feature_engineering/output/feature_metadata.json
models/ml_analytics/output/analytics_bundle.json
```

当前标准数据规模：

```text
players = 100
feature_vector_size = 25
season_end = 2025
```

---

## 3. 后端本地开发部署

在项目根目录执行：

```bash
cd backend/player-profiling-api
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn main:app --reload
```

服务默认运行在：

```text
http://127.0.0.1:8000
```

---

## 4. 前端本地开发启动

新开一个终端，在项目根目录执行：

```bash
cd frontend/player-profiling-dashboard
python3 -m http.server 8080
```

前端地址：

```text
http://127.0.0.1:8080
```

页面默认请求后端：

```text
http://127.0.0.1:8000/api/v1
```

---

## 5. 后端生产方式启动

```bash
cd backend/player-profiling-api
python -m uvicorn main:app --host 0.0.0.0 --port 8000
```

---

## 6. Docker Compose 部署

该方式会同时启动：

- 后端 API：`http://127.0.0.1:8000`
- 前端 Dashboard：`http://127.0.0.1:8080`

在项目根目录执行：

```bash
docker compose -f deployment/docker-compose.yml up --build
```

---

## 7. 单独构建后端镜像

```bash
docker build -f backend/player-profiling-api/Dockerfile -t player-profiling-api .
docker run -p 8000:8000 player-profiling-api
```

注意：

- 单独运行后端镜像时，容器内也需要能访问 `data/` 和 `models/` 产物
- 更推荐直接使用 compose，因为 compose 已经处理了挂载关系

---

## 8. Nginx 反向代理示例

```nginx
server {
    listen 80;
    server_name example.com;

    location /api/ {
        proxy_pass http://127.0.0.1:8000/api/;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

---

## 9. 快速验收命令

后端启动后可以检查：

```bash
curl -s http://127.0.0.1:8000/api/v1/health
curl -s http://127.0.0.1:8000/api/v1/players
curl -s http://127.0.0.1:8000/api/v1/analytics/overview
curl -s http://127.0.0.1:8000/api/v1/players/adebaba01/profile
curl -s "http://127.0.0.1:8000/api/v1/players/compare?player1=adebaba01&player2=antetgi01"
```

---

## 10. 上线前检查

- `/api/v1/health` 正常返回
- `/docs` 可以打开
- 前端请求地址已切换为部署域名
- `.env`、虚拟环境、缓存文件没有提交到 GitHub
- 根目录 README 中的启动命令可以复现
- `models/ml_analytics/output/analytics_bundle.json` 已生成
- `models/feature_engineering/output/feature_vectors.json` 中 `vector_size=25`
- `/api/v1/players` 返回 `100` 名真实球员
- `http://127.0.0.1:8080` 页面已能正常渲染
