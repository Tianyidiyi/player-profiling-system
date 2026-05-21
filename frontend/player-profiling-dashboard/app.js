const state = {
  apiBase: "http://127.0.0.1:8000/api/v1",
  overview: null,
  playerId: null,
  compareId: null,
};

const chartColors = ["#0f766e", "#b45309", "#2563eb", "#be185d", "#6d28d9"];
const scoreMetrics = [
  ["offense_score", "Offense"],
  ["playmaking_score", "Playmaking"],
  ["rebounding_score", "Rebounding"],
  ["defense_score", "Defense"],
  ["shooting_score", "Shooting"],
  ["durability_score", "Durability"],
  ["ball_security_score", "Security"],
  ["versatility_score", "Versatility"],
];

const rawMetricLabels = {
  games_played: "Games",
  minutes: "Minutes",
  fg_pct: "FG%",
  three_pct: "3P%",
  ft_pct: "FT%",
  offensive_rebounds: "ORB",
  defensive_rebounds: "DRB",
  steals: "STL",
  blocks: "BLK",
  turnovers: "TOV",
  age: "Age",
};

const refs = {
  apiBase: document.getElementById("api-base"),
  reloadButton: document.getElementById("reload-button"),
  playerSelect: document.getElementById("player-select"),
  compareSelect: document.getElementById("compare-select"),
  statusText: document.getElementById("status-text"),
  playerCard: document.getElementById("player-card"),
  explanationCard: document.getElementById("explanation-card"),
  radarChart: document.getElementById("radar-chart"),
  scatterChart: document.getElementById("scatter-chart"),
  trendChart: document.getElementById("trend-chart"),
  networkChart: document.getElementById("network-chart"),
  compareChart: document.getElementById("compare-chart"),
};

function setStatus(text) {
  refs.statusText.textContent = text;
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json();
}

function indexOverview(payload) {
  const players = payload.players || [];
  const features = payload.features || [];
  const analytics = payload.analytics || {};

  const playersById = Object.fromEntries(players.map((item) => [item.player_id, item]));
  const featuresById = Object.fromEntries(features.map((item) => [item.player_id, item]));
  const embeddingsById = Object.fromEntries((analytics.embeddings || []).map((item) => [item.player_id, item]));
  const clustersById = Object.fromEntries((analytics.clusters || []).map((item) => [item.player_id, item]));
  const similaritiesById = Object.fromEntries((analytics.similarities || []).map((item) => [item.player_id, item]));
  const trendsById = Object.fromEntries((analytics.trends || []).map((item) => [item.player_id, item]));
  const explanationsById = Object.fromEntries((analytics.explanations || []).map((item) => [item.player_id, item]));

  return {
    raw: payload,
    players,
    features,
    analytics,
    playersById,
    featuresById,
    embeddingsById,
    clustersById,
    similaritiesById,
    trendsById,
    explanationsById,
  };
}

async function loadOverview() {
  state.apiBase = refs.apiBase.value.trim().replace(/\/$/, "");
  setStatus("加载中");
  const payload = await fetchJson(`${state.apiBase}/analytics/overview`);
  state.overview = indexOverview(payload.data);

  const ids = state.overview.players.map((item) => item.player_id);
  if (!state.playerId || !ids.includes(state.playerId)) {
    state.playerId = ids[0] || null;
  }
  if (!state.compareId || !ids.includes(state.compareId) || state.compareId === state.playerId) {
    state.compareId = ids.find((id) => id !== state.playerId) || state.playerId;
  }

  renderSelects();
  renderDashboard();
  const vectorSize = state.overview.analytics?.feature_summary?.vector_size || "-";
  setStatus(`已加载 ${ids.length} 名球员 / ${vectorSize} 维特征`);
}

function renderSelects() {
  const players = state.overview.players;
  const options = players
    .map((player) => `<option value="${player.player_id}">${player.name || player.player_id}</option>`)
    .join("");
  refs.playerSelect.innerHTML = options;
  refs.compareSelect.innerHTML = `<option value="">不对比</option>${options}`;
  refs.playerSelect.value = state.playerId || "";
  refs.compareSelect.value = state.compareId || "";
}

function getPlayerBundle(playerId) {
  if (!playerId || !state.overview) {
    return null;
  }
  return {
    player: state.overview.playersById[playerId],
    feature: state.overview.featuresById[playerId],
    embedding: state.overview.embeddingsById[playerId],
    cluster: state.overview.clustersById[playerId],
    similarity: state.overview.similaritiesById[playerId],
    trend: state.overview.trendsById[playerId],
    explanation: state.overview.explanationsById[playerId],
  };
}

function bundleRawStats(bundle) {
  return {
    ...(bundle?.player?.stats || {}),
    ...(bundle?.feature?.raw_stats || {}),
  };
}

function metricValue(bundle, key) {
  return Number(bundle?.feature?.derived_features?.[key] || 0);
}

function featureRadarMetrics(bundle) {
  return scoreMetrics.map(([key, label]) => ({
    key,
    label,
    value: clamp01(metricValue(bundle, key)),
  }));
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatNumber(value, digits = 1) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : "-";
}

function formatPct(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `${(number * 100).toFixed(1)}%` : "-";
}

function scorePercent(bundle, key) {
  return `${Math.round(clamp01(metricValue(bundle, key)) * 100)}`;
}

function renderPlayerCard(bundle) {
  if (!bundle?.player) {
    refs.playerCard.innerHTML = `<p class="empty-state">没有可展示的球员数据。</p>`;
    return;
  }
  const { player, cluster, trend } = bundle;
  const raw = bundleRawStats(bundle);
  const latestTrend = trend?.values?.[trend.values.length - 1] ?? 0;
  refs.playerCard.innerHTML = `
    <p class="eyebrow">Selected Player</p>
    <h2 class="player-name">${escapeHtml(player.name || player.player_id)}</h2>
    <p class="player-meta">
      ${escapeHtml(player.team || "Unknown Team")} · ${escapeHtml(player.position || bundle.feature?.position || "-")} ·
      Age ${formatNumber(raw.age, 0)} · Season ${player.season}
    </p>
    <div class="badge-row">
      <div class="badge"><label>Cluster</label><strong>#${cluster?.cluster_id ?? "-"}</strong></div>
      <div class="badge"><label>Latest Trend</label><strong>${Number(latestTrend).toFixed(1)}</strong></div>
      <div class="badge"><label>Vector</label><strong>${state.overview.analytics?.feature_summary?.vector_size || "-"}D</strong></div>
    </div>
    <div class="stat-grid">
      <div class="stat-pill"><label>Points</label><strong>${formatNumber(raw.points)}</strong></div>
      <div class="stat-pill"><label>Assists</label><strong>${formatNumber(raw.assists)}</strong></div>
      <div class="stat-pill"><label>Rebounds</label><strong>${formatNumber(raw.rebounds)}</strong></div>
      <div class="stat-pill"><label>Games</label><strong>${formatNumber(raw.games_played, 0)}</strong></div>
      <div class="stat-pill"><label>Minutes</label><strong>${formatNumber(raw.minutes)}</strong></div>
      <div class="stat-pill"><label>FG / 3P / FT</label><strong>${formatPct(raw.fg_pct)} · ${formatPct(raw.three_pct)} · ${formatPct(raw.ft_pct)}</strong></div>
    </div>
    <div class="score-strip">
      ${scoreMetrics.map(([key, label]) => `
        <div>
          <span>${label}</span>
          <strong>${scorePercent(bundle, key)}</strong>
        </div>
      `).join("")}
    </div>
  `;
}

function formatEmbedding(embedding) {
  if (!embedding?.embedding?.length) {
    return "-";
  }
  return embedding.embedding.map((value) => Number(value).toFixed(2)).join(", ");
}

function svgText(x, y, text, className = "chart-label", anchor = "middle") {
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" class="${className}">${text}</text>`;
}

function renderRadarChart(mainBundle, compareBundle) {
  const width = 420;
  const height = 320;
  const centerX = 210;
  const centerY = 165;
  const radius = 104;
  const metrics = featureRadarMetrics(mainBundle);
  const compareMetrics = compareBundle ? featureRadarMetrics(compareBundle) : null;
  const rings = [0.25, 0.5, 0.75, 1];

  const polygons = rings.map((ring) => {
    const points = metrics
      .map((_, index) => pointOnCircle(centerX, centerY, radius * ring, angleForIndex(index, metrics.length)))
      .map((point) => `${point.x},${point.y}`)
      .join(" ");
    return `<polygon points="${points}" fill="none" class="grid-line" />`;
  }).join("");

  const axes = metrics.map((metric, index) => {
    const end = pointOnCircle(centerX, centerY, radius, angleForIndex(index, metrics.length));
    const labelPoint = pointOnCircle(centerX, centerY, radius + 24, angleForIndex(index, metrics.length));
    return `
      <line x1="${centerX}" y1="${centerY}" x2="${end.x}" y2="${end.y}" class="axis-line" />
      ${svgText(labelPoint.x, labelPoint.y, metric.label)}
    `;
  }).join("");

  const mainPolygon = polygonFromValues(metrics, centerX, centerY, radius, "series-main");
  const comparePolygon = compareMetrics ? polygonFromValues(compareMetrics, centerX, centerY, radius, "series-compare") : "";

  refs.radarChart.innerHTML = `
    <rect x="0" y="0" width="${width}" height="${height}" fill="transparent"></rect>
    ${polygons}
    ${axes}
    ${comparePolygon}
    ${mainPolygon}
  `;
}

function polygonFromValues(metrics, centerX, centerY, radius, className) {
  const points = metrics
    .map((metric, index) => pointOnCircle(centerX, centerY, radius * metric.value, angleForIndex(index, metrics.length)))
    .map((point) => `${point.x},${point.y}`)
    .join(" ");
  return `<polygon points="${points}" class="${className}" />`;
}

function angleForIndex(index, total) {
  return (-Math.PI / 2) + (index / total) * Math.PI * 2;
}

function pointOnCircle(centerX, centerY, radius, angle) {
  return {
    x: round(centerX + Math.cos(angle) * radius),
    y: round(centerY + Math.sin(angle) * radius),
  };
}

function renderScatterChart(selectedId) {
  const entries = state.overview.players.map((player) => {
    const embedding = state.overview.embeddingsById[player.player_id]?.embedding || [0, 0];
    const clusterId = state.overview.clustersById[player.player_id]?.cluster_id || 0;
    return { player, embedding, clusterId };
  });

  const xs = entries.map((item) => item.embedding[0]);
  const ys = entries.map((item) => item.embedding[1]);
  const minX = Math.min(...xs, -1);
  const maxX = Math.max(...xs, 1);
  const minY = Math.min(...ys, -1);
  const maxY = Math.max(...ys, 1);
  const pad = 36;
  const width = 520;
  const height = 340;

  const marks = entries.map((entry) => {
    const x = mapRange(entry.embedding[0], minX, maxX, pad, width - pad);
    const y = mapRange(entry.embedding[1], minY, maxY, height - pad, pad);
    const color = chartColors[entry.clusterId % chartColors.length];
    const isSelected = entry.player.player_id === selectedId;
    return `
      <g class="scatter-node" data-player-id="${entry.player.player_id}">
        <title>${escapeHtml(entry.player.name || entry.player.player_id)} · Cluster ${entry.clusterId}</title>
        <circle cx="${x}" cy="${y}" r="${isSelected ? 9 : 6}" fill="${color}" opacity="${isSelected ? 1 : 0.82}" />
        ${isSelected ? svgText(x, y - 14, entry.player.name || entry.player.player_id) : ""}
      </g>
    `;
  }).join("");

  refs.scatterChart.innerHTML = `
    <line x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}" class="axis-line" />
    <line x1="${pad}" y1="${height - pad}" x2="${pad}" y2="${pad}" class="axis-line" />
    ${svgText(width / 2, height - 10, "Embedding X")}
    ${svgText(16, height / 2, "Embedding Y", "chart-label", "start")}
    ${marks}
  `;

  refs.scatterChart.querySelectorAll(".scatter-node").forEach((node) => {
    node.addEventListener("click", () => {
      state.playerId = node.dataset.playerId;
      if (state.compareId === state.playerId) {
        state.compareId = state.overview.players.find((item) => item.player_id !== state.playerId)?.player_id || "";
      }
      renderSelects();
      renderDashboard();
    });
  });
}

function renderTrendChart(mainBundle, compareBundle) {
  const width = 520;
  const height = 300;
  const pad = 34;
  const mainValues = mainBundle?.trend?.values || [];
  const compareValues = compareBundle?.trend?.values || [];
  const all = [...mainValues, ...compareValues];
  const minValue = Math.min(...all, 0);
  const maxValue = Math.max(...all, 100);

  refs.trendChart.innerHTML = `
    ${buildLineSeries(mainValues, width, height, pad, minValue, maxValue, "line-main", "dot-main")}
    ${compareValues.length ? buildLineSeries(compareValues, width, height, pad, minValue, maxValue, "line-compare", "dot-compare") : ""}
    <line x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}" class="axis-line" />
    <line x1="${pad}" y1="${height - pad}" x2="${pad}" y2="${pad}" class="axis-line" />
  `;
}

function buildLineSeries(values, width, height, pad, minValue, maxValue, lineClass, dotClass) {
  const points = values.map((value, index) => {
    const x = mapRange(index, 0, Math.max(values.length - 1, 1), pad, width - pad);
    const y = mapRange(value, minValue, maxValue, height - pad, pad);
    return { x, y, value, step: index + 1 };
  });
  const polyline = points.map((point) => `${point.x},${point.y}`).join(" ");
  const dots = points.map((point) => `
    <circle cx="${point.x}" cy="${point.y}" r="4" class="${dotClass}" />
    ${svgText(point.x, point.y - 10, point.step)}
  `).join("");
  return `<polyline points="${polyline}" class="${lineClass}" />${dots}`;
}

function renderNetworkChart(mainBundle) {
  const width = 420;
  const height = 320;
  const center = { x: 210, y: 150 };
  const neighbors = mainBundle?.similarity?.similar_players || [];
  const mainName = mainBundle?.player?.name || mainBundle?.player?.player_id || "-";

  const nodes = neighbors.map((playerId, index) => {
    const angle = (-Math.PI / 2) + (index / Math.max(neighbors.length, 1)) * Math.PI * 2;
    const point = pointOnCircle(center.x, center.y, 110, angle);
    const name = state.overview.playersById[playerId]?.name || playerId;
    return {
      playerId,
      name,
      point,
    };
  });

  const links = nodes.map((node) => `
    <line x1="${center.x}" y1="${center.y}" x2="${node.point.x}" y2="${node.point.y}" class="network-link" />
  `).join("");

  const neighborNodes = nodes.map((node) => `
    <g>
      <circle cx="${node.point.x}" cy="${node.point.y}" r="18" class="node-neighbor" />
      ${svgText(node.point.x, node.point.y + 34, compactName(node.name))}
    </g>
  `).join("");

  refs.networkChart.innerHTML = `
    ${links}
    <circle cx="${center.x}" cy="${center.y}" r="26" class="node-center" />
    ${svgText(center.x, center.y + 50, compactName(mainName))}
    ${neighborNodes}
  `;
}

function compactName(name) {
  const parts = String(name || "").split(" ").filter(Boolean);
  if (parts.length <= 1) {
    return String(name || "");
  }
  return `${parts[0][0]}. ${parts[parts.length - 1]}`;
}

function renderCompareChart(mainBundle, compareBundle) {
  const width = 520;
  const height = 280;
  const pad = 40;
  if (!compareBundle?.player) {
    refs.compareChart.innerHTML = svgText(width / 2, height / 2, "选择一个对比球员后显示差值图");
    return;
  }

  const stats = [
    ["offense_score", "OFF"],
    ["shooting_score", "SHT"],
    ["playmaking_score", "PLY"],
    ["rebounding_score", "REB"],
    ["defense_score", "DEF"],
    ["durability_score", "DUR"],
  ];
  const diffs = stats.map(([stat, label]) => ({
    stat,
    label,
    value: metricValue(mainBundle, stat) - metricValue(compareBundle, stat),
  }));
  const maxAbs = Math.max(...diffs.map((item) => Math.abs(item.value)), 0.2);
  const centerX = width / 2;
  const band = 36;

  const bars = diffs.map((item, index) => {
    const y = 40 + index * band;
    const barWidth = mapRange(Math.abs(item.value), 0, maxAbs, 0, 180);
    const x = item.value >= 0 ? centerX : centerX - barWidth;
    const cls = item.value >= 0 ? "compare-positive" : "compare-negative";
    return `
      ${svgText(84, y + 6, item.label, "chart-label", "start")}
      <rect x="${x}" y="${y - 12}" width="${barWidth}" height="24" rx="6" class="${cls}" />
      ${svgText(centerX + (item.value >= 0 ? barWidth + 24 : -barWidth - 24), y + 5, item.value.toFixed(2), "chart-label")}
    `;
  }).join("");

  refs.compareChart.innerHTML = `
    <line x1="${centerX}" y1="${pad}" x2="${centerX}" y2="${height - pad}" class="axis-line" />
    ${bars}
  `;
}

function renderExplanation(bundle) {
  const raw = bundleRawStats(bundle);
  const topScores = scoreMetrics
    .map(([key, label]) => ({ key, label, value: metricValue(bundle, key) }))
    .sort((left, right) => right.value - left.value)
    .slice(0, 3);
  refs.explanationCard.innerHTML = `
    <p>${escapeHtml(bundle?.explanation?.explanation || "暂无解释性文本。")}</p>
    <div class="feature-summary">
      ${topScores.map((item) => `
        <div>
          <span>${item.label}</span>
          <strong>${Math.round(item.value * 100)}</strong>
        </div>
      `).join("")}
    </div>
    <div class="raw-summary">
      ${Object.entries(rawMetricLabels).map(([key, label]) => `
        <span><b>${label}</b>${key.includes("pct") ? formatPct(raw[key]) : formatNumber(raw[key], key === "age" || key === "games_played" ? 0 : 1)}</span>
      `).join("")}
    </div>
  `;
}

function renderDashboard() {
  if (!state.overview || !state.playerId) {
    return;
  }
  const mainBundle = getPlayerBundle(state.playerId);
  const compareBundle = state.compareId ? getPlayerBundle(state.compareId) : null;
  renderPlayerCard(mainBundle);
  renderExplanation(mainBundle);
  renderRadarChart(mainBundle, compareBundle && compareBundle.player?.player_id ? compareBundle : null);
  renderScatterChart(state.playerId);
  renderTrendChart(mainBundle, compareBundle && compareBundle.player?.player_id ? compareBundle : null);
  renderNetworkChart(mainBundle);
  renderCompareChart(mainBundle, compareBundle && compareBundle.player?.player_id ? compareBundle : null);
}

function mapRange(value, inMin, inMax, outMin, outMax) {
  if (inMax === inMin) {
    return (outMin + outMax) / 2;
  }
  return round(outMin + ((value - inMin) / (inMax - inMin)) * (outMax - outMin));
}

function round(value) {
  return Math.round(value * 1000) / 1000;
}

refs.reloadButton.addEventListener("click", () => {
  loadOverview().catch((error) => {
    setStatus(`加载失败: ${error.message}`);
  });
});

refs.playerSelect.addEventListener("change", () => {
  state.playerId = refs.playerSelect.value;
  if (state.playerId === state.compareId) {
    state.compareId = state.overview.players.find((item) => item.player_id !== state.playerId)?.player_id || "";
    refs.compareSelect.value = state.compareId;
  }
  renderDashboard();
});

refs.compareSelect.addEventListener("change", () => {
  state.compareId = refs.compareSelect.value || "";
  renderDashboard();
});

loadOverview().catch((error) => {
  setStatus(`加载失败: ${error.message}`);
});
