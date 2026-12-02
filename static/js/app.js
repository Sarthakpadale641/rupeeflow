import { formatMonthLabel, nextMonth, prevMonth } from "./format.js";
import { icon } from "./icons.js";
import { store } from "./store.js";
import {
  closeModal,
  openExpenseModal,
  openIncomeModal,
  openQuickAddModal,
  openSavingsModal,
  openSettingsModal,
} from "./components/modals.js";
import { renderDashboard } from "./views/dashboard.js";
import { renderCategoryDetail } from "./views/categoryDetail.js";
import { renderTransactions } from "./views/transactions.js";
import { renderSavings } from "./views/savings.js";
import { renderReports } from "./views/reports.js";

function buildMonthOptions(availableMonths, selectedMonth) {
  const set = new Set([...(availableMonths || []), selectedMonth, prevMonth(selectedMonth), nextMonth(selectedMonth)]);
  return Array.from(set).sort().reverse();
}

function renderShell(state) {
  const app = document.getElementById("app");
  if (!app || !state) return;

  const { view, categoryId } = store.route;
  const activeNav = view === "category" ? "dashboard" : view;
  const months = buildMonthOptions(state.available_months, state.month);
  const isDark = state.settings?.theme === "dark";

  app.innerHTML = `
    <div class="app-layout">
      <aside class="sidebar" aria-label="Main navigation">
        <div class="brand-mark" style="padding:4px 6px;">
          <div class="brand-badge">${icon("wallet", 18)}</div>
          <div>
            <div>RupeeFlow</div>
            <div style="font-size:0.72rem;font-weight:500;color:var(--text-muted);">Personal Budget</div>
          </div>
        </div>

        <nav class="sidebar-nav">
          <button class="sidebar-link ${activeNav === "dashboard" ? "active" : ""}" data-nav="dashboard">
            ${icon("home", 18)} <span>Dashboard</span>
          </button>
          <button class="sidebar-link ${activeNav === "transactions" ? "active" : ""}" data-nav="transactions">
            ${icon("list", 18)} <span>Transactions</span>
          </button>
          <button class="sidebar-link ${activeNav === "savings" ? "active" : ""}" data-nav="savings">
            ${icon("piggy-bank", 18)} <span>Savings</span>
          </button>
          <button class="sidebar-link ${activeNav === "reports" ? "active" : ""}" data-nav="reports">
            ${icon("pie-chart", 18)} <span>Reports</span>
          </button>
        </nav>

        <div class="sidebar-quick">
          <button class="btn btn-primary" id="side-add-expense">${icon("plus", 16)} Add Expense</button>
          <button class="btn btn-success" id="side-add-income">${icon("arrow-down-left", 16)} Add Money</button>
          <button class="btn btn-secondary" id="side-add-savings">${icon("piggy-bank", 16)} Save Money</button>
        </div>
      </aside>

      <div class="main-column">
        <header class="topbar">
          <div class="brand-mark">
            <div class="brand-badge">${icon("wallet", 18)}</div>
            <span>RupeeFlow</span>
          </div>

          <div class="month-switcher" aria-label="Month selector">
            <button class="month-nav-btn" id="month-prev-btn" title="Previous month" aria-label="Previous month">
              ${icon("chevron-left", 17)}
            </button>
            <select class="month-select" id="month-select" aria-label="Select month">
              ${months
                .map(
                  (m) =>
                    `<option value="${m}" ${m === state.month ? "selected" : ""}>${formatMonthLabel(m)}</option>`
                )
                .join("")}
            </select>
            <button class="month-nav-btn" id="month-next-btn" title="Next month" aria-label="Next month">
              ${icon("chevron-right", 17)}
            </button>
          </div>

          <div class="topbar-actions">
            <button class="icon-btn" id="theme-toggle-btn" title="Toggle light/dark mode" aria-label="Toggle theme">
              ${icon(isDark ? "sun" : "moon", 18)}
            </button>
            <button class="icon-btn" id="settings-btn" title="Balances, targets & backup" aria-label="Open settings and backup">
              ${icon("settings", 18)}
            </button>
          </div>
        </header>

        <main id="page-content" class="page-container"></main>
      </div>
    </div>

    <nav class="bottom-nav" aria-label="Mobile navigation">
      <button class="bottom-nav-btn ${activeNav === "dashboard" ? "active" : ""}" data-nav="dashboard">
        ${icon("home", 18)} <span>Home</span>
      </button>
      <button class="bottom-nav-btn ${activeNav === "transactions" ? "active" : ""}" data-nav="transactions">
        ${icon("list", 18)} <span>History</span>
      </button>
      <button class="bottom-nav-btn fab-center" id="mobile-quick-add" aria-label="Quick add">
        ${icon("plus", 22)}
      </button>
      <button class="bottom-nav-btn ${activeNav === "savings" ? "active" : ""}" data-nav="savings">
        ${icon("piggy-bank", 18)} <span>Savings</span>
      </button>
      <button class="bottom-nav-btn ${activeNav === "reports" ? "active" : ""}" data-nav="reports">
        ${icon("pie-chart", 18)} <span>Reports</span>
      </button>
    </nav>
  `;

  app.querySelectorAll("[data-nav]").forEach((btn) => {
    btn.addEventListener("click", () => store.navigate(btn.dataset.nav));
  });

  app.querySelector("#side-add-expense")?.addEventListener("click", () => openExpenseModal());
  app.querySelector("#side-add-income")?.addEventListener("click", () => openIncomeModal());
  app.querySelector("#side-add-savings")?.addEventListener("click", () => openSavingsModal({ mode: "savings_transfer" }));
  app.querySelector("#mobile-quick-add")?.addEventListener("click", openQuickAddModal);

  app.querySelector("#month-prev-btn")?.addEventListener("click", () => store.setMonth(prevMonth(state.month)));
  app.querySelector("#month-next-btn")?.addEventListener("click", () => store.setMonth(nextMonth(state.month)));
  app.querySelector("#month-select")?.addEventListener("change", (e) => store.setMonth(e.target.value));
  app.querySelector("#theme-toggle-btn")?.addEventListener("click", () => store.toggleTheme());
  app.querySelector("#settings-btn")?.addEventListener("click", openSettingsModal);

  const page = app.querySelector("#page-content");
  if (view === "category" && categoryId) {
    renderCategoryDetail(page, state, categoryId);
  } else if (view === "transactions") {
    renderTransactions(page, state);
  } else if (view === "savings") {
    renderSavings(page, state);
  } else if (view === "reports") {
    renderReports(page, state);
  } else {
    renderDashboard(page, state);
  }
}

store.subscribe((s) => {
  if (s.state) renderShell(s.state);
});

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal();
});

store.refresh().catch((err) => {
  const app = document.getElementById("app");
  if (app) {
    app.innerHTML = `<div class="loading-screen"><p>Could not connect to budget server: ${err.message}</p><button class="btn btn-primary" onclick="location.reload()">Retry</button></div>`;
  }
});
