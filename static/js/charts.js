import { escapeHtml, formatINR } from "./format.js";

export function renderCategoryDonut(categories, totalSpent) {
  const active = categories.filter((c) => c.spent > 0).sort((a, b) => b.spent - a.spent);
  if (active.length === 0 || totalSpent <= 0) {
    return `<div class="empty-state" style="padding:20px 10px;">No expenses recorded this month to visualize.</div>`;
  }

  const size = 210;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 74;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segments = active.map((cat) => {
    const share = cat.spent / totalSpent;
    const dash = share * circumference;
    const seg = {
      cat,
      sharePct: Math.round(share * 1000) / 10,
      dash,
      offset,
    };
    offset += dash;
    return seg;
  });

  const svg = `
    <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex-shrink:0;" role="img" aria-label="Category spending distribution">
      <circle cx="${cx}" cy="${cy}" r="${radius}" fill="none" stroke="var(--bg-surface-2)" stroke-width="26"></circle>
      ${segments
        .map(
          (s) => `
          <circle
            cx="${cx}"
            cy="${cy}"
            r="${radius}"
            fill="none"
            stroke="${escapeHtml(s.cat.color)}"
            stroke-width="26"
            stroke-dasharray="${s.dash.toFixed(2)} ${circumference.toFixed(2)}"
            stroke-dashoffset="${(-s.offset).toFixed(2)}"
            transform="rotate(-90 ${cx} ${cy})"
          >
            <title>${escapeHtml(s.cat.name)}: ${formatINR(s.cat.spent)} (${s.sharePct}%)</title>
          </circle>`
        )
        .join("")}
      <text x="${cx}" y="${cy - 6}" text-anchor="middle" fill="var(--text-muted)" font-size="11" font-weight="600">TOTAL SPENT</text>
      <text x="${cx}" y="${cy + 16}" text-anchor="middle" fill="var(--text-primary)" font-size="16" font-weight="800">${escapeHtml(formatINR(totalSpent))}</text>
    </svg>
  `;

  const legend = `
    <div class="legend-list">
      ${segments
        .map(
          (s) => `
          <div class="legend-row">
            <div class="legend-left">
              <span class="legend-swatch" style="background:${escapeHtml(s.cat.color)}"></span>
              <span style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(s.cat.name)}</span>
            </div>
            <div class="num" style="display:flex;gap:8px;align-items:center;">
              <span style="color:var(--text-muted);font-size:0.78rem;">${s.sharePct}%</span>
              <strong>${formatINR(s.cat.spent)}</strong>
            </div>
          </div>`
        )
        .join("")}
    </div>
  `;

  return `<div class="donut-wrap">${svg}${legend}</div>`;
}

export function renderDailyTrendChart(dailyTrends) {
  if (!dailyTrends || dailyTrends.length === 0) {
    return `<div class="empty-state">No daily data available.</div>`;
  }
  const maxAmt = Math.max(...dailyTrends.map((d) => d.amount), 100);
  const width = Math.max(560, dailyTrends.length * 20);
  const height = 210;
  const padL = 48;
  const padR = 14;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const step = plotW / dailyTrends.length;
  const barW = Math.max(8, Math.min(14, step - 5));

  const gridLines = [0, 0.5, 1].map((ratio) => {
    const y = padT + plotH * (1 - ratio);
    const val = Math.round(maxAmt * ratio);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${width - padR}" y2="${y.toFixed(1)}" stroke="var(--border-subtle)" stroke-dasharray="3 3" />
      <text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--text-muted)" font-size="10">₹${val >= 1000 ? `${(val / 1000).toFixed(1)}k` : val}</text>
    `;
  });

  const bars = dailyTrends
    .map((d, i) => {
      const h = d.amount > 0 ? Math.max(4, (d.amount / maxAmt) * plotH) : 2;
      const x = padL + i * step + (step - barW) / 2;
      const y = padT + plotH - h;
      const fill = d.amount > 0 ? "var(--brand)" : "var(--border-subtle)";
      const label = d.day === 1 || d.day % 5 === 0 || d.day === dailyTrends.length ? d.day : "";
      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="4" fill="${fill}">
            <title>${escapeHtml(d.date)}: ${formatINR(d.amount)}</title>
          </rect>
          ${
            label
              ? `<text x="${(x + barW / 2).toFixed(1)}" y="${height - 8}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${label}</text>`
              : ""
          }
        </g>
      `;
    })
    .join("");

  return `
    <div class="chart-scroll">
      <svg width="100%" viewBox="0 0 ${width} ${height}" style="min-width:520px;display:block;" role="img" aria-label="Daily spending trend chart">
        ${gridLines.join("")}
        ${bars}
      </svg>
    </div>
  `;
}
