"""SQLite database layer and financial calculation engine for Personal Budget Tracker."""

from __future__ import annotations

import csv
import io
import json
import math
import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Any

DEFAULT_DB_PATH = Path(__file__).resolve().parent / "budget_tracker.db"

DEFAULT_CATEGORIES: list[dict[str, Any]] = [
    {"id": "cat_metro", "name": "Metro", "icon": "train", "color": "#2563eb", "default_budget": 1500.0},
    {"id": "cat_bus", "name": "Bus", "icon": "bus", "color": "#0891b2", "default_budget": 800.0},
    {"id": "cat_rickshaw", "name": "Rickshaw", "icon": "rickshaw", "color": "#d97706", "default_budget": 600.0},
    {"id": "cat_food", "name": "Food", "icon": "utensils", "color": "#ea580c", "default_budget": 3000.0},
    {"id": "cat_girlfriend", "name": "Girlfriend", "icon": "heart", "color": "#e11d48", "default_budget": 2000.0},
    {"id": "cat_family", "name": "Family", "icon": "home", "color": "#7c3aed", "default_budget": 5000.0},
    {"id": "cat_shopping", "name": "Shopping", "icon": "shopping-bag", "color": "#db2777", "default_budget": 2000.0},
    {"id": "cat_medical", "name": "Medical", "icon": "heart-pulse", "color": "#dc2626", "default_budget": 1500.0},
    {"id": "cat_misc", "name": "Miscellaneous", "icon": "sparkles", "color": "#64748b", "default_budget": 1000.0},
    {"id": "cat_emergency", "name": "Emergency", "icon": "shield-alert", "color": "#b91c1c", "default_budget": 2000.0},
]

DEFAULT_SETTINGS: dict[str, str] = {
    "opening_balance": "0",
    "opening_savings": "0",
    "default_savings_target": "4000",
    "theme": "light",
}

VALID_TRANSACTION_TYPES = {
    "expense",
    "income",
    "savings_transfer",
    "savings_withdrawal",
}


class ValidationError(ValueError):
    """Raised when incoming request data fails validation."""


class DuplicateTransactionError(Exception):
    """Raised when a matching transaction already exists and wasn't confirmed."""

    def __init__(self, existing: dict[str, Any]) -> None:
        super().__init__("A similar transaction already exists on this date.")
        self.existing = existing


def current_month_str() -> str:
    return datetime.now().strftime("%Y-%m")


def now_iso() -> str:
    return datetime.now().strftime("%Y-%m-%dT%H:%M")


def parse_month(month: str | None) -> str:
    if not month:
        return current_month_str()
    try:
        datetime.strptime(month, "%Y-%m")
        return month
    except ValueError as exc:
        raise ValidationError("Month must be in YYYY-MM format.") from exc


def month_end_date(month: str) -> str:
    year, mon = map(int, month.split("-"))
    if mon == 12:
        next_first = date(year + 1, 1, 1)
    else:
        next_first = date(year, mon + 1, 1)
    last_day = next_first - timedelta(days=1)
    return last_day.strftime("%Y-%m-%d")


def month_days_count(month: str) -> int:
    return int(month_end_date(month).split("-")[2])


def prev_month_str(month: str) -> str:
    year, mon = map(int, month.split("-"))
    if mon == 1:
        return f"{year - 1:04d}-12"
    return f"{year:04d}-{mon - 1:02d}"


def normalize_occurred_at(value: str | None) -> tuple[str, str]:
    """Validate ISO date or datetime string and return (occurred_at, YYYY-MM)."""
    raw = (value or "").strip()
    if not raw:
        raw = now_iso()
    for fmt in ("%Y-%m-%dT%H:%M:%S", "%Y-%m-%dT%H:%M", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            dt = datetime.strptime(raw[:19], fmt)
            return dt.strftime("%Y-%m-%dT%H:%M"), dt.strftime("%Y-%m")
        except ValueError:
            continue
    try:
        d = datetime.strptime(raw[:10], "%Y-%m-%d")
        return d.strftime("%Y-%m-%dT12:00"), d.strftime("%Y-%m")
    except ValueError as exc:
        raise ValidationError("Invalid date/time format. Use YYYY-MM-DD or YYYY-MM-DDTHH:MM.") from exc


@contextmanager
def get_conn(db_path: Path | str = DEFAULT_DB_PATH):
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path | str = DEFAULT_DB_PATH) -> None:
    """Create tables and seed default categories/settings on first run."""
    with get_conn(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS categories (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                icon TEXT NOT NULL,
                color TEXT NOT NULL,
                default_budget REAL NOT NULL DEFAULT 0,
                is_pinned INTEGER NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS monthly_budgets (
                month TEXT NOT NULL,
                category_id TEXT NOT NULL,
                budget REAL NOT NULL CHECK(budget >= 0),
                PRIMARY KEY (month, category_id),
                FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS monthly_targets (
                month TEXT PRIMARY KEY,
                savings_target REAL NOT NULL CHECK(savings_target >= 0)
            );

            CREATE TABLE IF NOT EXISTS category_presets (
                id TEXT PRIMARY KEY,
                category_id TEXT NOT NULL,
                label TEXT NOT NULL,
                amount REAL NOT NULL CHECK(amount > 0),
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL CHECK(type IN ('expense', 'income', 'savings_transfer', 'savings_withdrawal')),
                amount REAL NOT NULL CHECK(amount > 0),
                category_id TEXT,
                source TEXT DEFAULT '',
                description TEXT NOT NULL,
                notes TEXT DEFAULT '',
                occurred_at TEXT NOT NULL,
                month TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
            );

            CREATE INDEX IF NOT EXISTS idx_tx_month ON transactions(month);
            CREATE INDEX IF NOT EXISTS idx_tx_category ON transactions(category_id);
            CREATE INDEX IF NOT EXISTS idx_tx_type ON transactions(type);
            CREATE INDEX IF NOT EXISTS idx_tx_occurred ON transactions(occurred_at);
            """
        )

        existing_cols = {r["name"] for r in conn.execute("PRAGMA table_info(categories)").fetchall()}
        if "is_pinned" not in existing_cols:
            conn.execute("ALTER TABLE categories ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0")

        for key, value in DEFAULT_SETTINGS.items():
            conn.execute(
                "INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)",
                (key, value),
            )

        existing_cats = conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
        if existing_cats == 0:
            ts = now_iso()
            for idx, cat in enumerate(DEFAULT_CATEGORIES):
                conn.execute(
                    """
                    INSERT INTO categories (id, name, icon, color, default_budget, sort_order, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    """,
                    (cat["id"], cat["name"], cat["icon"], cat["color"], cat["default_budget"], idx, ts),
                )


def _get_settings_dict(conn: sqlite3.Connection) -> dict[str, Any]:
    rows = conn.execute("SELECT key, value FROM settings").fetchall()
    raw = {row["key"]: row["value"] for row in rows}
    return {
        "opening_balance": round(float(raw.get("opening_balance", 0) or 0), 2),
        "opening_savings": round(float(raw.get("opening_savings", 0) or 0), 2),
        "default_savings_target": round(float(raw.get("default_savings_target", 4000) or 0), 2),
        "theme": raw.get("theme", "light") if raw.get("theme") in ("light", "dark") else "light",
    }


def _resolve_category_budget(conn: sqlite3.Connection, category_id: str, default_budget: float, month: str) -> float:
    row = conn.execute(
        "SELECT budget FROM monthly_budgets WHERE month = ? AND category_id = ?",
        (month, category_id),
    ).fetchone()
    if row is not None:
        return round(float(row["budget"]), 2)

    prior = conn.execute(
        """
        SELECT budget FROM monthly_budgets
        WHERE category_id = ? AND month < ?
        ORDER BY month DESC LIMIT 1
        """,
        (category_id, month),
    ).fetchone()
    if prior is not None:
        return round(float(prior["budget"]), 2)
    return round(float(default_budget), 2)


def _resolve_savings_target(conn: sqlite3.Connection, month: str, default_target: float) -> float:
    row = conn.execute(
        "SELECT savings_target FROM monthly_targets WHERE month = ?",
        (month,),
    ).fetchone()
    if row is not None:
        return round(float(row["savings_target"]), 2)

    prior = conn.execute(
        """
        SELECT savings_target FROM monthly_targets
        WHERE month < ?
        ORDER BY month DESC LIMIT 1
        """,
        (month,),
    ).fetchone()
    if prior is not None:
        return round(float(prior["savings_target"]), 2)
    return round(float(default_target), 2)


def _row_to_tx(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "type": row["type"],
        "amount": round(float(row["amount"]), 2),
        "category_id": row["category_id"],
        "category_name": row["category_name"] if "category_name" in row.keys() else None,
        "category_icon": row["category_icon"] if "category_icon" in row.keys() else None,
        "category_color": row["category_color"] if "category_color" in row.keys() else None,
        "source": row["source"] or "",
        "description": row["description"],
        "notes": row["notes"] or "",
        "occurred_at": row["occurred_at"],
        "month": row["month"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def _compute_total_savings_up_to(
    conn: sqlite3.Connection,
    opening_savings: float,
    month: str | None = None,
) -> float:
    if month:
        row = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN type = 'savings_transfer' THEN amount ELSE 0 END), 0) AS transfers,
                COALESCE(SUM(CASE WHEN type = 'savings_withdrawal' THEN amount ELSE 0 END), 0) AS withdrawals
            FROM transactions
            WHERE month <= ?
            """,
            (month,),
        ).fetchone()
    else:
        row = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN type = 'savings_transfer' THEN amount ELSE 0 END), 0) AS transfers,
                COALESCE(SUM(CASE WHEN type = 'savings_withdrawal' THEN amount ELSE 0 END), 0) AS withdrawals
            FROM transactions
            """
        ).fetchone()
    return round(opening_savings + float(row["transfers"]) - float(row["withdrawals"]), 2)


def _compute_available_balance_up_to(
    conn: sqlite3.Connection,
    opening_balance: float,
    month: str | None = None,
) -> float:
    """Available balance = Opening balance + Total income - Total expenses - Savings transfers + Savings withdrawals."""
    if month:
        row = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expenses,
                COALESCE(SUM(CASE WHEN type = 'savings_transfer' THEN amount ELSE 0 END), 0) AS transfers,
                COALESCE(SUM(CASE WHEN type = 'savings_withdrawal' THEN amount ELSE 0 END), 0) AS withdrawals
            FROM transactions
            WHERE month <= ?
            """,
            (month,),
        ).fetchone()
    else:
        row = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expenses,
                COALESCE(SUM(CASE WHEN type = 'savings_transfer' THEN amount ELSE 0 END), 0) AS transfers,
                COALESCE(SUM(CASE WHEN type = 'savings_withdrawal' THEN amount ELSE 0 END), 0) AS withdrawals
            FROM transactions
            """
        ).fetchone()
    return round(
        opening_balance
        + float(row["income"])
        - float(row["expenses"])
        - float(row["transfers"])
        + float(row["withdrawals"]),
        2,
    )


def get_app_state(db_path: Path | str = DEFAULT_DB_PATH, month: str | None = None) -> dict[str, Any]:
    """Return full hydrated dashboard, categories, savings, reports, and transactions for the month."""
    target_month = parse_month(month)
    prev_month = prev_month_str(target_month)

    with get_conn(db_path) as conn:
        settings = _get_settings_dict(conn)

        cat_rows = conn.execute(
            "SELECT * FROM categories ORDER BY is_pinned DESC, sort_order ASC, created_at ASC"
        ).fetchall()

        spent_rows = conn.execute(
            """
            SELECT category_id, COALESCE(SUM(amount), 0) AS spent, COUNT(*) AS tx_count
            FROM transactions
            WHERE type = 'expense' AND month = ?
            GROUP BY category_id
            """,
            (target_month,),
        ).fetchall()
        spent_map = {r["category_id"]: (round(float(r["spent"]), 2), int(r["tx_count"])) for r in spent_rows}

        preset_rows = conn.execute(
            "SELECT * FROM category_presets ORDER BY sort_order ASC, created_at ASC"
        ).fetchall()
        presets_map: dict[str, list[dict[str, Any]]] = {}
        for pr in preset_rows:
            presets_map.setdefault(pr["category_id"], []).append(
                {
                    "id": pr["id"],
                    "category_id": pr["category_id"],
                    "label": pr["label"],
                    "amount": round(float(pr["amount"]), 2),
                }
            )

        categories: list[dict[str, Any]] = []
        total_allocated_budget = 0.0
        for row in cat_rows:
            cid = row["id"]
            allocated = _resolve_category_budget(conn, cid, float(row["default_budget"]), target_month)
            spent, tx_count = spent_map.get(cid, (0.0, 0))
            remaining = round(allocated - spent, 2)
            usage_percent = round((spent / allocated) * 100, 1) if allocated > 0 else (100.0 if spent > 0 else 0.0)
            total_allocated_budget += allocated
            categories.append(
                {
                    "id": cid,
                    "name": row["name"],
                    "icon": row["icon"],
                    "color": row["color"],
                    "default_budget": round(float(row["default_budget"]), 2),
                    "budget": allocated,
                    "spent": spent,
                    "remaining": remaining,
                    "usage_percent": usage_percent,
                    "over_budget": spent > allocated,
                    "tx_count": tx_count,
                    "is_pinned": bool(row["is_pinned"]),
                    "sort_order": row["sort_order"],
                    "presets": presets_map.get(cid, []),
                }
            )

        month_totals = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expenses,
                COALESCE(SUM(CASE WHEN type = 'savings_transfer' THEN amount ELSE 0 END), 0) AS savings_transfers,
                COALESCE(SUM(CASE WHEN type = 'savings_withdrawal' THEN amount ELSE 0 END), 0) AS savings_withdrawals
            FROM transactions
            WHERE month = ?
            """,
            (target_month,),
        ).fetchone()

        prev_totals = conn.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN type = 'income' THEN amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END), 0) AS expenses
            FROM transactions
            WHERE month = ?
            """,
            (prev_month,),
        ).fetchone()

        monthly_income = round(float(month_totals["income"]), 2)
        monthly_spent = round(float(month_totals["expenses"]), 2)
        monthly_savings_transfers = round(float(month_totals["savings_transfers"]), 2)
        monthly_savings_withdrawals = round(float(month_totals["savings_withdrawals"]), 2)
        monthly_net_savings = round(monthly_savings_transfers - monthly_savings_withdrawals, 2)

        total_allocated_budget = round(total_allocated_budget, 2)
        total_remaining_budget = round(total_allocated_budget - monthly_spent, 2)
        budget_usage_percent = (
            round((monthly_spent / total_allocated_budget) * 100, 1)
            if total_allocated_budget > 0
            else (100.0 if monthly_spent > 0 else 0.0)
        )

        savings_target = _resolve_savings_target(conn, target_month, settings["default_savings_target"])
        total_savings = _compute_total_savings_up_to(conn, settings["opening_savings"], target_month)
        all_time_savings = _compute_total_savings_up_to(conn, settings["opening_savings"], None)
        available_balance = _compute_available_balance_up_to(conn, settings["opening_balance"], target_month)
        live_available_balance = _compute_available_balance_up_to(conn, settings["opening_balance"], None)

        monthly_savings_remaining = round(max(0.0, savings_target - monthly_net_savings), 2)
        monthly_savings_progress = (
            round((monthly_net_savings / savings_target) * 100, 1)
            if savings_target > 0
            else 0.0
        )
        total_savings_progress = (
            round((total_savings / savings_target) * 100, 1)
            if savings_target > 0
            else 0.0
        )

        # Transactions for the selected month
        month_tx_rows = conn.execute(
            """
            SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.month = ?
            ORDER BY t.occurred_at DESC, t.created_at DESC
            """,
            (target_month,),
        ).fetchall()
        month_transactions = [_row_to_tx(r) for r in month_tx_rows]

        # All transactions (for unified transaction management search/filter)
        all_tx_rows = conn.execute(
            """
            SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            ORDER BY t.occurred_at DESC, t.created_at DESC
            """
        ).fetchall()
        all_transactions = [_row_to_tx(r) for r in all_tx_rows]

        # Daily spending trend for the selected month
        days_in_month = month_days_count(target_month)
        daily_rows = conn.execute(
            """
            SELECT SUBSTR(occurred_at, 1, 10) AS day, COALESCE(SUM(amount), 0) AS total
            FROM transactions
            WHERE type = 'expense' AND month = ?
            GROUP BY SUBSTR(occurred_at, 1, 10)
            """,
            (target_month,),
        ).fetchall()
        daily_map = {r["day"]: round(float(r["total"]), 2) for r in daily_rows}
        daily_trends = [
            {
                "day": day_num,
                "date": f"{target_month}-{day_num:02d}",
                "amount": daily_map.get(f"{target_month}-{day_num:02d}", 0.0),
            }
            for day_num in range(1, days_in_month + 1)
        ]

        # Highest spending category
        spending_categories = [c for c in categories if c["spent"] > 0]
        highest_category = max(spending_categories, key=lambda c: c["spent"]) if spending_categories else None

        # Available months list (union of transaction months, budget months, current month, selected month)
        month_set = {current_month_str(), target_month}
        for row in conn.execute("SELECT DISTINCT month FROM transactions").fetchall():
            month_set.add(row["month"])
        for row in conn.execute("SELECT DISTINCT month FROM monthly_budgets").fetchall():
            month_set.add(row["month"])
        for row in conn.execute("SELECT DISTINCT month FROM monthly_targets").fetchall():
            month_set.add(row["month"])

        return {
            "month": target_month,
            "current_month": current_month_str(),
            "available_months": sorted(month_set, reverse=True),
            "settings": settings,
            "summary": {
                "available_balance": available_balance,
                "live_available_balance": live_available_balance,
                "monthly_income": monthly_income,
                "monthly_spent": monthly_spent,
                "total_allocated_budget": total_allocated_budget,
                "total_remaining_budget": total_remaining_budget,
                "budget_usage_percent": budget_usage_percent,
                "total_savings": total_savings,
                "all_time_savings": all_time_savings,
                "monthly_net_savings": monthly_net_savings,
                "monthly_savings_transfers": monthly_savings_transfers,
                "monthly_savings_withdrawals": monthly_savings_withdrawals,
                "savings_target": savings_target,
                "monthly_savings_remaining": monthly_savings_remaining,
                "monthly_savings_progress": monthly_savings_progress,
                "total_savings_progress": total_savings_progress,
                "prev_month": prev_month,
                "prev_month_income": round(float(prev_totals["income"]), 2),
                "prev_month_spent": round(float(prev_totals["expenses"]), 2),
            },
            "categories": categories,
            "highest_category": highest_category,
            "daily_trends": daily_trends,
            "recent_transactions": month_transactions[:10],
            "month_transactions": month_transactions,
            "all_transactions": all_transactions,
        }


def query_transactions(
    db_path: Path | str = DEFAULT_DB_PATH,
    *,
    month: str | None = None,
    tx_type: str | None = None,
    category_id: str | None = None,
    search: str | None = None,
    from_date: str | None = None,
    to_date: str | None = None,
    period: str | None = None,
) -> list[dict[str, Any]]:
    clauses: list[str] = []
    params: list[Any] = []

    if month:
        clauses.append("t.month = ?")
        params.append(parse_month(month))
    if tx_type and tx_type != "all":
        if tx_type == "savings":
            clauses.append("t.type IN ('savings_transfer', 'savings_withdrawal')")
        elif tx_type in VALID_TRANSACTION_TYPES:
            clauses.append("t.type = ?")
            params.append(tx_type)
        else:
            raise ValidationError("Invalid transaction type filter.")
    if category_id and category_id != "all":
        clauses.append("t.category_id = ?")
        params.append(category_id)
    if search:
        q = f"%{search.strip().lower()}%"
        clauses.append(
            "(LOWER(t.description) LIKE ? OR LOWER(COALESCE(t.notes, '')) LIKE ? "
            "OR LOWER(COALESCE(t.source, '')) LIKE ? OR LOWER(COALESCE(c.name, '')) LIKE ?)"
        )
        params.extend([q, q, q, q])
    if period == "daily":
        today_str = datetime.now().strftime("%Y-%m-%d")
        clauses.append("SUBSTR(t.occurred_at, 1, 10) = ?")
        params.append(today_str)
    elif period == "weekly":
        week_start = (datetime.now() - timedelta(days=6)).strftime("%Y-%m-%d")
        today_str = datetime.now().strftime("%Y-%m-%d")
        clauses.append("SUBSTR(t.occurred_at, 1, 10) BETWEEN ? AND ?")
        params.extend([week_start, today_str])

    if from_date:
        clauses.append("SUBSTR(t.occurred_at, 1, 10) >= ?")
        params.append(from_date[:10])
    if to_date:
        clauses.append("SUBSTR(t.occurred_at, 1, 10) <= ?")
        params.append(to_date[:10])

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    sql = f"""
        SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
        FROM transactions t
        LEFT JOIN categories c ON t.category_id = c.id
        {where_sql}
        ORDER BY t.occurred_at DESC, t.created_at DESC
    """
    with get_conn(db_path) as conn:
        rows = conn.execute(sql, params).fetchall()
        return [_row_to_tx(r) for r in rows]


def _validate_tx_payload(
    conn: sqlite3.Connection,
    payload: dict[str, Any],
    *,
    editing_id: str | None = None,
) -> dict[str, Any]:
    tx_type = (payload.get("type") or "").strip()
    if tx_type not in VALID_TRANSACTION_TYPES:
        raise ValidationError("Transaction type must be expense, income, savings_transfer, or savings_withdrawal.")

    try:
        amount = round(float(payload.get("amount")), 2)
    except (TypeError, ValueError) as exc:
        raise ValidationError("Please enter a valid numeric amount.") from exc
    if amount <= 0:
        raise ValidationError("Amount must be greater than ₹0.")

    description = str(payload.get("description") or "").strip()
    if not description:
        raise ValidationError("Description is required.")
    if len(description) > 160:
        raise ValidationError("Description must be 160 characters or fewer.")

    notes = str(payload.get("notes") or "").strip()
    if len(notes) > 500:
        raise ValidationError("Notes must be 500 characters or fewer.")

    occurred_at, month = normalize_occurred_at(payload.get("occurred_at"))
    category_id: str | None = None
    source = str(payload.get("source") or "").strip()

    if tx_type == "expense":
        category_id = (payload.get("category_id") or "").strip()
        if not category_id:
            raise ValidationError("Please select an expense category.")
        cat_exists = conn.execute("SELECT id FROM categories WHERE id = ?", (category_id,)).fetchone()
        if not cat_exists:
            raise ValidationError("Selected category does not exist.")
        source = ""
    elif tx_type == "income":
        if not source:
            source = "Other"
    else:
        source = source or ("Savings Deposit" if tx_type == "savings_transfer" else "Savings Withdrawal")

    # Validate savings withdrawal against total savings
    if tx_type == "savings_withdrawal":
        settings = _get_settings_dict(conn)
        if editing_id:
            existing_row = conn.execute("SELECT type, amount FROM transactions WHERE id = ?", (editing_id,)).fetchone()
            base_savings = _compute_total_savings_up_to(conn, settings["opening_savings"], None)
            if existing_row and existing_row["type"] == "savings_withdrawal":
                base_savings += float(existing_row["amount"])
            elif existing_row and existing_row["type"] == "savings_transfer":
                base_savings -= float(existing_row["amount"])
        else:
            base_savings = _compute_total_savings_up_to(conn, settings["opening_savings"], None)

        if amount > round(base_savings, 2):
            raise ValidationError(
                f"Cannot withdraw ₹{amount:,.2f}; only ₹{max(0.0, base_savings):,.2f} is available in savings."
            )

    return {
        "type": tx_type,
        "amount": amount,
        "category_id": category_id,
        "source": source,
        "description": description,
        "notes": notes,
        "occurred_at": occurred_at,
        "month": month,
    }


def create_transaction(db_path: Path | str, payload: dict[str, Any]) -> dict[str, Any]:
    allow_duplicate = bool(payload.get("allow_duplicate", False))
    with get_conn(db_path) as conn:
        clean = _validate_tx_payload(conn, payload)
        day_prefix = clean["occurred_at"][:10]

        if not allow_duplicate:
            dup = conn.execute(
                """
                SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
                FROM transactions t
                LEFT JOIN categories c ON t.category_id = c.id
                WHERE t.type = ?
                  AND COALESCE(t.category_id, '') = COALESCE(?, '')
                  AND ABS(t.amount - ?) < 0.005
                  AND LOWER(TRIM(t.description)) = LOWER(?)
                  AND SUBSTR(t.occurred_at, 1, 10) = ?
                LIMIT 1
                """,
                (
                    clean["type"],
                    clean["category_id"],
                    clean["amount"],
                    clean["description"],
                    day_prefix,
                ),
            ).fetchone()
            if dup:
                raise DuplicateTransactionError(_row_to_tx(dup))

        tx_id = f"tx_{uuid.uuid4().hex[:12]}"
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO transactions
                (id, type, amount, category_id, source, description, notes, occurred_at, month, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                tx_id,
                clean["type"],
                clean["amount"],
                clean["category_id"],
                clean["source"],
                clean["description"],
                clean["notes"],
                clean["occurred_at"],
                clean["month"],
                ts,
                ts,
            ),
        )
        row = conn.execute(
            """
            SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.id = ?
            """,
            (tx_id,),
        ).fetchone()
        return _row_to_tx(row)


def update_transaction(db_path: Path | str, tx_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    with get_conn(db_path) as conn:
        existing = conn.execute("SELECT id FROM transactions WHERE id = ?", (tx_id,)).fetchone()
        if not existing:
            raise ValidationError("Transaction not found.")
        clean = _validate_tx_payload(conn, payload, editing_id=tx_id)
        ts = now_iso()
        conn.execute(
            """
            UPDATE transactions
            SET type = ?, amount = ?, category_id = ?, source = ?, description = ?,
                notes = ?, occurred_at = ?, month = ?, updated_at = ?
            WHERE id = ?
            """,
            (
                clean["type"],
                clean["amount"],
                clean["category_id"],
                clean["source"],
                clean["description"],
                clean["notes"],
                clean["occurred_at"],
                clean["month"],
                ts,
                tx_id,
            ),
        )
        row = conn.execute(
            """
            SELECT t.*, c.name AS category_name, c.icon AS category_icon, c.color AS category_color
            FROM transactions t
            LEFT JOIN categories c ON t.category_id = c.id
            WHERE t.id = ?
            """,
            (tx_id,),
        ).fetchone()
        return _row_to_tx(row)


def delete_transaction(db_path: Path | str, tx_id: str) -> None:
    with get_conn(db_path) as conn:
        cur = conn.execute("DELETE FROM transactions WHERE id = ?", (tx_id,))
        if cur.rowcount == 0:
            raise ValidationError("Transaction not found.")


def create_category(db_path: Path | str, payload: dict[str, Any]) -> dict[str, Any]:
    name = str(payload.get("name") or "").strip()
    if not name:
        raise ValidationError("Category name is required.")
    if len(name) > 40:
        raise ValidationError("Category name must be 40 characters or fewer.")

    icon = str(payload.get("icon") or "tag").strip() or "tag"
    color = str(payload.get("color") or "#2563eb").strip() or "#2563eb"
    try:
        budget = round(float(payload.get("budget", 0)), 2)
    except (TypeError, ValueError) as exc:
        raise ValidationError("Budget must be a valid number.") from exc
    if budget < 0:
        raise ValidationError("Budget cannot be negative.")

    month = parse_month(payload.get("month"))

    fixed_amount: float | None = None
    if payload.get("fixed_amount") not in (None, ""):
        try:
            fixed_amount = round(float(payload["fixed_amount"]), 2)
        except (TypeError, ValueError) as exc:
            raise ValidationError("Fixed amount must be a valid number.") from exc
        if fixed_amount <= 0:
            raise ValidationError("Fixed amount must be greater than ₹0.")

    with get_conn(db_path) as conn:
        dup = conn.execute(
            "SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(?)",
            (name,),
        ).fetchone()
        if dup:
            raise ValidationError(f'A category named "{name}" already exists.')

        max_order = conn.execute("SELECT COALESCE(MAX(sort_order), -1) FROM categories").fetchone()[0]
        cat_id = f"cat_{uuid.uuid4().hex[:10]}"
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO categories (id, name, icon, color, default_budget, sort_order, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (cat_id, name, icon, color, budget, int(max_order) + 1, ts),
        )
        conn.execute(
            "INSERT OR REPLACE INTO monthly_budgets (month, category_id, budget) VALUES (?, ?, ?)",
            (month, cat_id, budget),
        )
        presets: list[dict[str, Any]] = []
        if fixed_amount is not None:
            preset_id = f"pre_{uuid.uuid4().hex[:10]}"
            conn.execute(
                """
                INSERT INTO category_presets (id, category_id, label, amount, sort_order, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (preset_id, cat_id, name, fixed_amount, 0, ts),
            )
            presets.append({"id": preset_id, "category_id": cat_id, "label": name, "amount": fixed_amount})
        return {
            "id": cat_id,
            "name": name,
            "icon": icon,
            "color": color,
            "default_budget": budget,
            "budget": budget,
            "spent": 0.0,
            "remaining": budget,
            "usage_percent": 0.0,
            "over_budget": False,
            "tx_count": 0,
            "presets": presets,
        }


def update_category(db_path: Path | str, cat_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    with get_conn(db_path) as conn:
        existing = conn.execute("SELECT * FROM categories WHERE id = ?", (cat_id,)).fetchone()
        if not existing:
            raise ValidationError("Category not found.")

        name = str(payload.get("name", existing["name"])).strip()
        if not name:
            raise ValidationError("Category name cannot be empty.")
        if len(name) > 40:
            raise ValidationError("Category name must be 40 characters or fewer.")

        dup = conn.execute(
            "SELECT id FROM categories WHERE LOWER(TRIM(name)) = LOWER(?) AND id != ?",
            (name, cat_id),
        ).fetchone()
        if dup:
            raise ValidationError(f'Another category named "{name}" already exists.')

        icon = str(payload.get("icon", existing["icon"])).strip() or existing["icon"]
        color = str(payload.get("color", existing["color"])).strip() or existing["color"]
        is_pinned = int(bool(payload["is_pinned"])) if "is_pinned" in payload else int(existing["is_pinned"])
        month = parse_month(payload.get("month"))

        new_default = float(existing["default_budget"])
        if "budget" in payload and payload["budget"] is not None:
            try:
                budget = round(float(payload["budget"]), 2)
            except (TypeError, ValueError) as exc:
                raise ValidationError("Budget must be a valid number.") from exc
            if budget < 0:
                raise ValidationError("Budget cannot be negative.")
            conn.execute(
                "INSERT OR REPLACE INTO monthly_budgets (month, category_id, budget) VALUES (?, ?, ?)",
                (month, cat_id, budget),
            )
            if payload.get("apply_default", True):
                new_default = budget

        conn.execute(
            """
            UPDATE categories
            SET name = ?, icon = ?, color = ?, default_budget = ?, is_pinned = ?
            WHERE id = ?
            """,
            (name, icon, color, round(new_default, 2), is_pinned, cat_id),
        )
        return {
            "id": cat_id,
            "name": name,
            "icon": icon,
            "color": color,
            "default_budget": round(new_default, 2),
            "is_pinned": bool(is_pinned),
        }


def reset_category_spending(
    db_path: Path | str,
    cat_id: str,
    *,
    month: str | None = None,
    mode: str = "all",
) -> dict[str, Any]:
    target_month = parse_month(month)
    if mode not in ("all", "last"):
        raise ValidationError("Reset mode must be 'all' or 'last'.")

    with get_conn(db_path) as conn:
        cat = conn.execute("SELECT id, name FROM categories WHERE id = ?", (cat_id,)).fetchone()
        if not cat:
            raise ValidationError("Category not found.")

        if mode == "last":
            row = conn.execute(
                """
                SELECT id, amount FROM transactions
                WHERE type = 'expense' AND category_id = ? AND month = ?
                ORDER BY occurred_at DESC, created_at DESC
                LIMIT 1
                """,
                (cat_id, target_month),
            ).fetchone()
            if not row:
                return {"deleted_count": 0, "deleted_amount": 0.0}
            conn.execute("DELETE FROM transactions WHERE id = ?", (row["id"],))
            return {"deleted_count": 1, "deleted_amount": round(float(row["amount"]), 2)}

        agg = conn.execute(
            """
            SELECT COUNT(*) AS cnt, COALESCE(SUM(amount), 0) AS total
            FROM transactions
            WHERE type = 'expense' AND category_id = ? AND month = ?
            """,
            (cat_id, target_month),
        ).fetchone()
        conn.execute(
            "DELETE FROM transactions WHERE type = 'expense' AND category_id = ? AND month = ?",
            (cat_id, target_month),
        )
        return {"deleted_count": int(agg["cnt"]), "deleted_amount": round(float(agg["total"]), 2)}


def delete_category(
    db_path: Path | str,
    cat_id: str,
    *,
    reassign_to: str | None = None,
    delete_transactions: bool = False,
) -> None:
    with get_conn(db_path) as conn:
        existing = conn.execute("SELECT id FROM categories WHERE id = ?", (cat_id,)).fetchone()
        if not existing:
            raise ValidationError("Category not found.")

        total_cats = conn.execute("SELECT COUNT(*) FROM categories").fetchone()[0]
        if total_cats <= 1:
            raise ValidationError("At least one expense category must remain.")

        tx_count = conn.execute(
            "SELECT COUNT(*) FROM transactions WHERE category_id = ?",
            (cat_id,),
        ).fetchone()[0]

        if tx_count > 0:
            if reassign_to:
                if reassign_to == cat_id:
                    raise ValidationError("Cannot reassign transactions to the category being deleted.")
                target = conn.execute("SELECT id FROM categories WHERE id = ?", (reassign_to,)).fetchone()
                if not target:
                    raise ValidationError("Reassignment target category not found.")
                conn.execute(
                    "UPDATE transactions SET category_id = ? WHERE category_id = ?",
                    (reassign_to, cat_id),
                )
            elif delete_transactions:
                conn.execute("DELETE FROM transactions WHERE category_id = ?", (cat_id,))
            else:
                # Reassign to first remaining category automatically if caller didn't specify
                fallback = conn.execute(
                    "SELECT id FROM categories WHERE id != ? ORDER BY sort_order ASC LIMIT 1",
                    (cat_id,),
                ).fetchone()
                conn.execute(
                    "UPDATE transactions SET category_id = ? WHERE category_id = ?",
                    (fallback["id"], cat_id),
                )

        conn.execute("DELETE FROM categories WHERE id = ?", (cat_id,))


def create_category_preset(db_path: Path | str, cat_id: str, payload: dict[str, Any]) -> dict[str, Any]:
    with get_conn(db_path) as conn:
        cat = conn.execute("SELECT id, name FROM categories WHERE id = ?", (cat_id,)).fetchone()
        if not cat:
            raise ValidationError("Category not found.")

        try:
            amount = round(float(payload.get("amount")), 2)
        except (TypeError, ValueError) as exc:
            raise ValidationError("Please enter a valid fixed amount.") from exc
        if amount <= 0:
            raise ValidationError("Fixed amount must be greater than ₹0.")

        label = str(payload.get("label") or "").strip() or f"{cat['name']} Fare"
        if len(label) > 40:
            raise ValidationError("Label must be 40 characters or fewer.")

        max_order = conn.execute(
            "SELECT COALESCE(MAX(sort_order), -1) FROM category_presets WHERE category_id = ?",
            (cat_id,),
        ).fetchone()[0]
        preset_id = f"pre_{uuid.uuid4().hex[:10]}"
        ts = now_iso()
        conn.execute(
            """
            INSERT INTO category_presets (id, category_id, label, amount, sort_order, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (preset_id, cat_id, label, amount, int(max_order) + 1, ts),
        )
        return {
            "id": preset_id,
            "category_id": cat_id,
            "label": label,
            "amount": amount,
        }


def delete_category_preset(db_path: Path | str, preset_id: str) -> None:
    with get_conn(db_path) as conn:
        cur = conn.execute("DELETE FROM category_presets WHERE id = ?", (preset_id,))
        if cur.rowcount == 0:
            raise ValidationError("Fixed pay preset not found.")


def update_settings(db_path: Path | str, payload: dict[str, Any]) -> dict[str, Any]:
    with get_conn(db_path) as conn:
        if "opening_balance" in payload:
            try:
                val = round(float(payload["opening_balance"]), 2)
            except (TypeError, ValueError) as exc:
                raise ValidationError("Opening balance must be a valid number.") from exc
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('opening_balance', ?)",
                (str(val),),
            )

        if "opening_savings" in payload:
            try:
                val = round(float(payload["opening_savings"]), 2)
            except (TypeError, ValueError) as exc:
                raise ValidationError("Opening savings must be a valid number.") from exc
            if val < 0:
                raise ValidationError("Opening savings cannot be negative.")
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('opening_savings', ?)",
                (str(val),),
            )

        if "theme" in payload:
            theme = str(payload["theme"]).strip()
            if theme not in ("light", "dark"):
                raise ValidationError("Theme must be 'light' or 'dark'.")
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES ('theme', ?)",
                (theme,),
            )

        if "savings_target" in payload:
            try:
                target = round(float(payload["savings_target"]), 2)
            except (TypeError, ValueError) as exc:
                raise ValidationError("Savings target must be a valid number.") from exc
            if target < 0:
                raise ValidationError("Savings target cannot be negative.")
            month = parse_month(payload.get("month"))
            conn.execute(
                "INSERT OR REPLACE INTO monthly_targets (month, savings_target) VALUES (?, ?)",
                (month, target),
            )
            if payload.get("apply_default", True):
                conn.execute(
                    "INSERT OR REPLACE INTO settings (key, value) VALUES ('default_savings_target', ?)",
                    (str(target),),
                )

        return _get_settings_dict(conn)


def export_backup(db_path: Path | str = DEFAULT_DB_PATH) -> dict[str, Any]:
    with get_conn(db_path) as conn:
        settings = _get_settings_dict(conn)
        categories = [dict(r) for r in conn.execute("SELECT * FROM categories ORDER BY sort_order ASC").fetchall()]
        category_presets = [dict(r) for r in conn.execute("SELECT * FROM category_presets ORDER BY sort_order ASC").fetchall()]
        monthly_budgets = [dict(r) for r in conn.execute("SELECT * FROM monthly_budgets").fetchall()]
        monthly_targets = [dict(r) for r in conn.execute("SELECT * FROM monthly_targets").fetchall()]
        transactions = [dict(r) for r in conn.execute("SELECT * FROM transactions ORDER BY occurred_at DESC").fetchall()]
        return {
            "app": "PersonalBudgetTracker",
            "version": 1,
            "exported_at": datetime.now().isoformat(timespec="seconds"),
            "settings": settings,
            "categories": categories,
            "category_presets": category_presets,
            "monthly_budgets": monthly_budgets,
            "monthly_targets": monthly_targets,
            "transactions": transactions,
        }


def restore_backup(db_path: Path | str, data: dict[str, Any]) -> dict[str, int]:
    if not isinstance(data, dict) or "categories" not in data or "transactions" not in data:
        raise ValidationError("Invalid backup JSON structure.")
    if not isinstance(data["categories"], list) or len(data["categories"]) == 0:
        raise ValidationError("Backup must include at least one category.")
    if not isinstance(data["transactions"], list):
        raise ValidationError("Backup transactions must be a list.")

    with get_conn(db_path) as conn:
        conn.execute("DELETE FROM transactions")
        conn.execute("DELETE FROM category_presets")
        conn.execute("DELETE FROM monthly_budgets")
        conn.execute("DELETE FROM monthly_targets")
        conn.execute("DELETE FROM categories")

        settings = data.get("settings") or {}
        merged_settings = {
            "opening_balance": str(round(float(settings.get("opening_balance", 0) or 0), 2)),
            "opening_savings": str(max(0.0, round(float(settings.get("opening_savings", 0) or 0), 2))),
            "default_savings_target": str(max(0.0, round(float(settings.get("default_savings_target", 4000) or 0), 2))),
            "theme": settings.get("theme", "light") if settings.get("theme") in ("light", "dark") else "light",
        }
        for k, v in merged_settings.items():
            conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", (k, v))

        ts = now_iso()
        cat_ids: set[str] = set()
        for idx, cat in enumerate(data["categories"]):
            cid = str(cat.get("id") or f"cat_{uuid.uuid4().hex[:10]}")
            cat_ids.add(cid)
            conn.execute(
                """
                INSERT INTO categories (id, name, icon, color, default_budget, is_pinned, sort_order, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    cid,
                    str(cat.get("name") or f"Category {idx + 1}")[:40],
                    str(cat.get("icon") or "tag"),
                    str(cat.get("color") or "#2563eb"),
                    max(0.0, round(float(cat.get("default_budget", 0) or 0), 2)),
                    int(bool(cat.get("is_pinned", False))),
                    int(cat.get("sort_order", idx)),
                    str(cat.get("created_at") or ts),
                ),
            )

        for mb in data.get("monthly_budgets") or []:
            if mb.get("category_id") in cat_ids:
                conn.execute(
                    "INSERT OR REPLACE INTO monthly_budgets (month, category_id, budget) VALUES (?, ?, ?)",
                    (parse_month(mb.get("month")), mb["category_id"], max(0.0, round(float(mb.get("budget", 0)), 2))),
                )

        for idx, pre in enumerate(data.get("category_presets") or []):
            if pre.get("category_id") in cat_ids:
                amt = round(float(pre.get("amount", 0) or 0), 2)
                if amt > 0:
                    conn.execute(
                        """
                        INSERT OR REPLACE INTO category_presets (id, category_id, label, amount, sort_order, created_at)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (
                            str(pre.get("id") or f"pre_{uuid.uuid4().hex[:10]}"),
                            pre["category_id"],
                            str(pre.get("label") or "Fixed Fare")[:40],
                            amt,
                            int(pre.get("sort_order", idx)),
                            str(pre.get("created_at") or ts),
                        ),
                    )

        for mt in data.get("monthly_targets") or []:
            conn.execute(
                "INSERT OR REPLACE INTO monthly_targets (month, savings_target) VALUES (?, ?)",
                (parse_month(mt.get("month")), max(0.0, round(float(mt.get("savings_target", 0)), 2))),
            )

        tx_count = 0
        for tx in data["transactions"]:
            tx_type = tx.get("type")
            if tx_type not in VALID_TRANSACTION_TYPES:
                raise ValidationError(f"Invalid transaction type in backup: {tx_type}")
            amount = round(float(tx.get("amount", 0)), 2)
            if amount <= 0:
                raise ValidationError("Backup contains a transaction with non-positive amount.")
            occurred_at, month = normalize_occurred_at(tx.get("occurred_at"))
            cid = tx.get("category_id") if tx_type == "expense" else None
            if tx_type == "expense" and cid not in cat_ids:
                cid = next(iter(cat_ids))
            conn.execute(
                """
                INSERT INTO transactions
                    (id, type, amount, category_id, source, description, notes, occurred_at, month, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    str(tx.get("id") or f"tx_{uuid.uuid4().hex[:12]}"),
                    tx_type,
                    amount,
                    cid,
                    str(tx.get("source") or ""),
                    str(tx.get("description") or "Transaction")[:160],
                    str(tx.get("notes") or "")[:500],
                    occurred_at,
                    month,
                    str(tx.get("created_at") or ts),
                    str(tx.get("updated_at") or ts),
                ),
            )
            tx_count += 1

        return {"categories": len(cat_ids), "transactions": tx_count}


def export_transactions_csv(
    db_path: Path | str = DEFAULT_DB_PATH,
    *,
    month: str | None = None,
    tx_type: str | None = None,
    category_id: str | None = None,
) -> str:
    rows = query_transactions(db_path, month=month, tx_type=tx_type, category_id=category_id)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["ID", "DateTime", "Month", "Type", "Category", "Source", "Description", "Amount (INR)", "Notes"])
    for r in rows:
        writer.writerow(
            [
                r["id"],
                r["occurred_at"],
                r["month"],
                r["type"],
                r.get("category_name") or "",
                r.get("source") or "",
                r["description"],
                f"{r['amount']:.2f}",
                r.get("notes") or "",
            ]
        )
    return "\ufeff" + buf.getvalue()


def reset_all_data(db_path: Path | str = DEFAULT_DB_PATH) -> None:
    """Clear all transactions/custom settings and restore default categories cleanly."""
    with get_conn(db_path) as conn:
        conn.execute("DELETE FROM transactions")
        conn.execute("DELETE FROM category_presets")
        conn.execute("DELETE FROM monthly_budgets")
        conn.execute("DELETE FROM monthly_targets")
        conn.execute("DELETE FROM categories")
        conn.execute("DELETE FROM settings")
    init_db(db_path)


def seed_demo_data(db_path: Path | str = DEFAULT_DB_PATH, month: str | None = None) -> None:
    """Populate realistic sample Indian personal finance data for the given month."""
    target_month = parse_month(month)
    reset_all_data(db_path)
    with get_conn(db_path) as conn:
        conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('opening_balance', '12500')")
        conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('opening_savings', '18000')")
        conn.execute("INSERT OR REPLACE INTO settings (key, value) VALUES ('default_savings_target', '6000')")
        conn.execute(
            "INSERT OR REPLACE INTO monthly_targets (month, savings_target) VALUES (?, ?)",
            (target_month, 6000.0),
        )

    samples = [
        {"type": "income", "amount": 45000, "source": "Salary", "description": "Monthly Salary Credit", "occurred_at": f"{target_month}-01T10:05"},
        {"type": "income", "amount": 1200, "source": "Friends", "description": "Dinner split from Rohan", "occurred_at": f"{target_month}-04T19:30"},
        {"type": "income", "amount": 650, "source": "Refund", "description": "Amazon order refund", "occurred_at": f"{target_month}-08T14:20"},
        {"type": "savings_transfer", "amount": 5000, "source": "SIP / RD", "description": "Monthly Nifty Index SIP transfer", "occurred_at": f"{target_month}-02T11:00"},
        {"type": "expense", "category_id": "cat_metro", "amount": 420, "description": "Metro card recharge", "occurred_at": f"{target_month}-02T09:10"},
        {"type": "expense", "category_id": "cat_metro", "amount": 60, "description": "Airport express ride", "occurred_at": f"{target_month}-06T18:15"},
        {"type": "expense", "category_id": "cat_bus", "amount": 140, "description": "AC bus commute passes", "occurred_at": f"{target_month}-03T08:45"},
        {"type": "expense", "category_id": "cat_rickshaw", "amount": 90, "description": "Auto to metro station", "occurred_at": f"{target_month}-05T09:05"},
        {"type": "expense", "category_id": "cat_food", "amount": 350, "description": "Lunch with colleagues", "occurred_at": f"{target_month}-02T13:30"},
        {"type": "expense", "category_id": "cat_food", "amount": 780, "description": "Weekly groceries & fruits", "occurred_at": f"{target_month}-05T19:40"},
        {"type": "expense", "category_id": "cat_food", "amount": 240, "description": "Cold coffee & sandwich", "occurred_at": f"{target_month}-07T16:45"},
        {"type": "expense", "category_id": "cat_girlfriend", "amount": 1150, "description": "Cafe date & pastries", "occurred_at": f"{target_month}-06T20:10"},
        {"type": "expense", "category_id": "cat_family", "amount": 3500, "description": "Home electricity & Wi-Fi bill", "occurred_at": f"{target_month}-03T12:15"},
        {"type": "expense", "category_id": "cat_shopping", "amount": 1499, "description": "Running sneakers", "occurred_at": f"{target_month}-07T15:20"},
        {"type": "expense", "category_id": "cat_medical", "amount": 480, "description": "Pharmacy vitamins", "occurred_at": f"{target_month}-04T11:25"},
        {"type": "expense", "category_id": "cat_misc", "amount": 299, "description": "Haircut & grooming", "occurred_at": f"{target_month}-08T17:10"},
        {"type": "savings_withdrawal", "amount": 1000, "source": "Emergency Buffer", "description": "Quick cash withdrawal from savings", "occurred_at": f"{target_month}-09T12:00"},
    ]
    for item in samples:
        create_transaction(db_path, {**item, "allow_duplicate": True})


def _fmt_num(val: float) -> str:
    num = round(float(val or 0), 2)
    if abs(num - round(num)) < 0.005:
        return str(int(round(num)))
    return f"{num:.2f}"


def estimate_tokens(text: str) -> int:
    """Estimate BPE-style token count deterministically without external dependencies."""
    if not text:
        return 0
    chunks = re.findall(r"[A-Za-z0-9]+|[^\sA-Za-z0-9]", text)
    return sum(max(1, math.ceil(len(ch) / 4)) for ch in chunks)


def build_llm_context(
    db_path: Path | str = DEFAULT_DB_PATH,
    month: str | None = None,
    *,
    query: str | None = None,
    max_tokens: int = 650,
) -> dict[str, Any]:
    """Serialize budget state into a lean pipe-delimited digest bounded by max_tokens."""
    state = get_app_state(db_path, month)
    s = state["summary"]
    cats = state["categories"]
    txs = state["month_transactions"]

    summary_line = (
        f"M:{state['month']}|CUR:INR|BAL:{_fmt_num(s['available_balance'])}"
        f"|INC:{_fmt_num(s['monthly_income'])}|SPENT:{_fmt_num(s['monthly_spent'])}"
        f"|BUD:{_fmt_num(s['total_allocated_budget'])}|REM:{_fmt_num(s['total_remaining_budget'])}"
        f"|SAV:{_fmt_num(s['total_savings'])}|SAV_MO:{_fmt_num(s['monthly_net_savings'])}/{_fmt_num(s['savings_target'])}"
        f"|SAV_REM:{_fmt_num(s['monthly_savings_remaining'])}"
    )

    lines = [summary_line, "CATS(name|bud|spent|rem|pct):"]
    for c in cats:
        flag = "!" if c["over_budget"] else ""
        lines.append(
            f"{c['name']}|{_fmt_num(c['budget'])}|{_fmt_num(c['spent'])}|{_fmt_num(c['remaining'])}|{_fmt_num(c['usage_percent'])}%{flag}"
        )

    # Smart transaction selection: prioritize query keyword matches, then recent items
    q_words = [w.lower() for w in re.findall(r"[A-Za-z0-9]+", query or "") if len(w) >= 2]
    type_short = {
        "expense": "E",
        "income": "I",
        "savings_transfer": "S+",
        "savings_withdrawal": "S-",
    }

    def _tx_score(tx: dict[str, Any]) -> tuple[int, str]:
        if not q_words:
            return (0, tx["occurred_at"])
        hay = f"{tx.get('category_name') or ''} {tx.get('source') or ''} {tx['description']} {tx.get('notes') or ''}".lower()
        hits = sum(1 for w in q_words if w in hay)
        return (hits, tx["occurred_at"])

    ordered_txs = sorted(txs, key=_tx_score, reverse=True)
    tx_lines: list[str] = []
    if ordered_txs:
        header = "TX(mm-dd|t|cat_or_src|amt|desc):"
        running_text = "\n".join(lines + [header])
        for tx in ordered_txs:
            label = tx.get("category_name") or tx.get("source") or "-"
            desc = (tx["description"] or "").replace("|", "/").strip()[:45]
            row_line = f"{tx['occurred_at'][5:10]}|{type_short.get(tx['type'], 'E')}|{label}|{_fmt_num(tx['amount'])}|{desc}"
            candidate = running_text + "\n" + row_line
            if estimate_tokens(candidate) > max_tokens and len(tx_lines) >= 3:
                break
            if estimate_tokens(candidate) > max_tokens and not q_words:
                break
            tx_lines.append(row_line)
            running_text = candidate

    if tx_lines:
        lines.append("TX(mm-dd|t|cat_or_src|amt|desc):")
        lines.extend(tx_lines)

    compact_text = "\n".join(lines)
    compact_tokens = estimate_tokens(compact_text)

    raw_equiv = json.dumps(
        {
            "month": state["month"],
            "summary": s,
            "categories": cats,
            "transactions": txs,
        },
        ensure_ascii=False,
        separators=(",", ":"),
    )
    raw_tokens = estimate_tokens(raw_equiv)
    saved_pct = round(max(0.0, (1.0 - (compact_tokens / raw_tokens)) * 100), 1) if raw_tokens > 0 else 0.0

    return {
        "month": state["month"],
        "context": compact_text,
        "estimated_tokens": compact_tokens,
        "raw_json_tokens": raw_tokens,
        "saved_percent": saved_pct,
        "char_count": len(compact_text),
        "tx_included": len(tx_lines),
        "tx_total": len(txs),
    }
