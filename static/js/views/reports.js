import { renderCategoryDonut, renderDailyTrendChart } from "../charts.js";
import { escapeHtml, formatINR, formatMonthLabel, progressClass } from "../format.js";
import { icon } from "../icons.js";
import { store } from "../store.js";
import { openSettingsModal } from "../components/modals.js";

export function renderReports(container, state) {
  const { summary, categories, highest_category: highest, daily_trends: dailyTrends, month, month_transactions: monthTx } = state;
  const incomeTx = (monthTx || []).filter((t) => t.type === "income");
  const sortedCategories = [...categories].sort((a, b) => b.spent - a.spent);
  const netCashflow = summary.monthly_income - summary.monthly_spent;

  container.innerHTML = `
    <div class="section-header">
      <div>
        <h1 class="section-title">Monthly Report — ${escapeHtml(formatMonthLabel(month))}</h1>
        <p class="section-subtitle">Switch months at the top to view previous months' reports</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <a class="btn btn-secondary btn-sm" href="/api/export/csv?month=${encodeURIComponent(month)}" download>${icon("download", 15)} Export Month CSV</a>
        <button class="btn btn-secondary btn-sm" id="rep-backup-btn">${icon("upload", 15)} Backup / Restore</button>
      </div>
    </div>

    <section class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-head"><span>Total Income</span></div>
        <div class="kpi-value num" style="color:var(--success)">${formatINR(summary.monthly_income)}</div>
        <div class="kpi-meta">Prev month: <span class="num">${formatINR(summary.prev_month_income)}</span></div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head"><span>Total Expenses</span></div>
        <div class="kpi-value num" style="color:var(--danger)">${formatINR(summary.monthly_spent)}</div>
        <div class="kpi-meta">Prev month: <span class="num">${formatINR(summary.prev_month_spent)}</span></div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head"><span>Net Cashflow</span></div>
        <div class="kpi-value num" style="color:${netCashflow >= 0 ? "var(--success)" : "var(--danger)"}">${formatINR(netCashflow)}</div>
        <div class="kpi-meta">Income minus expenses</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head"><span>Net Saved (${escapeHtml(formatMonthLabel(month).split(" ")[0])})</span></div>
        <div class="kpi-value num" style="color:var(--savings)">${formatINR(summary.monthly_net_savings)}</div>
        <div class="kpi-meta">Total savings: <span class="num">${formatINR(summary.total_savings)}</span></div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head"><span>Remaining Balance</span></div>
        <div class="kpi-value num">${formatINR(summary.available_balance)}</div>
        <div class="kpi-meta">End of ${escapeHtml(formatMonthLabel(month))}</div>
      </div>

      <div class="kpi-card">
        <div class="kpi-head"><span>Highest Category</span></div>
        <div class="kpi-value" style="font-size:1.05rem;">${highest ? escapeHtml(highest.name) : "—"}</div>
        <div class="kpi-meta num">${highest ? `${formatINR(highest.spent)} (${highest.usage_percent}% of budget)` : "No expenses yet"}</div>
      </div>
    </section>

    <div class="reports-grid">
      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Category-wise Spending</h2>
            <p class="section-subtitle">Share of total monthly expenses</p>
          </div>
        </div>
        ${renderCategoryDonut(categories, summary.monthly_spent)}
      </section>

      <section class="card">
        <div class="card-header">
          <div>
            <h2 class="card-title">Daily Spending Trends</h2>
            <p class="section-subtitle">Day-by-day expenses across ${escapeHtml(formatMonthLabel(month))}</p>
          </div>
        </div>
        ${renderDailyTrendChart(dailyTrends)}
      </section>
    </div>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Category Budget Performance</h2>
          <p class="section-subtitle">Click any category to drill down into its transactions</p>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${sortedCategories
          .map((cat) => {
            const pctClamped = Math.min(100, Math.max(0, cat.usage_percent));
            return `
              <div class="tx-item" style="cursor:pointer;flex-direction:column;align-items:stretch;gap:8px;" data-report-cat="${escapeHtml(cat.id)}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                  <div style="display:flex;align-items:center;gap:10px;">
                    <div class="cat-icon-box" style="width:34px;height:34px;background:${escapeHtml(cat.color)}1c;color:${escapeHtml(cat.color)}">
                      ${icon(cat.icon, 17)}
                    </div>
                    <div>
                      <div style="font-weight:700;font-size:0.92rem;">${escapeHtml(cat.name)}</div>
                      <div style="font-size:0.76rem;color:var(--text-muted);">${cat.tx_count} transaction${cat.tx_count === 1 ? "" : "s"}</div>
                    </div>
                  </div>
                  <div class="num" style="text-align:right;font-size:0.86rem;">
                    <strong>${formatINR(cat.spent)}</strong> / ${formatINR(cat.budget)}
                    <div style="font-size:0.75rem;color:${cat.remaining < 0 ? "var(--danger)" : "var(--success)"};">
                      ${cat.remaining < 0 ? `Over by ${formatINR(Math.abs(cat.remaining))}` : `Left ${formatINR(cat.remaining)}`} (${cat.usage_percent}%)
                    </div>
                  </div>
                </div>
                <div class="progress-track">
                  <div class="progress-fill ${progressClass(cat.usage_percent)}" style="width:${pctClamped}%"></div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
    </section>

    <section class="card">
      <div class="card-header">
        <div>
          <h2 class="card-title">Income History (${escapeHtml(formatMonthLabel(month))})</h2>
          <p class="section-subtitle">${incomeTx.length} income record${incomeTx.length === 1 ? "" : "s"} totaling <strong class="num">${formatINR(summary.monthly_income)}</strong></p>
        </div>
      </div>
      ${
        incomeTx.length === 0
          ? `<div class="empty-state" style="padding:20px;">No income recorded in ${escapeHtml(formatMonthLabel(month))}.</div>`
          : `<div class="legend-list">
              ${incomeTx
                .map(
                  (t) => `
                  <div class="legend-row">
                    <div>
                      <strong>${escapeHtml(t.description)}</strong>
                      <span class="badge badge-success" style="margin-left:6px;">${escapeHtml(t.source || "Income")}</span>
                    </div>
                    <strong class="num" style="color:var(--success)">+${formatINR(t.amount)}</strong>
                  </div>`
                )
                .join("")}
            </div>`
      }
    </section>
  `;

  container.querySelector("#rep-backup-btn")?.addEventListener("click", openSettingsModal);
  container.querySelectorAll("[data-report-cat]").forEach((row) => {
    row.addEventListener("click", () => store.navigate("category", row.dataset.reportCat));
  });
}
