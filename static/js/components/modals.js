import { escapeHtml, formatDateTime, formatINR, nowDateTimeLocal } from "../format.js";
import { CATEGORY_COLORS, CATEGORY_ICON_KEYS, icon } from "../icons.js";
import { store } from "../store.js";

function modalRoot() {
  return document.getElementById("modal-root");
}

export function closeModal() {
  const root = modalRoot();
  if (root) root.innerHTML = "";
}

function showModal(title, bodyHtml, { onMount } = {}) {
  const root = modalRoot();
  if (!root) return;
  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop" role="dialog" aria-modal="true">
      <div class="modal-panel">
        <div class="modal-header">
          <h3 class="modal-title">${escapeHtml(title)}</h3>
          <button class="icon-btn" id="modal-close-btn" aria-label="Close modal">${icon("x", 18)}</button>
        </div>
        ${bodyHtml}
      </div>
    </div>
  `;
  root.querySelector("#modal-close-btn")?.addEventListener("click", closeModal);
  root.querySelector("#modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "modal-backdrop") closeModal();
  });
  if (onMount) onMount(root.querySelector(".modal-panel"));
}

function showDuplicateConfirm(existing, onConfirm) {
  showModal(
    "Possible Duplicate Transaction",
    `
    <div class="form-grid">
      <div class="alert alert-warning">
        ${icon("alert-triangle", 20)}
        <div>
          <strong>A matching transaction already exists on this date:</strong><br/>
          ${escapeHtml(existing.description)} — <span class="num">${formatINR(existing.amount)}</span>
          (${escapeHtml(formatDateTime(existing.occurred_at))})
        </div>
      </div>
      <p style="margin:0;color:var(--text-secondary);font-size:0.9rem;">
        Do you want to save this transaction anyway, or cancel to prevent a duplicate?
      </p>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="dup-cancel">Cancel</button>
        <button type="button" class="btn btn-primary" id="dup-save-anyway">Save Anyway</button>
      </div>
    </div>
    `,
    {
      onMount(panel) {
        panel.querySelector("#dup-cancel").addEventListener("click", closeModal);
        panel.querySelector("#dup-save-anyway").addEventListener("click", async () => {
          await onConfirm();
        });
      },
    }
  );
}

export function openQuickAddModal() {
  showModal(
    "Quick Action",
    `
    <div class="form-grid">
      <button class="btn btn-primary" id="qa-expense" style="justify-content:flex-start;">
        ${icon("plus", 18)} Add Expense
      </button>
      <button class="btn btn-success" id="qa-income" style="justify-content:flex-start;">
        ${icon("arrow-down-left", 18)} Add Money (Income)
      </button>
      <button class="btn btn-savings" id="qa-save" style="justify-content:flex-start;">
        ${icon("piggy-bank", 18)} Transfer to Savings
      </button>
      <button class="btn btn-secondary" id="qa-withdraw" style="justify-content:flex-start;">
        ${icon("arrow-up-right", 18)} Withdraw from Savings
      </button>
      <button class="btn btn-secondary" id="qa-cat" style="justify-content:flex-start;">
        ${icon("tag", 18)} Add New Category
      </button>
    </div>
    `,
    {
      onMount(panel) {
        panel.querySelector("#qa-expense").addEventListener("click", () => openExpenseModal());
        panel.querySelector("#qa-income").addEventListener("click", () => openIncomeModal());
        panel.querySelector("#qa-save").addEventListener("click", () => openSavingsModal({ mode: "savings_transfer" }));
        panel.querySelector("#qa-withdraw").addEventListener("click", () => openSavingsModal({ mode: "savings_withdrawal" }));
        panel.querySelector("#qa-cat").addEventListener("click", () => openCategoryModal());
      },
    }
  );
}

export function openExpenseModal({ categoryId = null, tx = null } = {}) {
  const categories = store.state?.categories || [];
  const defaultCatId = tx?.category_id || categoryId || categories[0]?.id || "";
  const isEdit = Boolean(tx);

  showModal(
    isEdit ? "Edit Expense" : "Add Expense",
    `
    <form id="expense-form" class="form-grid">
      <div class="field-group">
        <label class="field-label" for="exp-category">Category</label>
        <select class="select" id="exp-category" required>
          ${categories
            .map(
              (c) =>
                `<option value="${escapeHtml(c.id)}" ${c.id === defaultCatId ? "selected" : ""}>${escapeHtml(
                  c.name
                )} (Rem: ${formatINR(c.remaining)})</option>`
            )
            .join("")}
        </select>
      </div>
      <div class="field-row-2">
        <div class="field-group">
          <label class="field-label" for="exp-amount">Amount (₹)</label>
          <input class="input num" id="exp-amount" type="number" step="0.01" min="0.01" placeholder="e.g. 250" value="${
            tx ? tx.amount : ""
          }" required />
        </div>
        <div class="field-group">
          <label class="field-label" for="exp-date">Date &amp; Time</label>
          <input class="input" id="exp-date" type="datetime-local" value="${escapeHtml(
            tx ? tx.occurred_at.slice(0, 16) : nowDateTimeLocal(store.selectedMonth)
          )}" required />
        </div>
      </div>
      <div class="field-group">
        <label class="field-label" for="exp-desc">Description</label>
        <input class="input" id="exp-desc" type="text" maxlength="160" placeholder="e.g. Lunch, Metro card recharge" value="${escapeHtml(
          tx?.description || ""
        )}" required />
      </div>
      <div class="field-group">
        <label class="field-label" for="exp-notes">Notes (Optional)</label>
        <textarea class="textarea" id="exp-notes" rows="2" maxlength="500" placeholder="Optional details...">${escapeHtml(
          tx?.notes || ""
        )}</textarea>
      </div>
      <div id="exp-budget-warning"></div>
      <div id="exp-error"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="exp-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary" id="exp-submit">${isEdit ? "Update Expense" : "Save Expense"}</button>
      </div>
    </form>
    `,
    {
      onMount(panel) {
        const form = panel.querySelector("#expense-form");
        const catEl = panel.querySelector("#exp-category");
        const amtEl = panel.querySelector("#exp-amount");
        const warnEl = panel.querySelector("#exp-budget-warning");
        const errEl = panel.querySelector("#exp-error");
        const submitBtn = panel.querySelector("#exp-submit");

        const updateBudgetWarning = () => {
          const cat = categories.find((c) => c.id === catEl.value);
          const amt = Number(amtEl.value || 0);
          if (!cat || !amt || amt <= 0) {
            warnEl.innerHTML = "";
            return;
          }
          const prevImpact = isEdit && tx.category_id === cat.id ? tx.amount : 0;
          const projectedRemaining = cat.remaining + prevImpact - amt;
          if (projectedRemaining < 0) {
            warnEl.innerHTML = `
              <div class="alert alert-warning">
                ${icon("alert-triangle", 18)}
                <div>
                  <strong>Over budget warning:</strong> ${escapeHtml(cat.name)} will exceed its budget by
                  <span class="num">${formatINR(Math.abs(projectedRemaining))}</span>. You can still record this expense.
                </div>
              </div>
            `;
          } else {
            warnEl.innerHTML = "";
          }
        };

        catEl.addEventListener("change", updateBudgetWarning);
        amtEl.addEventListener("input", updateBudgetWarning);
        updateBudgetWarning();

        panel.querySelector("#exp-cancel").addEventListener("click", closeModal);
        setTimeout(() => amtEl.focus(), 40);

        const submitPayload = async (allowDuplicate = false) => {
          errEl.innerHTML = "";
          submitBtn.disabled = true;
          const payload = {
            type: "expense",
            category_id: catEl.value,
            amount: Number(amtEl.value),
            description: panel.querySelector("#exp-desc").value.trim(),
            occurred_at: panel.querySelector("#exp-date").value,
            notes: panel.querySelector("#exp-notes").value.trim(),
            allow_duplicate: allowDuplicate,
          };
          try {
            if (isEdit) {
              await store.updateTransaction(tx.id, payload);
              store.toast("Expense updated.", "success");
            } else {
              await store.createTransaction(payload);
              store.toast("Expense saved.", "success");
            }
            closeModal();
          } catch (err) {
            submitBtn.disabled = false;
            if (err.status === 409 && err.payload?.existing) {
              showDuplicateConfirm(err.payload.existing, () => submitPayload(true));
            } else {
              errEl.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
            }
          }
        };

        form.addEventListener("submit", (e) => {
          e.preventDefault();
          submitPayload(false);
        });
      },
    }
  );
}

export function openIncomeModal({ tx = null } = {}) {
  const isEdit = Boolean(tx);
  const sources = ["Salary", "Friends", "Refund", "Other"];
  const currentSource = tx?.source || "Salary";

  showModal(
    isEdit ? "Edit Money Received" : "Add Money (Income)",
    `
    <form id="income-form" class="form-grid">
      <div class="field-row-2">
        <div class="field-group">
          <label class="field-label" for="inc-source">Source</label>
          <select class="select" id="inc-source">
            ${sources
              .map(
                (s) =>
                  `<option value="${escapeHtml(s)}" ${s === currentSource ? "selected" : ""}>${escapeHtml(
                    s === "Friends" ? "Money from Friends" : s
                  )}</option>`
              )
              .join("")}
          </select>
        </div>
        <div class="field-group">
          <label class="field-label" for="inc-amount">Amount (₹)</label>
          <input class="input num" id="inc-amount" type="number" step="0.01" min="0.01" placeholder="e.g. 45000" value="${
            tx ? tx.amount : ""
          }" required />
        </div>
      </div>
      <div class="field-group">
        <label class="field-label" for="inc-date">Date &amp; Time</label>
        <input class="input" id="inc-date" type="datetime-local" value="${escapeHtml(
          tx ? tx.occurred_at.slice(0, 16) : nowDateTimeLocal(store.selectedMonth)
        )}" required />
      </div>
      <div class="field-group">
        <label class="field-label" for="inc-desc">Description</label>
        <input class="input" id="inc-desc" type="text" maxlength="160" placeholder="e.g. December Salary, UPI from Amit" value="${escapeHtml(
          tx?.description || ""
        )}" required />
      </div>
      <div class="field-group">
        <label class="field-label" for="inc-notes">Notes (Optional)</label>
        <textarea class="textarea" id="inc-notes" rows="2" maxlength="500" placeholder="Optional details...">${escapeHtml(
          tx?.notes || ""
        )}</textarea>
      </div>
      <div id="inc-error"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="inc-cancel">Cancel</button>
        <button type="submit" class="btn btn-success" id="inc-submit">${isEdit ? "Update Income" : "Add Money"}</button>
      </div>
    </form>
    `,
    {
      onMount(panel) {
        const form = panel.querySelector("#income-form");
        const errEl = panel.querySelector("#inc-error");
        const submitBtn = panel.querySelector("#inc-submit");
        panel.querySelector("#inc-cancel").addEventListener("click", closeModal);
        setTimeout(() => panel.querySelector("#inc-amount").focus(), 40);

        const submitPayload = async (allowDuplicate = false) => {
          errEl.innerHTML = "";
          submitBtn.disabled = true;
          const payload = {
            type: "income",
            source: panel.querySelector("#inc-source").value,
            amount: Number(panel.querySelector("#inc-amount").value),
            description: panel.querySelector("#inc-desc").value.trim(),
            occurred_at: panel.querySelector("#inc-date").value,
            notes: panel.querySelector("#inc-notes").value.trim(),
            allow_duplicate: allowDuplicate,
          };
          try {
            if (isEdit) {
              await store.updateTransaction(tx.id, payload);
              store.toast("Income updated.", "success");
            } else {
              await store.createTransaction(payload);
              store.toast("Money added to available balance.", "success");
            }
            closeModal();
          } catch (err) {
            submitBtn.disabled = false;
            if (err.status === 409 && err.payload?.existing) {
              showDuplicateConfirm(err.payload.existing, () => submitPayload(true));
            } else {
              errEl.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
            }
          }
        };

        form.addEventListener("submit", (e) => {
          e.preventDefault();
          submitPayload(false);
        });
      },
    }
  );
}

export function openSavingsModal({ mode = "savings_transfer", tx = null } = {}) {
  const isEdit = Boolean(tx);
  const type = tx?.type || mode;
  const isWithdraw = type === "savings_withdrawal";
  const availableBal = store.state?.summary?.available_balance || 0;
  const totalSavings = store.state?.summary?.all_time_savings || 0;

  showModal(
    isEdit ? (isWithdraw ? "Edit Savings Withdrawal" : "Edit Savings Transfer") : isWithdraw ? "Withdraw from Savings" : "Transfer to Savings",
    `
    <form id="savings-form" class="form-grid">
      <div class="alert alert-info">
        ${icon("piggy-bank", 18)}
        <div>
          ${
            isWithdraw
              ? `Accumulated savings available to withdraw: <strong class="num">${formatINR(totalSavings)}</strong>`
              : `Spendable balance: <strong class="num">${formatINR(availableBal)}</strong>. Savings transfers are not counted as expenses.`
          }
        </div>
      </div>
      <div class="field-row-2">
        <div class="field-group">
          <label class="field-label" for="sav-amount">Amount (₹)</label>
          <input class="input num" id="sav-amount" type="number" step="0.01" min="0.01" placeholder="e.g. 2000" value="${
            tx ? tx.amount : ""
          }" required />
        </div>
        <div class="field-group">
          <label class="field-label" for="sav-date">Date &amp; Time</label>
          <input class="input" id="sav-date" type="datetime-local" value="${escapeHtml(
            tx ? tx.occurred_at.slice(0, 16) : nowDateTimeLocal(store.selectedMonth)
          )}" required />
        </div>
      </div>
      <div class="field-group">
        <label class="field-label" for="sav-desc">Description</label>
        <input class="input" id="sav-desc" type="text" maxlength="160" placeholder="${
          isWithdraw ? "e.g. Medical emergency withdrawal" : "e.g. Monthly savings goal transfer"
        }" value="${escapeHtml(tx?.description || "")}" required />
      </div>
      <div class="field-group">
        <label class="field-label" for="sav-notes">Notes (Optional)</label>
        <textarea class="textarea" id="sav-notes" rows="2" maxlength="500">${escapeHtml(tx?.notes || "")}</textarea>
      </div>
      <div id="sav-warn"></div>
      <div id="sav-error"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="sav-cancel">Cancel</button>
        <button type="submit" class="btn ${isWithdraw ? "btn-primary" : "btn-savings"}" id="sav-submit">
          ${isEdit ? "Update Record" : isWithdraw ? "Withdraw Savings" : "Save to Savings"}
        </button>
      </div>
    </form>
    `,
    {
      onMount(panel) {
        const form = panel.querySelector("#savings-form");
        const amtEl = panel.querySelector("#sav-amount");
        const warnEl = panel.querySelector("#sav-warn");
        const errEl = panel.querySelector("#sav-error");
        const submitBtn = panel.querySelector("#sav-submit");
        panel.querySelector("#sav-cancel").addEventListener("click", closeModal);

        amtEl.addEventListener("input", () => {
          const val = Number(amtEl.value || 0);
          if (!isWithdraw && val > availableBal) {
            warnEl.innerHTML = `<div class="alert alert-warning">${icon("alert-triangle", 18)}<div>Transfer exceeds your current available balance (${formatINR(availableBal)}).</div></div>`;
          } else {
            warnEl.innerHTML = "";
          }
        });

        const submitPayload = async (allowDuplicate = false) => {
          errEl.innerHTML = "";
          submitBtn.disabled = true;
          const payload = {
            type,
            source: isWithdraw ? "Savings Withdrawal" : "Savings Deposit",
            amount: Number(amtEl.value),
            description: panel.querySelector("#sav-desc").value.trim(),
            occurred_at: panel.querySelector("#sav-date").value,
            notes: panel.querySelector("#sav-notes").value.trim(),
            allow_duplicate: allowDuplicate,
          };
          try {
            if (isEdit) {
              await store.updateTransaction(tx.id, payload);
              store.toast("Savings record updated.", "success");
            } else {
              await store.createTransaction(payload);
              store.toast(isWithdraw ? "Savings withdrawn to balance." : "Transferred to savings.", "success");
            }
            closeModal();
          } catch (err) {
            submitBtn.disabled = false;
            if (err.status === 409 && err.payload?.existing) {
              showDuplicateConfirm(err.payload.existing, () => submitPayload(true));
            } else {
              errEl.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
            }
          }
        };

        form.addEventListener("submit", (e) => {
          e.preventDefault();
          submitPayload(false);
        });
      },
    }
  );
}

export function openEditTransactionModal(tx) {
  if (!tx) return;
  if (tx.type === "income") return openIncomeModal({ tx });
  if (tx.type === "savings_transfer" || tx.type === "savings_withdrawal") return openSavingsModal({ tx });
  return openExpenseModal({ tx });
}

export function openDeleteTransactionModal(tx) {
  showModal(
    "Delete Transaction",
    `
    <div class="form-grid">
      <p style="margin:0;">Are you sure you want to delete <strong>${escapeHtml(tx.description)}</strong> (<span class="num">${formatINR(tx.amount)}</span>)?</p>
      <p style="margin:0;color:var(--text-muted);font-size:0.86rem;">Your balance, category budget, and reports will be recalculated automatically.</p>
      <div class="modal-actions">
        <button class="btn btn-secondary" id="del-cancel">Cancel</button>
        <button class="btn btn-danger" id="del-confirm">Delete</button>
      </div>
    </div>
    `,
    {
      onMount(panel) {
        panel.querySelector("#del-cancel").addEventListener("click", closeModal);
        panel.querySelector("#del-confirm").addEventListener("click", async () => {
          await store.deleteTransaction(tx.id);
          store.toast("Transaction deleted.", "success");
          closeModal();
        });
      },
    }
  );
}

export function openCategoryModal({ category = null } = {}) {
  const isEdit = Boolean(category);
  const categories = store.state?.categories || [];
  let selectedIcon = category?.icon || "tag";
  let selectedColor = category?.color || CATEGORY_COLORS[0];
  const existingPreset = (category?.presets || [])[0] || null;
  let hasFixedPay = Boolean(existingPreset);

  showModal(
    isEdit ? `Edit Category — ${category.name}` : "Add New Category",
    `
    <form id="cat-form" class="form-grid">
      <div class="field-row-2">
        <div class="field-group">
          <label class="field-label" for="cat-name">Category Name</label>
          <input class="input" id="cat-name" type="text" maxlength="40" value="${escapeHtml(category?.name || "")}" placeholder="e.g. Subscriptions" required />
        </div>
        <div class="field-group">
          <label class="field-label" for="cat-budget">Monthly Budget (₹)</label>
          <input class="input num" id="cat-budget" type="number" step="1" min="0" value="${category ? category.budget : 1000}" required />
        </div>
      </div>

      <div class="stepper-row">
        <button type="button" class="stepper-chip" data-delta="-500">-₹500</button>
        <button type="button" class="stepper-chip" data-delta="-100">-₹100</button>
        <button type="button" class="stepper-chip" data-delta="100">+₹100</button>
        <button type="button" class="stepper-chip" data-delta="500">+₹500</button>
        <button type="button" class="stepper-chip" data-delta="1000">+₹1,000</button>
      </div>

      <div class="field-group">
        <span class="field-label">Fixed Pay Amount?</span>
        <div class="pill-group">
          <button type="button" class="pill-btn ${!hasFixedPay ? "active" : ""}" data-fixed-choice="no">No</button>
          <button type="button" class="pill-btn ${hasFixedPay ? "active" : ""}" data-fixed-choice="yes">Yes</button>
        </div>
      </div>

      <div class="field-group" id="cat-fixed-wrap" style="display:${hasFixedPay ? "flex" : "none"};">
        <label class="field-label" for="cat-fixed-amount">Fixed Amount (₹)</label>
        <input class="input num" id="cat-fixed-amount" type="number" step="0.01" min="0.01" placeholder="e.g. 30" value="${
          existingPreset ? existingPreset.amount : ""
        }" />
      </div>

      ${
        isEdit
          ? `<label style="display:flex;align-items:center;gap:8px;font-size:0.84rem;color:var(--text-secondary);">
              <input type="checkbox" id="cat-apply-default" checked />
              Also use this budget for future months (does not affect actual bank balance or history)
            </label>`
          : ""
      }

      <div class="field-group">
        <span class="field-label">Icon</span>
        <div class="picker-grid" id="cat-icon-grid">
          ${CATEGORY_ICON_KEYS.map(
            (key) => `
              <button type="button" class="picker-cell ${key === selectedIcon ? "selected" : ""}" data-icon="${key}" title="${key}">
                ${icon(key, 17)}
              </button>`
          ).join("")}
        </div>
      </div>

      <div class="field-group">
        <span class="field-label">Color</span>
        <div class="color-grid" id="cat-color-grid">
          ${CATEGORY_COLORS.map(
            (col) => `
              <button type="button" class="color-swatch ${col === selectedColor ? "selected" : ""}" data-color="${col}" style="background:${col}" aria-label="${col}"></button>`
          ).join("")}
        </div>
      </div>

      <div id="cat-error"></div>

      <div class="modal-actions" style="justify-content:space-between;">
        ${
          isEdit && categories.length > 1
            ? `<button type="button" class="btn btn-ghost-danger btn-sm" id="cat-delete-btn">${icon("trash", 15)} Delete</button>`
            : `<span></span>`
        }
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-secondary" id="cat-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="cat-submit">${isEdit ? "Save Changes" : "Create Category"}</button>
        </div>
      </div>
    </form>
    `,
    {
      onMount(panel) {
        const budgetEl = panel.querySelector("#cat-budget");
        const errEl = panel.querySelector("#cat-error");
        const fixedWrap = panel.querySelector("#cat-fixed-wrap");
        const fixedInput = panel.querySelector("#cat-fixed-amount");
        panel.querySelector("#cat-cancel").addEventListener("click", closeModal);

        panel.querySelectorAll("[data-fixed-choice]").forEach((btn) => {
          btn.addEventListener("click", () => {
            hasFixedPay = btn.dataset.fixedChoice === "yes";
            panel.querySelectorAll("[data-fixed-choice]").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            fixedWrap.style.display = hasFixedPay ? "flex" : "none";
            if (hasFixedPay) setTimeout(() => fixedInput.focus(), 20);
          });
        });

        panel.querySelectorAll(".stepper-chip").forEach((btn) => {
          btn.addEventListener("click", () => {
            const delta = Number(btn.dataset.delta || 0);
            const next = Math.max(0, Number(budgetEl.value || 0) + delta);
            budgetEl.value = String(next);
          });
        });

        panel.querySelectorAll("#cat-icon-grid .picker-cell").forEach((cell) => {
          cell.addEventListener("click", () => {
            selectedIcon = cell.dataset.icon;
            panel.querySelectorAll("#cat-icon-grid .picker-cell").forEach((c) => c.classList.remove("selected"));
            cell.classList.add("selected");
          });
        });

        panel.querySelectorAll("#cat-color-grid .color-swatch").forEach((sw) => {
          sw.addEventListener("click", () => {
            selectedColor = sw.dataset.color;
            panel.querySelectorAll("#cat-color-grid .color-swatch").forEach((c) => c.classList.remove("selected"));
            sw.classList.add("selected");
          });
        });

        const delBtn = panel.querySelector("#cat-delete-btn");
        if (delBtn && category) {
          delBtn.addEventListener("click", () => openDeleteCategoryModal(category));
        }

        panel.querySelector("#cat-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          errEl.innerHTML = "";
          const fixedAmount = Number(fixedInput.value);
          if (hasFixedPay && (!fixedAmount || fixedAmount <= 0)) {
            errEl.innerHTML = `<div class="form-error">Please enter a fixed amount greater than ₹0, or select No.</div>`;
            return;
          }
          const payload = {
            name: panel.querySelector("#cat-name").value.trim(),
            budget: Number(budgetEl.value),
            icon: selectedIcon,
            color: selectedColor,
          };
          if (isEdit) {
            payload.apply_default = panel.querySelector("#cat-apply-default")?.checked ?? true;
          } else if (hasFixedPay) {
            payload.fixed_amount = fixedAmount;
          }
          try {
            if (isEdit) {
              await store.updateCategory(category.id, payload);
              if (hasFixedPay) {
                await store.setFixedPayAmount(category, fixedAmount);
              } else if (existingPreset) {
                await store.clearFixedPayAmount(category);
              }
              store.toast("Category updated.", "success");
            } else {
              await store.createCategory(payload);
              store.toast("Category created.", "success");
            }
            closeModal();
          } catch (err) {
            errEl.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
          }
        });
      },
    }
  );
}

function openDeleteCategoryModal(category) {
  const others = (store.state?.categories || []).filter((c) => c.id !== category.id);
  showModal(
    `Delete "${category.name}"`,
    `
    <div class="form-grid">
      <p style="margin:0;">How should existing transactions in <strong>${escapeHtml(category.name)}</strong> be handled?</p>
      <div class="field-group">
        <label class="field-label" for="reassign-sel">Move existing transactions to:</label>
        <select class="select" id="reassign-sel">
          ${others.map((o) => `<option value="${escapeHtml(o.id)}">${escapeHtml(o.name)}</option>`).join("")}
          <option value="__delete__">Delete all transactions in this category</option>
        </select>
      </div>
      <div class="modal-actions">
        <button class="btn btn-secondary" id="delcat-cancel">Cancel</button>
        <button class="btn btn-danger" id="delcat-confirm">Delete Category</button>
      </div>
    </div>
    `,
    {
      onMount(panel) {
        panel.querySelector("#delcat-cancel").addEventListener("click", closeModal);
        panel.querySelector("#delcat-confirm").addEventListener("click", async () => {
          const val = panel.querySelector("#reassign-sel").value;
          try {
            if (val === "__delete__") {
              await store.deleteCategory(category.id, { deleteTransactions: true });
            } else {
              await store.deleteCategory(category.id, { reassignTo: val });
            }
            store.toast(`Category "${category.name}" deleted.`, "success");
            closeModal();
          } catch (err) {
            store.toast(err.message, "danger");
          }
        });
      },
    }
  );
}

export function openSettingsModal() {
  const settings = store.state?.settings || {};
  const summary = store.state?.summary || {};
  showModal(
    "Balances, Targets & Data Backup",
    `
    <div class="form-grid">
      <form id="settings-form" class="form-grid">
        <div class="field-row-2">
          <div class="field-group">
            <label class="field-label" for="set-opening-bal">Opening Bank Balance (₹)</label>
            <input class="input num" id="set-opening-bal" type="number" step="0.01" value="${settings.opening_balance ?? 0}" required />
          </div>
          <div class="field-group">
            <label class="field-label" for="set-opening-sav">Opening Savings (₹)</label>
            <input class="input num" id="set-opening-sav" type="number" step="0.01" min="0" value="${settings.opening_savings ?? 0}" required />
          </div>
        </div>
        <div class="field-group">
          <label class="field-label" for="set-sav-target">Monthly Savings Target (₹)</label>
          <input class="input num" id="set-sav-target" type="number" step="1" min="0" value="${summary.savings_target ?? 4000}" required />
        </div>
        <div id="set-error"></div>
        <button type="submit" class="btn btn-primary">Save Balance &amp; Target Settings</button>
      </form>

      <hr style="border:none;border-top:1px solid var(--border-subtle);margin:4px 0;" />

      <div class="field-group">
        <span class="field-label">Backup &amp; Export</span>
        <div class="field-row-2">
          <a class="btn btn-secondary" href="/api/backup" download>${icon("download", 16)} Backup JSON</a>
          <a class="btn btn-secondary" href="/api/export/csv?month=${encodeURIComponent(store.selectedMonth)}" download>${icon("download", 16)} Export CSV</a>
        </div>
        <a class="btn btn-secondary" href="/api/export/llm?month=${encodeURIComponent(store.selectedMonth)}&download=1" download style="margin-top:4px;">
          ${icon("download", 16)} Export Compact LLM Digest (.txt)
        </a>
      </div>

      <div class="field-group">
        <label class="field-label" for="restore-file">Restore from JSON Backup</label>
        <input class="input" id="restore-file" type="file" accept=".json,application/json" />
      </div>

      <hr style="border:none;border-top:1px solid var(--border-subtle);margin:4px 0;" />

      <div class="field-row-2">
        <button type="button" class="btn btn-secondary btn-sm" id="load-demo-btn">Load Sample Data</button>
        <button type="button" class="btn btn-ghost-danger btn-sm" id="reset-all-btn">Reset All Data</button>
      </div>
    </div>
    `,
    {
      onMount(panel) {
        const errEl = panel.querySelector("#set-error");
        panel.querySelector("#settings-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          errEl.innerHTML = "";
          try {
            await store.updateSettings({
              opening_balance: Number(panel.querySelector("#set-opening-bal").value),
              opening_savings: Number(panel.querySelector("#set-opening-sav").value),
              savings_target: Number(panel.querySelector("#set-sav-target").value),
            });
            store.toast("Settings saved.", "success");
            closeModal();
          } catch (err) {
            errEl.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
          }
        });

        panel.querySelector("#restore-file").addEventListener("change", async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          try {
            const text = await file.text();
            const parsed = JSON.parse(text);
            const res = await store.restoreBackup(parsed);
            store.toast(`Restored ${res.transactions} transactions & ${res.categories} categories.`, "success");
            closeModal();
          } catch (err) {
            store.toast(`Restore failed: ${err.message}`, "danger");
          }
        });

        panel.querySelector("#load-demo-btn").addEventListener("click", async () => {
          await store.loadDemoData();
          store.toast("Sample Indian budget data loaded for this month.", "success");
          closeModal();
        });

        panel.querySelector("#reset-all-btn").addEventListener("click", async () => {
          await store.clearAllData();
          store.toast("All transactions cleared and default categories restored.", "info");
          closeModal();
        });
      },
    }
  );
}

export function openPresetModal(category) {
  const existing = (category?.presets || [])[0] || null;
  showModal(
    `Fixed Amount — ${category.name}`,
    `
    <form id="preset-form" class="form-grid">
      <div class="field-group">
        <label class="field-label" for="pre-amount">Amount (₹)</label>
        <input class="input num" id="pre-amount" type="number" step="0.01" min="0.01" placeholder="e.g. 30" value="${
          existing ? existing.amount : ""
        }" required />
      </div>
      <div id="pre-error"></div>
      <div class="modal-actions" style="justify-content:space-between;">
        ${
          existing
            ? `<button type="button" class="btn btn-ghost-danger btn-sm" id="pre-remove">Remove</button>`
            : `<span></span>`
        }
        <div style="display:flex;gap:8px;">
          <button type="button" class="btn btn-secondary" id="pre-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary" id="pre-submit">Save</button>
        </div>
      </div>
    </form>
    `,
    {
      onMount(panel) {
        const amtEl = panel.querySelector("#pre-amount");
        const errEl = panel.querySelector("#pre-error");
        const submitBtn = panel.querySelector("#pre-submit");
        setTimeout(() => amtEl.focus(), 40);
        panel.querySelector("#pre-cancel").addEventListener("click", closeModal);

        panel.querySelector("#pre-remove")?.addEventListener("click", async () => {
          await store.clearFixedPayAmount(category);
          store.toast("Fixed amount removed.", "info");
          closeModal();
        });

        panel.querySelector("#preset-form").addEventListener("submit", async (e) => {
          e.preventDefault();
          errEl.innerHTML = "";
          submitBtn.disabled = true;
          try {
            await store.setFixedPayAmount(category, Number(amtEl.value));
            store.toast(`Fixed pay saved for ${category.name}.`, "success");
            closeModal();
          } catch (err) {
            submitBtn.disabled = false;
            errEl.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
          }
        });
      },
    }
  );
}

export function openResetCategoryModal(category) {
  showModal(
    `Reset ${category.name} Budget`,
    `
    <div class="form-grid">
      <p style="margin:0;color:var(--text-secondary);font-size:0.9rem;">
        Spent this month: <strong class="num">${formatINR(category.spent)}</strong>
      </p>
      <button type="button" class="btn btn-primary" id="rst-last">
        ${icon("rotate-ccw", 16)} Undo Last Entry Only
      </button>
      <button type="button" class="btn btn-ghost-danger" id="rst-all">
        ${icon("trash", 16)} Reset All Spent to ₹0
      </button>
      <div class="modal-actions">
        <button type="button" class="btn btn-secondary" id="rst-cancel">Cancel</button>
      </div>
    </div>
    `,
    {
      onMount(panel) {
        panel.querySelector("#rst-cancel").addEventListener("click", closeModal);
        panel.querySelector("#rst-last").addEventListener("click", async () => {
          const res = await store.resetCategorySpending(category.id, "last");
          store.toast(
            res.deleted_count > 0
              ? `Undid ${formatINR(res.deleted_amount)} from ${category.name}.`
              : "Nothing to undo.",
            "success"
          );
          closeModal();
        });
        panel.querySelector("#rst-all").addEventListener("click", async () => {
          const res = await store.resetCategorySpending(category.id, "all");
          store.toast(
            `Reset ${category.name} spending (cleared ${formatINR(res.deleted_amount)}).`,
            "success"
          );
          closeModal();
        });
      },
    }
  );
}
