import { escapeHtml, formatDateTime, formatINR, txTypeMeta } from "../format.js";
import { icon } from "../icons.js";

export function renderTxItem(tx, { showCategoryBadge = true } = {}) {
  const meta = txTypeMeta(tx);
  const badgeText = tx.type === "expense" ? (tx.category_name || "Expense") : meta.label;
  return `
    <div class="tx-item" data-tx-id="${escapeHtml(tx.id)}">
      <div class="tx-left">
        <div class="cat-icon-box" style="background:${meta.color}1a;color:${meta.color}">
          ${icon(meta.icon, 18)}
        </div>
        <div class="tx-info">
          <div class="tx-desc">${escapeHtml(tx.description)}</div>
          <div class="tx-sub">
            ${showCategoryBadge ? `<span class="badge ${meta.badge}">${escapeHtml(badgeText)}</span>` : ""}
            <span>${escapeHtml(formatDateTime(tx.occurred_at))}</span>
          </div>
          ${tx.notes ? `<div class="tx-notes">${escapeHtml(tx.notes)}</div>` : ""}
        </div>
      </div>
      <div class="tx-right">
        <div class="tx-amount num ${escapeHtml(tx.type)}">${meta.sign}${formatINR(tx.amount)}</div>
        <div class="tx-actions">
          <button class="mini-action-btn" data-action="edit-tx" data-id="${escapeHtml(tx.id)}" title="Edit transaction" aria-label="Edit transaction">
            ${icon("edit", 14)}
          </button>
          <button class="mini-action-btn delete" data-action="delete-tx" data-id="${escapeHtml(tx.id)}" title="Delete transaction" aria-label="Delete transaction">
            ${icon("trash", 14)}
          </button>
        </div>
      </div>
    </div>
  `;
}
