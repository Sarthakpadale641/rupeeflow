"""Automated unit and HTTP handler integration tests for Personal Budget & Expense Tracker."""

from __future__ import annotations

import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_DIR))

import db  # noqa: E402
import server  # noqa: E402


class _InMemorySocket:
    """Minimal socket adapter so BaseHTTPRequestHandler can run without TCP ports."""

    def __init__(self, raw_request: bytes) -> None:
        self._rfile = io.BytesIO(raw_request)
        self._wfile = io.BytesIO()

    def makefile(self, mode: str, *args, **kwargs):
        if "r" in mode:
            return self._rfile
        return self._wfile

    def sendall(self, data: bytes) -> None:
        self._wfile.write(data)

    def close(self) -> None:
        pass


class _DummyServer:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path


def invoke_handler(db_path: Path, method: str, path: str, body: dict | None = None) -> tuple[int, dict[str, str], bytes]:
    payload = json.dumps(body).encode("utf-8") if body is not None else b""
    headers = [f"{method} {path} HTTP/1.1", "Host: localhost"]
    if body is not None:
        headers.append("Content-Type: application/json")
        headers.append(f"Content-Length: {len(payload)}")
    raw_req = ("\r\n".join(headers) + "\r\n\r\n").encode("utf-8") + payload
    sock = _InMemorySocket(raw_req)
    server.BudgetRequestHandler(sock, ("127.0.0.1", 0), _DummyServer(db_path))

    raw_resp = sock._wfile.getvalue()
    head, _, resp_body = raw_resp.partition(b"\r\n\r\n")
    lines = head.decode("utf-8", errors="replace").split("\r\n")
    status_code = int(lines[0].split(" ")[1])
    resp_headers = {}
    for line in lines[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            resp_headers[k.strip().lower()] = v.strip()
    return status_code, resp_headers, resp_body


class BudgetTrackerUnitTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "test_budget.db"
        db.init_db(self.db_path)

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def test_default_categories_seeded(self) -> None:
        state = db.get_app_state(self.db_path, "2026-12")
        names = [c["name"] for c in state["categories"]]
        expected = [
            "Metro",
            "Bus",
            "Rickshaw",
            "Food",
            "Girlfriend",
            "Family",
            "Shopping",
            "Medical",
            "Miscellaneous",
            "Emergency",
        ]
        self.assertEqual(names, expected)

    def test_financial_calculation_rules(self) -> None:
        db.update_settings(
            self.db_path,
            {"opening_balance": 10000, "opening_savings": 2000, "savings_target": 4000, "month": "2026-12"},
        )
        db.create_transaction(
            self.db_path,
            {"type": "income", "amount": 40000, "source": "Salary", "description": "Dec Salary", "occurred_at": "2026-12-01T09:00"},
        )
        db.create_transaction(
            self.db_path,
            {"type": "income", "amount": 1500, "source": "Friends", "description": "Split payback", "occurred_at": "2026-12-02T11:00"},
        )
        db.create_transaction(
            self.db_path,
            {"type": "expense", "category_id": "cat_food", "amount": 350, "description": "Lunch", "occurred_at": "2026-12-02T13:00"},
        )
        db.create_transaction(
            self.db_path,
            {"type": "expense", "category_id": "cat_food", "amount": 650, "description": "Dinner", "occurred_at": "2026-12-02T20:00"},
        )
        db.create_transaction(
            self.db_path,
            {"type": "savings_transfer", "amount": 3000, "description": "Monthly SIP", "occurred_at": "2026-12-03T10:00"},
        )
        db.create_transaction(
            self.db_path,
            {"type": "savings_withdrawal", "amount": 500, "description": "Cash need", "occurred_at": "2026-12-04T15:00"},
        )

        state = db.get_app_state(self.db_path, "2026-12")
        s = state["summary"]
        # Available balance = 10000 + 41500 - 1000 - 3000 + 500 = 48000
        self.assertEqual(s["available_balance"], 48000.0)
        self.assertEqual(s["monthly_income"], 41500.0)
        self.assertEqual(s["monthly_spent"], 1000.0)
        self.assertEqual(s["total_savings"], 4500.0)
        self.assertEqual(s["monthly_net_savings"], 2500.0)
        self.assertEqual(s["monthly_savings_remaining"], 1500.0)
        self.assertEqual(s["monthly_savings_progress"], 62.5)

        food = next(c for c in state["categories"] if c["id"] == "cat_food")
        self.assertEqual(food["spent"], 1000.0)
        self.assertEqual(food["remaining"], 2000.0)

        # Editing category budget must NOT change bank balance or historical transactions
        db.update_category(self.db_path, "cat_food", {"budget": 1500, "month": "2026-12"})
        state_after = db.get_app_state(self.db_path, "2026-12")
        self.assertEqual(state_after["summary"]["available_balance"], 48000.0)
        food_after = next(c for c in state_after["categories"] if c["id"] == "cat_food")
        self.assertEqual(food_after["spent"], 1000.0)
        self.assertEqual(food_after["remaining"], 500.0)
        self.assertEqual(food_after["usage_percent"], 66.7)

    def test_over_budget_allowed_and_flagged(self) -> None:
        db.update_category(self.db_path, "cat_metro", {"budget": 500, "month": "2026-12"})
        db.create_transaction(
            self.db_path,
            {"type": "expense", "category_id": "cat_metro", "amount": 700, "description": "Monthly pass", "occurred_at": "2026-12-02T09:00"},
        )
        state = db.get_app_state(self.db_path, "2026-12")
        metro = next(c for c in state["categories"] if c["id"] == "cat_metro")
        self.assertTrue(metro["over_budget"])
        self.assertEqual(metro["remaining"], -200.0)
        self.assertEqual(metro["usage_percent"], 140.0)

    def test_duplicate_prevention_and_override(self) -> None:
        payload = {
            "type": "expense",
            "category_id": "cat_bus",
            "amount": 45,
            "description": "Morning bus ticket",
            "occurred_at": "2026-12-02T08:30",
        }
        db.create_transaction(self.db_path, payload)
        with self.assertRaises(db.DuplicateTransactionError):
            db.create_transaction(self.db_path, payload)

        tx2 = db.create_transaction(self.db_path, {**payload, "allow_duplicate": True})
        self.assertIsNotNone(tx2["id"])

    def test_savings_withdrawal_cannot_exceed_savings(self) -> None:
        db.create_transaction(
            self.db_path,
            {"type": "savings_transfer", "amount": 1000, "description": "Deposit", "occurred_at": "2026-12-01T10:00"},
        )
        with self.assertRaises(db.ValidationError):
            db.create_transaction(
                self.db_path,
                {"type": "savings_withdrawal", "amount": 1200, "description": "Too much", "occurred_at": "2026-12-02T10:00"},
            )

    def test_edit_delete_transaction_recalculates(self) -> None:
        tx = db.create_transaction(
            self.db_path,
            {"type": "expense", "category_id": "cat_food", "amount": 400, "description": "Thali", "occurred_at": "2026-12-02T13:00"},
        )
        db.update_transaction(
            self.db_path,
            tx["id"],
            {"type": "expense", "category_id": "cat_food", "amount": 250, "description": "Thali edited", "occurred_at": "2026-12-02T13:00"},
        )
        s1 = db.get_app_state(self.db_path, "2026-12")
        self.assertEqual(s1["summary"]["monthly_spent"], 250.0)

        db.delete_transaction(self.db_path, tx["id"])
        s2 = db.get_app_state(self.db_path, "2026-12")
        self.assertEqual(s2["summary"]["monthly_spent"], 0.0)

    def test_category_crud_and_backup_restore_csv(self) -> None:
        new_cat = db.create_category(
            self.db_path,
            {"name": "Subscriptions", "icon": "film", "color": "#4f46e5", "budget": 999, "month": "2026-12"},
        )
        db.create_transaction(
            self.db_path,
            {"type": "expense", "category_id": new_cat["id"], "amount": 199, "description": "OTT Plan", "occurred_at": "2026-12-02T10:00"},
        )
        backup = db.export_backup(self.db_path)
        csv_text = db.export_transactions_csv(self.db_path, month="2026-12")
        self.assertIn("OTT Plan", csv_text)

        db.delete_category(self.db_path, new_cat["id"], reassign_to="cat_misc")
        state = db.get_app_state(self.db_path, "2026-12")
        misc = next(c for c in state["categories"] if c["id"] == "cat_misc")
        self.assertEqual(misc["spent"], 199.0)

        res = db.restore_backup(self.db_path, backup)
        self.assertEqual(res["transactions"], 1)
        restored_state = db.get_app_state(self.db_path, "2026-12")
        self.assertTrue(any(c["name"] == "Subscriptions" for c in restored_state["categories"]))

    def test_multi_month_isolation_and_demo_seed(self) -> None:
        db.seed_demo_data(self.db_path, "2026-12")
        dec = db.get_app_state(self.db_path, "2026-12")
        nov = db.get_app_state(self.db_path, "2026-11")
        self.assertGreater(dec["summary"]["monthly_spent"], 0)
        self.assertEqual(nov["summary"]["monthly_spent"], 0.0)
        self.assertEqual(nov["summary"]["monthly_income"], 0.0)
        self.assertGreater(len(dec["daily_trends"]), 28)

        db.reset_all_data(self.db_path)
        cleared = db.get_app_state(self.db_path, "2026-12")
        self.assertEqual(len(cleared["all_transactions"]), 0)
        self.assertEqual(len(cleared["categories"]), 10)

    def test_category_fixed_pay_presets(self) -> None:
        p1 = db.create_category_preset(
            self.db_path, "cat_rickshaw", {"amount": 30, "label": "Office Auto"}
        )
        state = db.get_app_state(self.db_path, "2026-12")
        rickshaw = next(c for c in state["categories"] if c["id"] == "cat_rickshaw")
        self.assertEqual(len(rickshaw["presets"]), 1)
        self.assertEqual(rickshaw["presets"][0]["amount"], 30.0)

        # Quick pay twice on same day works with allow_duplicate=True
        db.create_transaction(
            self.db_path,
            {
                "type": "expense",
                "category_id": "cat_rickshaw",
                "amount": p1["amount"],
                "description": p1["label"],
                "occurred_at": "2026-12-02T09:00",
                "allow_duplicate": True,
            },
        )
        db.create_transaction(
            self.db_path,
            {
                "type": "expense",
                "category_id": "cat_rickshaw",
                "amount": p1["amount"],
                "description": p1["label"],
                "occurred_at": "2026-12-02T18:30",
                "allow_duplicate": True,
            },
        )

        # Backup & restore preserves presets
        backup = db.export_backup(self.db_path)
        db.restore_backup(self.db_path, backup)
        after = db.get_app_state(self.db_path, "2026-12")
        rickshaw_after = next(c for c in after["categories"] if c["id"] == "cat_rickshaw")
        self.assertEqual(rickshaw_after["spent"], 60.0)
        self.assertEqual(rickshaw_after["remaining"], 540.0)
        self.assertEqual(len(rickshaw_after["presets"]), 1)

        db.delete_category_preset(self.db_path, p1["id"])
        after_del = db.get_app_state(self.db_path, "2026-12")
        rickshaw_del = next(c for c in after_del["categories"] if c["id"] == "cat_rickshaw")
        self.assertEqual(len(rickshaw_del["presets"]), 0)

        # Create category with optional fixed_amount directly
        cat_with_fix = db.create_category(
            self.db_path,
            {"name": "Cab", "icon": "rickshaw", "color": "#2563eb", "budget": 1000, "fixed_amount": 75, "month": "2026-12"},
        )
        self.assertEqual(len(cat_with_fix["presets"]), 1)
        self.assertEqual(cat_with_fix["presets"][0]["amount"], 75.0)

    def test_pin_category_and_reset_spending(self) -> None:
        # Pin Emergency -> should move to index 0
        db.update_category(self.db_path, "cat_emergency", {"is_pinned": True, "month": "2026-12"})
        state = db.get_app_state(self.db_path, "2026-12")
        self.assertEqual(state["categories"][0]["id"], "cat_emergency")
        self.assertTrue(state["categories"][0]["is_pinned"])

        # Add two expenses to Bus, then undo last, then reset all
        db.create_transaction(
            self.db_path,
            {"type": "expense", "category_id": "cat_bus", "amount": 25, "description": "Bus 1", "occurred_at": "2026-12-02T09:00"},
        )
        db.create_transaction(
            self.db_path,
            {"type": "expense", "category_id": "cat_bus", "amount": 35, "description": "Bus 2", "occurred_at": "2026-12-02T18:00"},
        )
        res_last = db.reset_category_spending(self.db_path, "cat_bus", month="2026-12", mode="last")
        self.assertEqual(res_last["deleted_count"], 1)
        self.assertEqual(res_last["deleted_amount"], 35.0)

        s1 = db.get_app_state(self.db_path, "2026-12")
        bus1 = next(c for c in s1["categories"] if c["id"] == "cat_bus")
        self.assertEqual(bus1["spent"], 25.0)

        res_all = db.reset_category_spending(self.db_path, "cat_bus", month="2026-12", mode="all")
        self.assertEqual(res_all["deleted_count"], 1)
        self.assertEqual(res_all["deleted_amount"], 25.0)

        s2 = db.get_app_state(self.db_path, "2026-12")
        bus2 = next(c for c in s2["categories"] if c["id"] == "cat_bus")
        self.assertEqual(bus2["spent"], 0.0)
        self.assertEqual(bus2["remaining"], bus2["budget"])

    def test_llm_compact_serializer_and_token_savings(self) -> None:
        db.seed_demo_data(self.db_path, "2026-12")
        digest = db.build_llm_context(self.db_path, "2026-12", query="food", max_tokens=500)
        self.assertIn("M:2026-12|CUR:INR|", digest["context"])
        self.assertIn("CATS(name|bud|spent|rem|pct):", digest["context"])
        self.assertLessEqual(digest["estimated_tokens"], 500)
        self.assertGreater(digest["raw_json_tokens"], digest["estimated_tokens"])
        self.assertGreater(digest["saved_percent"], 50.0)
        # Query-relevant Food transactions should be prioritized in TX block
        self.assertIn("|Food|", digest["context"])


class BudgetTrackerHTTPHandlerTests(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.tmp_dir.name) / "http_test.db"
        db.init_db(self.db_path)

    def tearDown(self) -> None:
        self.tmp_dir.cleanup()

    def test_static_and_full_api_endpoints(self) -> None:
        code, headers, body = invoke_handler(self.db_path, "GET", "/")
        self.assertEqual(code, 200)
        self.assertIn("text/html", headers["content-type"])
        self.assertIn("RupeeFlow", body.decode("utf-8"))

        code, headers, body = invoke_handler(self.db_path, "GET", "/js/app.js")
        self.assertEqual(code, 200)
        self.assertIn("application/javascript", headers["content-type"])

        code, _, body = invoke_handler(self.db_path, "GET", "/api/state?month=2026-12")
        self.assertEqual(code, 200)
        self.assertEqual(len(json.loads(body)["categories"]), 10)

        code, _, _ = invoke_handler(
            self.db_path,
            "POST",
            "/api/transactions",
            {"type": "income", "source": "Salary", "amount": 50000, "description": "Salary", "occurred_at": "2026-12-01T10:00"},
        )
        self.assertEqual(code, 201)

        exp_payload = {
            "type": "expense",
            "category_id": "cat_food",
            "amount": 350,
            "description": "Biryani",
            "occurred_at": "2026-12-02T13:00",
        }
        code, _, body = invoke_handler(self.db_path, "POST", "/api/transactions", exp_payload)
        self.assertEqual(code, 201)
        tx_id = json.loads(body)["transaction"]["id"]

        # Duplicate check returns 409
        code, _, body = invoke_handler(self.db_path, "POST", "/api/transactions", exp_payload)
        self.assertEqual(code, 409)
        self.assertEqual(json.loads(body)["error"], "duplicate")

        # Update transaction via PUT
        code, _, _ = invoke_handler(
            self.db_path,
            "PUT",
            f"/api/transactions/{tx_id}",
            {**exp_payload, "amount": 450},
        )
        self.assertEqual(code, 200)

        # Create & update category
        code, _, body = invoke_handler(
            self.db_path,
            "POST",
            "/api/categories",
            {"name": "Travel", "icon": "plane", "color": "#0891b2", "budget": 5000, "month": "2026-12"},
        )
        self.assertEqual(code, 201)
        cat_id = json.loads(body)["category"]["id"]

        code, _, _ = invoke_handler(
            self.db_path,
            "PUT",
            f"/api/categories/{cat_id}",
            {"name": "Trips", "budget": 6000, "month": "2026-12"},
        )
        self.assertEqual(code, 200)

        # Backup & CSV endpoints
        code, _, body = invoke_handler(self.db_path, "GET", "/api/backup")
        self.assertEqual(code, 200)
        backup = json.loads(body)
        self.assertEqual(len(backup["transactions"]), 2)

        code, headers, body = invoke_handler(self.db_path, "GET", "/api/export/csv?month=2026-12")
        self.assertEqual(code, 200)
        self.assertIn("text/csv", headers["content-type"])
        self.assertIn("Biryani", body.decode("utf-8"))

        # Verify state balance: 50000 - 450 = 49550
        code, _, body = invoke_handler(self.db_path, "GET", "/api/state?month=2026-12")
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["summary"]["available_balance"], 49550.0)

        # Delete transaction & category
        code, _, _ = invoke_handler(self.db_path, "DELETE", f"/api/transactions/{tx_id}")
        self.assertEqual(code, 200)

        # Preset endpoints on cat_metro
        code, _, body = invoke_handler(
            self.db_path,
            "POST",
            "/api/categories/cat_metro/presets",
            {"amount": 40, "label": "Metro Daily"},
        )
        self.assertEqual(code, 201)
        preset_id = json.loads(body)["preset"]["id"]
        code, _, _ = invoke_handler(self.db_path, "DELETE", f"/api/presets/{preset_id}")
        self.assertEqual(code, 200)

        # Pin & reset endpoints on cat_metro
        code, _, _ = invoke_handler(self.db_path, "PUT", "/api/categories/cat_metro", {"is_pinned": True})
        self.assertEqual(code, 200)
        code, _, _ = invoke_handler(
            self.db_path,
            "POST",
            "/api/transactions",
            {"type": "expense", "category_id": "cat_metro", "amount": 40, "description": "Metro", "occurred_at": "2026-12-02T10:00"},
        )
        self.assertEqual(code, 201)
        code, _, body = invoke_handler(
            self.db_path,
            "POST",
            "/api/categories/cat_metro/reset",
            {"month": "2026-12", "mode": "all"},
        )
        self.assertEqual(code, 200)
        self.assertEqual(json.loads(body)["reset"]["deleted_amount"], 40.0)

        code, _, _ = invoke_handler(self.db_path, "DELETE", f"/api/categories/{cat_id}")
        self.assertEqual(code, 200)

    def test_llm_export_endpoint(self) -> None:
        db.seed_demo_data(self.db_path, "2026-12")

        code, _, body = invoke_handler(self.db_path, "GET", "/api/export/llm?month=2026-12&q=metro")
        self.assertEqual(code, 200)
        parsed = json.loads(body)
        self.assertIn("M:2026-12|CUR:INR|", parsed["context"])
        self.assertGreater(parsed["saved_percent"], 40.0)

        code, headers, body = invoke_handler(self.db_path, "GET", "/api/export/llm?month=2026-12&download=1")
        self.assertEqual(code, 200)
        self.assertIn("text/plain", headers["content-type"])
        self.assertIn("CATS(name|bud|spent|rem|pct):", body.decode("utf-8"))

    def test_frontend_assets_and_es_imports(self) -> None:
        import re

        static_root = PROJECT_DIR / "static"
        html = (static_root / "index.html").read_text(encoding="utf-8")
        refs = re.findall(r'(?:src|href)="([^"]+)"', html)
        self.assertGreaterEqual(len(refs), 3)
        for ref in refs:
            target = static_root / ref.lstrip("/")
            self.assertTrue(target.is_file(), f"Missing HTML asset reference: {target}")

        js_files = list((static_root / "js").rglob("*.js"))
        self.assertGreaterEqual(len(js_files), 10)
        exports_map: dict[Path, set[str]] = {}
        for jf in js_files:
            txt = jf.read_text(encoding="utf-8")
            names = set(re.findall(r"export\s+(?:async\s+)?(?:function|const|let|class)\s+([A-Za-z0-9_]+)", txt))
            exports_map[jf.resolve()] = names

        for jf in js_files:
            txt = jf.read_text(encoding="utf-8")
            for syms, rel in re.findall(r'import\s+\{([^}]+)\}\s+from\s+"([^"]+)"', txt, flags=re.DOTALL):
                target = (jf.parent / rel).resolve()
                self.assertTrue(target.is_file(), f"Missing import {rel} in {jf}")
                for sym in [s.strip() for s in syms.split(",") if s.strip()]:
                    self.assertIn(sym, exports_map[target], f"Missing export {sym} in {target} (from {jf})")


if __name__ == "__main__":
    unittest.main(verbosity=2)
