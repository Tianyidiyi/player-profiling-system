# ML Analytics

C 块目录，用于放置 AI 分析与建模代码。

建议输出：

- 球员风格聚类结果
- 相似球员推荐结果
- 时间序列趋势分析
- t-SNE / UMAP 降维结果
- SHAP / Feature Importance 可解释性结果

## 已实现内容

- `pipeline.py`：基于 B 块输出的特征向量执行 AI 分析与建模
- 2 维 `embedding`：使用 PCA 风格的主成分投影
- `cluster`：使用纯 Python `k-means` 做风格分群
- `similarity`：使用余弦相似度做相似球员推荐
- `trend`：基于聚合能力分数生成可视化用趋势序列
- `explanation`：基于主要特征贡献生成解释文本

## 运行方式

```bash
python3 models/ml_analytics/pipeline.py
```

默认输入：

```text
models/feature_engineering/output/feature_vectors.json
```

默认输出目录：

```text
models/ml_analytics/output/
```

## 输出文件

- `analytics_bundle.json`：统一汇总文件
- `embeddings.json`
- `clusters.json`
- `similarities.json`
- `trends.json`
- `explanations.json`

## 与后端集成

后端 [backend/player-profiling-api/services/ml_service.py](../../backend/player-profiling-api/services/ml_service.py) 已改为优先读取：

- `models/feature_engineering/output/feature_vectors.json`
- `models/ml_analytics/output/analytics_bundle.json`

如果文件不存在，则返回空结果或默认兜底说明。
