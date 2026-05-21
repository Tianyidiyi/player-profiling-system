# Deployment

部署配置目录，由 E 块维护。

当前包含：

- `docker-compose.yml`：后端 API + 前端 Dashboard 容器编排配置

后续可扩展：

- Nginx 反向代理配置
- 前端静态资源部署配置
- 生产环境环境变量模板

## 当前部署说明

### 服务列表

- `api`：FastAPI 后端，默认暴露 `8000`
- `dashboard`：静态前端页面，默认暴露 `8080`

### 设计说明

后端容器需要读取项目根目录下的：

- `data/processed/`
- `models/feature_engineering/output/`
- `models/ml_analytics/output/`

因此 compose 会把根目录 `data/` 和 `models/` 只读挂载到容器内 `/app`，确保 A/B/C 输出可以直接被 E 层消费。
