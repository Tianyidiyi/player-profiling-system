const state = {
  apiBase: "http://127.0.0.1:8000/api/v1",
  overview: null,
  playerId: null,
  compareId: null,
  playerSearch: "",
  compareSearch: "",
};

const chartColors = ["#2d7a73", "#b96a33", "#436ee8", "#8f385a", "#6d53d6"];
const scoreMetrics = [
  ["offense_score", "攻势"],
  ["playmaking_score", "组织"],
  ["rebounding_score", "篮板"],
  ["defense_score", "防守"],
  ["shooting_score", "投射"],
  ["durability_score", "耐久"],
  ["ball_security_score", "控失误"],
  ["versatility_score", "全能"],
];

const rawMetricLabels = {
  games_played: "出场",
  minutes: "分钟",
  fg_pct: "FG%",
  three_pct: "3P%",
  ft_pct: "FT%",
  offensive_rebounds: "ORB",
  defensive_rebounds: "DRB",
  steals: "STL",
  blocks: "BLK",
  turnovers: "TOV",
  age: "年龄",
};

const refs = {
  apiBase: document.getElementById("api-base"),
  reloadButton: document.getElementById("reload-button"),
  playerSearch: document.getElementById("player-search"),
  playerSelect: document.getElementById("player-select"),
  compareSearch: document.getElementById("compare-search"),
  compareSelect: document.getElementById("compare-select"),
  statusText: document.getElementById("status-text"),
  heroSpotlight: document.getElementById("hero-spotlight"),
  heroRival: document.getElementById("hero-rival"),
  playerCard: document.getElementById("profile-section"),
  explanationCard: document.getElementById("explanation-card"),
  radarChart: document.getElementById("radar-chart"),
  radarNotes: document.getElementById("radar-notes"),
  scatterChart: document.getElementById("scatter-chart"),
  scatterNotes: document.getElementById("scatter-notes"),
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
  const mainPlayers = filterPlayers(players, state.playerSearch);
  const comparePlayers = filterPlayers(players, state.compareSearch);
  const mainOptions = mainPlayers
    .map((player) => `<option value="${player.player_id}">${player.name || player.player_id}</option>`)
    .join("");
  const compareOptions = comparePlayers
    .map((player) => `<option value="${player.player_id}">${player.name || player.player_id}</option>`)
    .join("");
  refs.playerSelect.innerHTML = mainOptions || `<option value="">没有匹配球员</option>`;
  refs.compareSelect.innerHTML = `<option value="">不对比</option>${compareOptions}`;

  if (!mainPlayers.length) {
    state.playerId = null;
  } else if (!mainPlayers.some((item) => item.player_id === state.playerId)) {
    state.playerId = mainPlayers[0].player_id;
  }
  if (!comparePlayers.length) {
    state.compareId = "";
  } else if (state.compareId && !comparePlayers.some((item) => item.player_id === state.compareId)) {
    state.compareId = comparePlayers.find((item) => item.player_id !== state.playerId)?.player_id || "";
  }
  refs.playerSelect.value = state.playerId || "";
  refs.compareSelect.value = state.compareId || "";
}

function filterPlayers(players, query) {
  const text = String(query || "").trim().toLowerCase();
  if (!text) {
    return players;
  }
  return players.filter((player) => {
    const haystack = `${player.name || ""} ${player.team || ""} ${player.position || ""}`.toLowerCase();
    return haystack.includes(text);
  });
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

function compactStatLine(bundle) {
  const raw = bundleRawStats(bundle);
  return `${formatNumber(raw.points)} 分 / ${formatNumber(raw.assists)} 助 / ${formatNumber(raw.rebounds)} 板`;
}

function scorePercent(bundle, key) {
  return `${Math.round(clamp01(metricValue(bundle, key)) * 100)}`;
}

function topScoreLabel(bundle) {
  const top = scoreMetrics
    .map(([key, label]) => ({ key, label, value: metricValue(bundle, key) }))
    .sort((left, right) => right.value - left.value)[0];
  return top ? `${top.label} ${Math.round(top.value * 100)}` : "-";
}

function renderHeroSpotlight(mainBundle, compareBundle) {
  if (!mainBundle?.player) {
    refs.heroSpotlight.innerHTML = `<p class="empty-state">暂无主球员数据。</p>`;
    refs.heroRival.innerHTML = `<p class="empty-state">暂无对比球员数据。</p>`;
    return;
  }

  const mainPlayer = mainBundle.player;
  const mainRaw = bundleRawStats(mainBundle);
  const latestTrend = mainBundle?.trend?.values?.[mainBundle.trend.values.length - 1] ?? 0;
  refs.heroSpotlight.innerHTML = `
    <div class="spotlight-header">
      <div>
        <span class="section-kicker">Primary Dossier</span>
        <h2 class="spotlight-name">${escapeHtml(mainPlayer.name || mainPlayer.player_id)}</h2>
        <p class="spotlight-meta">${escapeHtml(mainPlayer.team || "Unknown Team")} · ${escapeHtml(mainPlayer.position || mainBundle.feature?.position || "-")} · 年龄 ${formatNumber(mainRaw.age, 0)} · 赛季 ${mainPlayer.season}</p>
      </div>
      <div class="cluster-seal">
        <span>Cluster</span>
        <strong>#${mainBundle?.cluster?.cluster_id ?? "-"}</strong>
      </div>
    </div>
    <p class="spotlight-copy">
      当前专题页以 ${topScoreLabel(mainBundle)} 为主叙事线，结合 ${formatNumber(mainRaw.minutes)} 分钟出场、${formatNumber(mainRaw.games_played, 0)} 场样本和趋势序列，呈现该球员在本组样本中的风格定位。
    </p>
    <div class="spotlight-numbers">
      <div class="marquee-stat"><span>Points</span><strong>${formatNumber(mainRaw.points)}</strong></div>
      <div class="marquee-stat"><span>Assists</span><strong>${formatNumber(mainRaw.assists)}</strong></div>
      <div class="marquee-stat"><span>Rebounds</span><strong>${formatNumber(mainRaw.rebounds)}</strong></div>
    </div>
  `;

  if (!compareBundle?.player) {
    refs.heroRival.innerHTML = `
      <span class="eyeline">Comparison Brief</span>
      <h3 class="spotlight-name" style="font-size:42px">等待选择对比球员</h3>
      <p class="rival-copy">选择一名对比对象后，这里会生成一段针对性简介，并用 3 个关键数字做简报。</p>
    `;
    return;
  }

  const comparePlayer = compareBundle.player;
  const compareRaw = bundleRawStats(compareBundle);
  refs.heroRival.innerHTML = `
    <div class="rival-header">
      <div>
        <span class="eyeline">Comparison Brief</span>
        <h3 class="spotlight-name" style="font-size:46px">${escapeHtml(comparePlayer.name || comparePlayer.player_id)}</h3>
        <p class="rival-meta">${escapeHtml(comparePlayer.team || "Unknown Team")} · ${escapeHtml(comparePlayer.position || compareBundle.feature?.position || "-")} · 年龄 ${formatNumber(compareRaw.age, 0)}</p>
      </div>
      <div class="rival-vs">VS</div>
    </div>
    <p class="rival-copy">
      对位参考以 ${compactStatLine(compareBundle)} 为统计切面，当前最高能力为 ${topScoreLabel(compareBundle)}，可用于与主球员观察角色重叠和风格分歧。
    </p>
    <div class="rival-statline">
      <div><span>Trend</span><strong>${formatNumber(compareBundle?.trend?.values?.[compareBundle.trend.values.length - 1] ?? 0)}</strong></div>
      <div><span>Minutes</span><strong>${formatNumber(compareRaw.minutes)}</strong></div>
      <div><span>FG%</span><strong>${formatPct(compareRaw.fg_pct)}</strong></div>
    </div>
  `;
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
    <p class="eyebrow">Scouting Plate</p>
    <h2 class="player-name">${escapeHtml(player.name || player.player_id)}</h2>
    <p class="player-meta">
      ${escapeHtml(player.team || "Unknown Team")} · ${escapeHtml(player.position || bundle.feature?.position || "-")} ·
      年龄 ${formatNumber(raw.age, 0)} · 赛季 ${player.season}
    </p>
    <p class="player-summary">
      本卡以主球员的基础产出、聚类归属和 8 项能力评分作为球探摘要，便于快速锁定他在当前样本中的功能角色。
    </p>
    <div class="badge-row">
      <div class="badge"><label>Cluster</label><strong>#${cluster?.cluster_id ?? "-"}</strong></div>
      <div class="badge"><label>Trend</label><strong>${Number(latestTrend).toFixed(1)}</strong></div>
      <div class="badge"><label>Vector</label><strong>${state.overview.analytics?.feature_summary?.vector_size || "-"}D</strong></div>
    </div>
    <div class="stat-grid">
      <div class="stat-pill"><label>得分</label><strong>${formatNumber(raw.points)}</strong></div>
      <div class="stat-pill"><label>助攻</label><strong>${formatNumber(raw.assists)}</strong></div>
      <div class="stat-pill"><label>篮板</label><strong>${formatNumber(raw.rebounds)}</strong></div>
      <div class="stat-pill"><label>出场 / 时间</label><strong>${formatNumber(raw.games_played, 0)} / ${formatNumber(raw.minutes)}</strong></div>
      <div class="stat-pill"><label>投篮三项</label><strong>${formatPct(raw.fg_pct)} · ${formatPct(raw.three_pct)} · ${formatPct(raw.ft_pct)}</strong></div>
      <div class="stat-pill"><label>防守数据</label><strong>${formatNumber(raw.steals)} STL · ${formatNumber(raw.blocks)} BLK</strong></div>
    </div>
    <div class="score-strip">
      ${scoreMetrics.map(([key, label]) => `
        <div>
          <span>${label}</span>
          <strong>${scorePercent(bundle, key)}</strong>
          <small>/100</small>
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

function svgRect(x, y, width, height, className, rx = 10) {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" class="${className}" />`;
}

function renderRadarChart(mainBundle, compareBundle) {
  const width = 420;
  const height = 320;
  const centerX = 210;
  const centerY = 164;
  const radius = 98;
  const metrics = featureRadarMetrics(mainBundle);
  const compareMetrics = compareBundle ? featureRadarMetrics(compareBundle) : null;
  const rings = [0.25, 0.5, 0.75, 1];

  const polygons = rings.map((ring) => {
    const points = metrics
      .map((_, index) => pointOnCircle(centerX, centerY, radius * ring, angleForIndex(index, metrics.length)))
      .map((point) => `${point.x},${point.y}`)
      .join(" ");
    return `<polygon points="${points}" class="radar-band radar-band-${Math.round(ring * 100)}" />`;
  }).join("");

  const axes = metrics.map((metric, index) => {
    const end = pointOnCircle(centerX, centerY, radius, angleForIndex(index, metrics.length));
    const labelPoint = pointOnCircle(centerX, centerY, radius + 28, angleForIndex(index, metrics.length));
    const valuePoint = pointOnCircle(centerX, centerY, radius + 44, angleForIndex(index, metrics.length));
    return `
      <line x1="${centerX}" y1="${centerY}" x2="${end.x}" y2="${end.y}" class="axis-line" />
      <circle cx="${end.x}" cy="${end.y}" r="2.2" class="axis-cap" />
      ${svgText(labelPoint.x, labelPoint.y, metric.label)}
      ${svgText(valuePoint.x, valuePoint.y, `${Math.round(metric.value * 100)}`, "metric-value-chip")}
    `;
  }).join("");

  const mainPolygon = polygonFromValues(metrics, centerX, centerY, radius, "series-main");
  const comparePolygon = compareMetrics ? polygonFromValues(compareMetrics, centerX, centerY, radius, "series-compare") : "";
  const mainNodes = nodeDotsFromValues(metrics, centerX, centerY, radius, "radar-node-main");
  const compareNodes = compareMetrics ? nodeDotsFromValues(compareMetrics, centerX, centerY, radius, "radar-node-compare") : "";
  const ringLabels = rings.map((ring, index) => svgText(centerX, centerY - (radius * ring) + 4, `${Math.round(ring * 100)}`, "radar-ring-label")).join("");
  const legend = `
    <g transform="translate(80 288)">
      <circle cx="0" cy="0" r="6" class="radar-node-main" />
      ${svgText(16, 4, compactName(mainBundle?.player?.name || "主球员"), "chart-label", "start")}
      ${compareBundle?.player ? `
        <circle cx="120" cy="0" r="6" class="radar-node-compare" />
        ${svgText(136, 4, compactName(compareBundle.player.name || "对比球员"), "chart-label", "start")}
      ` : ""}
    </g>
  `;

  refs.radarChart.innerHTML = `
    <rect x="0" y="0" width="${width}" height="${height}" fill="transparent"></rect>
    ${polygons}
    ${ringLabels}
    ${axes}
    ${comparePolygon}
    ${mainPolygon}
    ${compareNodes}
    ${mainNodes}
    <circle cx="${centerX}" cy="${centerY}" r="4" class="radar-core" />
    ${legend}
  `;
}

function renderRadarNotes(mainBundle, compareBundle) {
  const ordered = scoreMetrics
    .map(([key, label]) => ({ key, label, value: metricValue(mainBundle, key) }))
    .sort((left, right) => right.value - left.value);
  const topThree = ordered.slice(0, 3);
  const bottomTwo = ordered.slice(-2).reverse();
  const matchup = compareBundle?.player
    ? scoreMetrics
        .map(([key, label]) => ({
          label,
          delta: metricValue(mainBundle, key) - metricValue(compareBundle, key),
        }))
        .sort((left, right) => Math.abs(right.delta) - Math.abs(left.delta))
        .slice(0, 2)
    : [];

  refs.radarNotes.innerHTML = `
    <div class="note-block">
      <span class="note-kicker">Top Scores</span>
      <div class="mini-score-grid">
        ${topThree.map((item) => `
          <div class="mini-score-card">
            <strong>${item.label}</strong>
            <span>${Math.round(item.value * 100)}</span>
          </div>
        `).join("")}
      </div>
    </div>
    <div class="note-block">
      <span class="note-kicker">Need Support</span>
      <div class="bullet-note-list">
        ${bottomTwo.map((item) => `
          <div class="bullet-note-item">
            <strong>${item.label}</strong>
            <span>${Math.round(item.value * 100)} / 100</span>
          </div>
        `).join("")}
      </div>
    </div>
    <div class="note-block">
      <span class="note-kicker">Matchup Read</span>
      <p class="note-copy">
        ${compareBundle?.player
          ? matchup.map((item) => `${item.label}${item.delta >= 0 ? "+" : ""}${Math.round(item.delta * 100)}`).join(" · ")
          : "未选择对比球员时，雷达图主要展示主球员在八项能力上的结构。"}
      </p>
    </div>
  `;
}

function polygonFromValues(metrics, centerX, centerY, radius, className) {
  const points = metrics
    .map((metric, index) => pointOnCircle(centerX, centerY, radius * metric.value, angleForIndex(index, metrics.length)))
    .map((point) => `${point.x},${point.y}`)
    .join(" ");
  return `<polygon points="${points}" class="${className}" />`;
}

function nodeDotsFromValues(metrics, centerX, centerY, radius, className) {
  return metrics
    .map((metric, index) => pointOnCircle(centerX, centerY, radius * metric.value, angleForIndex(index, metrics.length)))
    .map((point) => `<circle cx="${point.x}" cy="${point.y}" r="4.5" class="${className}" />`)
    .join("");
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

function renderScatterChart(selectedId, compareId) {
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
  const medianX = mapRange((minX + maxX) / 2, minX, maxX, pad, width - pad);
  const medianY = mapRange((minY + maxY) / 2, minY, maxY, height - pad, pad);

  const clusterBounds = Array.from(new Set(entries.map((entry) => entry.clusterId))).map((clusterId) => {
    const clusterEntries = entries.filter((entry) => entry.clusterId === clusterId);
    const mapped = clusterEntries.map((entry) => ({
      x: mapRange(entry.embedding[0], minX, maxX, pad, width - pad),
      y: mapRange(entry.embedding[1], minY, maxY, height - pad, pad),
    }));
    return {
      clusterId,
      count: clusterEntries.length,
      minX: Math.min(...mapped.map((item) => item.x)) - 12,
      maxX: Math.max(...mapped.map((item) => item.x)) + 12,
      minY: Math.min(...mapped.map((item) => item.y)) - 12,
      maxY: Math.max(...mapped.map((item) => item.y)) + 12,
    };
  });

  const marks = entries.map((entry) => {
    const x = mapRange(entry.embedding[0], minX, maxX, pad, width - pad);
    const y = mapRange(entry.embedding[1], minY, maxY, height - pad, pad);
    const color = chartColors[entry.clusterId % chartColors.length];
    const isSelected = entry.player.player_id === selectedId;
    const isCompare = compareId && entry.player.player_id === compareId;
    return `
      <g class="scatter-node" data-player-id="${entry.player.player_id}">
        <title>${escapeHtml(entry.player.name || entry.player.player_id)} · Cluster ${entry.clusterId}</title>
        ${isSelected ? `<circle cx="${x}" cy="${y}" r="15" class="scatter-halo" />` : ""}
        <circle cx="${x}" cy="${y}" r="${isSelected ? 9 : isCompare ? 7.5 : 6}" fill="${color}" opacity="${isSelected ? 1 : 0.78}" class="${isCompare ? "scatter-compare" : ""}" />
        ${isSelected ? svgText(x, y - 14, entry.player.name || entry.player.player_id) : ""}
        ${isCompare ? `<circle cx="${x}" cy="${y}" r="11" class="scatter-compare-ring" />` : ""}
      </g>
    `;
  }).join("");

  const selectedEntry = entries.find((entry) => entry.player.player_id === selectedId);
  const selectedStats = selectedEntry ? {
    x: Number(selectedEntry.embedding[0]).toFixed(2),
    y: Number(selectedEntry.embedding[1]).toFixed(2),
    cluster: selectedEntry.clusterId,
  } : null;

  refs.scatterChart.innerHTML = `
    <rect x="${pad}" y="${pad}" width="${width - pad * 2}" height="${height - pad * 2}" class="scatter-field" />
    <line x1="${medianX}" y1="${pad}" x2="${medianX}" y2="${height - pad}" class="scatter-crosshair" />
    <line x1="${pad}" y1="${medianY}" x2="${width - pad}" y2="${medianY}" class="scatter-crosshair" />
    ${clusterBounds.map((bound) => `
      <rect x="${bound.minX}" y="${bound.minY}" width="${bound.maxX - bound.minX}" height="${bound.maxY - bound.minY}" rx="20" class="scatter-boundary cluster-boundary-${bound.clusterId}" />
    `).join("")}
    <line x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}" class="axis-line" />
    <line x1="${pad}" y1="${height - pad}" x2="${pad}" y2="${pad}" class="axis-line" />
    ${svgText(width / 2, height - 10, "风格坐标 X")}
    ${svgText(16, height / 2, "风格坐标 Y", "chart-label", "start")}
    ${marks}
    ${chartColors.slice(0, 3).map((color, index) => `
      <circle cx="${pad + (index * 88)}" cy="24" r="6" fill="${color}" />
      ${svgText(pad + 18 + (index * 88), 28, `Cluster ${index}`, "chart-label", "start")}
      ${svgText(pad + 18 + (index * 88), 42, `${clusterBounds.find((item) => item.clusterId === index)?.count || 0} 人`, "mini-chart-label", "start")}
    `).join("")}
    ${selectedStats ? `
      <g transform="translate(360 16)">
        ${svgRect(0, 0, 140, 54, "chart-annotation-box", 12)}
        ${svgText(12, 18, "Selected Vector", "mini-chart-label", "start")}
        ${svgText(12, 34, `X ${selectedStats.x} / Y ${selectedStats.y}`, "chart-label", "start")}
        ${svgText(12, 48, `Cluster ${selectedStats.cluster}`, "chart-label", "start")}
      </g>
    ` : ""}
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

function renderScatterNotes(selectedId, compareId) {
  const entries = state.overview.players.map((player) => {
    const embedding = state.overview.embeddingsById[player.player_id]?.embedding || [0, 0];
    const clusterId = state.overview.clustersById[player.player_id]?.cluster_id || 0;
    return { player, embedding, clusterId };
  });
  const clusterCounts = Array.from({ length: 3 }, (_, clusterId) => ({
    clusterId,
    count: entries.filter((entry) => entry.clusterId === clusterId).length,
  }));
  const selectedEntry = entries.find((entry) => entry.player.player_id === selectedId);
  const compareEntry = entries.find((entry) => entry.player.player_id === compareId);

  refs.scatterNotes.innerHTML = `
    <div class="note-block">
      <span class="note-kicker">Cluster Density</span>
      <div class="cluster-chip-row">
        ${clusterCounts.map((item) => `
          <div class="cluster-chip">
            <i style="background:${chartColors[item.clusterId]}"></i>
            <strong>Cluster ${item.clusterId}</strong>
            <span>${item.count} 名球员</span>
          </div>
        `).join("")}
      </div>
    </div>
    <div class="note-block">
      <span class="note-kicker">Selected Position</span>
      <div class="bullet-note-list">
        <div class="bullet-note-item">
          <strong>${compactName(selectedEntry?.player?.name || "-")}</strong>
          <span>X ${Number(selectedEntry?.embedding?.[0] || 0).toFixed(2)} · Y ${Number(selectedEntry?.embedding?.[1] || 0).toFixed(2)}</span>
        </div>
        <div class="bullet-note-item">
          <strong>当前分群</strong>
          <span>Cluster ${selectedEntry?.clusterId ?? "-"}</span>
        </div>
      </div>
    </div>
    <div class="note-block">
      <span class="note-kicker">Reading</span>
      <p class="note-copy">
        ${compareEntry
          ? `对比对象 ${compactName(compareEntry.player.name)} 位于 Cluster ${compareEntry.clusterId}，可直接观察其与主球员在同群或跨群中的空间距离。`
          : "若继续选择对比球员，可通过空间距离与群组边界判断风格接近程度。"}
      </p>
    </div>
  `;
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
  const gridTicks = 4;
  const yGrid = Array.from({ length: gridTicks + 1 }, (_, index) => {
    const value = minValue + ((maxValue - minValue) * index) / gridTicks;
    const y = mapRange(value, minValue, maxValue, height - pad, pad);
    return { value, y };
  });
  const mainSeries = buildLineSeries(mainValues, width, height, pad, minValue, maxValue, "line-main", "dot-main", "area-main");
  const compareSeries = compareValues.length
    ? buildLineSeries(compareValues, width, height, pad, minValue, maxValue, "line-compare", "dot-compare", "area-compare")
    : null;
  const mainDelta = mainValues.length ? mainValues[mainValues.length - 1] - mainValues[0] : 0;
  const compareDelta = compareValues.length ? compareValues[compareValues.length - 1] - compareValues[0] : 0;

  refs.trendChart.innerHTML = `
    ${yGrid.map((tick) => `
      <line x1="${pad}" y1="${tick.y}" x2="${width - pad}" y2="${tick.y}" class="trend-grid-line" />
      ${svgText(10, tick.y + 4, tick.value.toFixed(0), "mini-chart-label", "start")}
    `).join("")}
    ${mainSeries.area}
    ${compareSeries ? compareSeries.area : ""}
    ${mainSeries.polyline}
    ${compareSeries ? compareSeries.polyline : ""}
    ${mainSeries.dots}
    ${compareSeries ? compareSeries.dots : ""}
    <line x1="${pad}" y1="${height - pad}" x2="${width - pad}" y2="${height - pad}" class="axis-line" />
    <line x1="${pad}" y1="${height - pad}" x2="${pad}" y2="${pad}" class="axis-line" />
    ${svgText(70, 20, `${compactName(mainBundle?.player?.name || "主球员")} ${mainDelta >= 0 ? "+" : ""}${mainDelta.toFixed(1)}`, "chart-label", "start")}
    ${compareBundle?.player ? svgText(70, 36, `${compactName(compareBundle.player.name)} ${compareDelta >= 0 ? "+" : ""}${compareDelta.toFixed(1)}`, "mini-chart-label trend-compare-label", "start") : ""}
  `;
}

function buildLineSeries(values, width, height, pad, minValue, maxValue, lineClass, dotClass, areaClass) {
  const points = values.map((value, index) => {
    const x = mapRange(index, 0, Math.max(values.length - 1, 1), pad, width - pad);
    const y = mapRange(value, minValue, maxValue, height - pad, pad);
    return { x, y, value, step: index + 1 };
  });
  const polyline = points.map((point) => `${point.x},${point.y}`).join(" ");
  const area = points.length
    ? `<path d="M ${points[0].x} ${height - pad} L ${points.map((point) => `${point.x} ${point.y}`).join(" L ")} L ${points[points.length - 1].x} ${height - pad} Z" class="${areaClass}" />`
    : "";
  const peakIndex = points.reduce((best, point, index) => point.value > (points[best]?.value ?? -Infinity) ? index : best, 0);
  const dots = points.map((point, index) => `
    <circle cx="${point.x}" cy="${point.y}" r="4" class="${dotClass}" />
    ${svgText(point.x, point.y - 10, point.step, index === peakIndex ? "trend-point-label trend-point-peak" : "trend-point-label")}
  `).join("");
  return {
    area,
    polyline: `<polyline points="${polyline}" class="${lineClass}" />`,
    dots,
  };
}

function renderNetworkChart(mainBundle) {
  const width = 420;
  const height = 320;
  const center = { x: 210, y: 156 };
  const neighbors = mainBundle?.similarity?.similar_players || [];
  const mainName = mainBundle?.player?.name || mainBundle?.player?.player_id || "-";

  const nodes = neighbors.map((playerId, index) => {
    const angle = (-Math.PI / 2) + (index / Math.max(neighbors.length, 1)) * Math.PI * 2;
    const point = pointOnCircle(center.x, center.y, 112 - index * 6, angle);
    const player = state.overview.playersById[playerId];
    const name = player?.name || playerId;
    return {
      playerId,
      name,
      player,
      point,
      rank: index + 1,
    };
  });

  const links = nodes.map((node) => `
    <line x1="${center.x}" y1="${center.y}" x2="${node.point.x}" y2="${node.point.y}" class="network-link rank-link-${node.rank}" />
  `).join("");

  const neighborNodes = nodes.map((node) => `
    <g>
      <circle cx="${node.point.x}" cy="${node.point.y}" r="${18 - (node.rank - 1)}" class="node-neighbor" />
      <circle cx="${node.point.x + 18}" cy="${node.point.y - 18}" r="10" class="rank-badge" />
      ${svgText(node.point.x + 18, node.point.y - 14, `${node.rank}`, "rank-badge-label")}
      ${svgText(node.point.x, node.point.y + 34, compactName(node.name))}
      ${svgText(node.point.x, node.point.y + 50, `${formatNumber(node.player?.stats?.points || 0)} PTS`, "mini-chart-label")}
    </g>
  `).join("");

  refs.networkChart.innerHTML = `
    <circle cx="${center.x}" cy="${center.y}" r="124" class="network-orbit" />
    <circle cx="${center.x}" cy="${center.y}" r="76" class="network-orbit inner-orbit" />
    ${links}
    <circle cx="${center.x}" cy="${center.y}" r="36" class="node-center-outer" />
    <circle cx="${center.x}" cy="${center.y}" r="28" class="node-center" />
    ${svgText(center.x, center.y + 50, compactName(mainName))}
    ${svgText(center.x, center.y + 66, "核心节点", "mini-chart-label")}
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
    ["offense_score", "攻势"],
    ["shooting_score", "投射"],
    ["playmaking_score", "组织"],
    ["rebounding_score", "篮板"],
    ["defense_score", "防守"],
    ["durability_score", "耐久"],
  ];
  const rows = stats.map(([stat, label]) => ({
    stat,
    label,
    mainValue: metricValue(mainBundle, stat),
    compareValue: metricValue(compareBundle, stat),
    value: metricValue(mainBundle, stat) - metricValue(compareBundle, stat),
  }));
  const maxAbs = Math.max(...rows.map((item) => Math.abs(item.value)), 0.2);
  const centerX = width / 2;
  const band = 38;
  const halfBar = 144;

  const bars = rows.map((item, index) => {
    const y = 60 + index * band;
    const mainWidth = mapRange(item.mainValue, 0, 1, 0, halfBar);
    const compareWidth = mapRange(item.compareValue, 0, 1, 0, halfBar);
    const deltaClass = item.value >= 0 ? "compare-positive-text" : "compare-negative-text";
    return `
      ${svgRect(centerX - halfBar, y - 12, halfBar * 2, 24, "compare-lane", 8)}
      <rect x="${centerX - mainWidth}" y="${y - 12}" width="${mainWidth}" height="24" rx="8" class="compare-main-bar" />
      <rect x="${centerX}" y="${y - 12}" width="${compareWidth}" height="24" rx="8" class="compare-other-bar" />
      ${svgText(96, y + 5, item.label, "chart-label", "start")}
      ${svgText(centerX - halfBar - 10, y + 5, `${Math.round(item.mainValue * 100)}`, "mini-chart-label", "end")}
      ${svgText(centerX + halfBar + 10, y + 5, `${Math.round(item.compareValue * 100)}`, "mini-chart-label", "start")}
      ${svgText(centerX, y + 5, `${item.value >= 0 ? "+" : ""}${item.value.toFixed(2)}`, `chart-label ${deltaClass}`)}
    `;
  }).join("");

  refs.compareChart.innerHTML = `
    ${svgText(centerX - 118, 24, compactName(mainBundle?.player?.name || "主球员"), "chart-label")}
    ${svgText(centerX + 118, 24, compactName(compareBundle?.player?.name || "对比球员"), "chart-label")}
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
    <p class="explanation-lead">${escapeHtml(bundle?.explanation?.explanation || "暂无解释性文本。")}</p>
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
        <span><b>${label}</b><em>${key.includes("pct") ? formatPct(raw[key]) : formatNumber(raw[key], key === "age" || key === "games_played" ? 0 : 1)}</em></span>
      `).join("")}
    </div>
  `;
}

function renderDashboard() {
  if (!state.overview || !state.playerId) {
    refs.playerCard.innerHTML = `<p class="empty-state">当前搜索条件下没有匹配球员。</p>`;
    refs.radarChart.innerHTML = "";
    refs.radarNotes.innerHTML = "";
    refs.scatterChart.innerHTML = "";
    refs.scatterNotes.innerHTML = "";
    refs.trendChart.innerHTML = "";
    refs.networkChart.innerHTML = "";
    refs.compareChart.innerHTML = "";
    refs.explanationCard.innerHTML = `<p class="empty-state">请调整搜索条件后再查看分析内容。</p>`;
    return;
  }
  const mainBundle = getPlayerBundle(state.playerId);
  const compareBundle = state.compareId ? getPlayerBundle(state.compareId) : null;
  renderHeroSpotlight(mainBundle, compareBundle && compareBundle.player?.player_id ? compareBundle : null);
  renderPlayerCard(mainBundle);
  renderExplanation(mainBundle);
  renderRadarChart(mainBundle, compareBundle && compareBundle.player?.player_id ? compareBundle : null);
  renderRadarNotes(mainBundle, compareBundle && compareBundle.player?.player_id ? compareBundle : null);
  renderScatterChart(state.playerId, compareBundle?.player?.player_id || "");
  renderScatterNotes(state.playerId, compareBundle?.player?.player_id || "");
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

refs.playerSearch.addEventListener("input", () => {
  state.playerSearch = refs.playerSearch.value;
  renderSelects();
  renderDashboard();
});

refs.playerSelect.addEventListener("change", () => {
  state.playerId = refs.playerSelect.value;
  if (state.playerId === state.compareId) {
    state.compareId = state.overview.players.find((item) => item.player_id !== state.playerId)?.player_id || "";
    refs.compareSelect.value = state.compareId;
  }
  renderDashboard();
});

refs.compareSearch.addEventListener("input", () => {
  state.compareSearch = refs.compareSearch.value;
  renderSelects();
  renderDashboard();
});

refs.compareSelect.addEventListener("change", () => {
  state.compareId = refs.compareSelect.value || "";
  renderDashboard();
});

loadOverview().catch((error) => {
  setStatus(`加载失败: ${error.message}`);
});
