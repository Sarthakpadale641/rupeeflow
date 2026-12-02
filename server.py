"""HTTP server & REST API for Personal Budget & Expense Tracker."""

from __future__ import annotations

import argparse
import json
import mimetypes
import threading
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, unquote, urlparse

import db

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/manifest+json", ".webmanifest")


class BudgetHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = True

    def __init__(self, server_address: tuple[str, int], handler_class: type[BaseHTTPRequestHandler], db_path: Path):
        self.db_path = db_path
        super().__init__(server_address, handler_class)


class BudgetRequestHandler(BaseHTTPRequestHandler):
    server: BudgetHTTPServer

    def log_message(self, format: str, *args: Any) -> None:
        # Keep console concise
        pass

    def _send_json(self, status: int, payload: Any) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_bytes(self, status: int, content_type: str, data: bytes, *, filename: str | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        if filename:
            self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.end_headers()
        self.wfile.write(data)

    def _read_json_body(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0:
            return {}
        if length > 10 * 1024 * 1024:
            raise db.ValidationError("Payload too large.")
        raw = self.rfile.read(length)
        try:
            data = json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise db.ValidationError("Invalid JSON request body.") from exc
        if not isinstance(data, dict):
            raise db.ValidationError("JSON body must be an object.")
        return data

    def _serve_static(self, rel_path: str) -> None:
        clean = rel_path.lstrip("/") or "index.html"
        target = (STATIC_DIR / clean).resolve()
        try:
            target.relative_to(STATIC_DIR.resolve())
        except ValueError:
            self._send_json(403, {"error": "forbidden"})
            return

        if target.is_dir():
            target = target / "index.html"
        if not target.is_file():
            # SPA fallback for clean routes
            if "." not in Path(clean).name:
                target = STATIC_DIR / "index.html"
            else:
                self._send_json(404, {"error": "not_found"})
                return

        mime, _ = mimetypes.guess_type(str(target))
        content_type = mime or "application/octet-stream"
        if content_type.startswith("text/") or content_type in ("application/javascript", "image/svg+xml"):
            content_type = f"{content_type}; charset=utf-8"
        self._send_bytes(200, content_type, target.read_bytes())

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        qs = parse_qs(parsed.query)
        db_path = self.server.db_path

        try:
            if path == "/api/health":
                self._send_json(200, {"status": "ok"})
                return

            if path == "/api/state":
                month = qs.get("month", [None])[0]
                self._send_json(200, db.get_app_state(db_path, month=month))
                return

            if path == "/api/transactions":
                rows = db.query_transactions(
                    db_path,
                    month=qs.get("month", [None])[0],
                    tx_type=qs.get("type", [None])[0],
                    category_id=qs.get("category_id", [None])[0],
                    search=qs.get("q", [None])[0],
                    from_date=qs.get("from_date", [None])[0],
                    to_date=qs.get("to_date", [None])[0],
                    period=qs.get("period", [None])[0],
                )
                self._send_json(200, {"transactions": rows})
                return

            if path == "/api/backup":
                backup = db.export_backup(db_path)
                body = json.dumps(backup, ensure_ascii=False, indent=2).encode("utf-8")
                self._send_bytes(
                    200,
                    "application/json; charset=utf-8",
                    body,
                    filename=f"budget-backup-{db.current_month_str()}.json",
                )
                return

            if path == "/api/export/csv":
                month = qs.get("month", [None])[0]
                tx_type = qs.get("type", [None])[0]
                category_id = qs.get("category_id", [None])[0]
                csv_text = db.export_transactions_csv(
                    db_path,
                    month=month,
                    tx_type=tx_type,
                    category_id=category_id,
                )
                suffix = month or "all"
                self._send_bytes(
                    200,
                    "text/csv; charset=utf-8",
                    csv_text.encode("utf-8"),
                    filename=f"transactions-{suffix}.csv",
                )
                return

            if path == "/api/export/llm":
                month = qs.get("month", [None])[0]
                query = qs.get("q", [None])[0]
                try:
                    max_tokens = min(2000, max(200, int(qs.get("max_tokens", ["650"])[0])))
                except ValueError as exc:
                    raise db.ValidationError("max_tokens must be an integer.") from exc
                digest = db.build_llm_context(db_path, month=month, query=query, max_tokens=max_tokens)
                if qs.get("download", ["0"])[0] == "1":
                    content = (
                        f"# RupeeFlow Compact LLM Digest ({digest['month']})\n"
                        f"# Est. Tokens: {digest['estimated_tokens']} (Raw JSON: {digest['raw_json_tokens']}, Saved: {digest['saved_percent']}%)\n\n"
                        f"{digest['context']}\n"
                    )
                    self._send_bytes(
                        200,
                        "text/plain; charset=utf-8",
                        content.encode("utf-8"),
                        filename=f"rupeeflow-llm-{digest['month']}.txt",
                    )
                    return
                self._send_json(200, digest)
                return

            if path.startswith("/api/"):
                self._send_json(404, {"error": "not_found", "message": "API endpoint not found."})
                return

            self._serve_static(path)
        except db.ValidationError as exc:
            self._send_json(400, {"error": "validation_error", "message": str(exc)})
        except Exception as exc:
            self._send_json(500, {"error": "server_error", "message": str(exc)})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        db_path = self.server.db_path

        try:
            body = self._read_json_body()

            if path == "/api/transactions":
                tx = db.create_transaction(db_path, body)
                self._send_json(201, {"transaction": tx})
                return

            if path == "/api/categories":
                cat = db.create_category(db_path, body)
                self._send_json(201, {"category": cat})
                return

            if path.startswith("/api/categories/") and path.endswith("/presets"):
                cat_id = path[len("/api/categories/") : -len("/presets")].strip("/")
                preset = db.create_category_preset(db_path, cat_id, body)
                self._send_json(201, {"preset": preset})
                return

            if path.startswith("/api/categories/") and path.endswith("/reset"):
                cat_id = path[len("/api/categories/") : -len("/reset")].strip("/")
                result = db.reset_category_spending(
                    db_path,
                    cat_id,
                    month=body.get("month"),
                    mode=str(body.get("mode") or "all"),
                )
                self._send_json(200, {"reset": result})
                return

            if path == "/api/restore":
                summary = db.restore_backup(db_path, body)
                self._send_json(200, {"restored": summary})
                return

            if path == "/api/demo/load":
                month = body.get("month")
                db.seed_demo_data(db_path, month=month)
                self._send_json(200, {"status": "demo_loaded"})
                return

            if path == "/api/demo/clear":
                db.reset_all_data(db_path)
                self._send_json(200, {"status": "reset"})
                return

            self._send_json(404, {"error": "not_found", "message": "API endpoint not found."})
        except db.DuplicateTransactionError as exc:
            self._send_json(
                409,
                {
                    "error": "duplicate",
                    "message": str(exc),
                    "existing": exc.existing,
                },
            )
        except db.ValidationError as exc:
            self._send_json(400, {"error": "validation_error", "message": str(exc)})
        except Exception as exc:
            self._send_json(500, {"error": "server_error", "message": str(exc)})

    def do_PUT(self) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        db_path = self.server.db_path

        try:
            body = self._read_json_body()

            if path.startswith("/api/transactions/"):
                tx_id = path.split("/api/transactions/", 1)[1].strip("/")
                tx = db.update_transaction(db_path, tx_id, body)
                self._send_json(200, {"transaction": tx})
                return

            if path.startswith("/api/categories/"):
                cat_id = path.split("/api/categories/", 1)[1].strip("/")
                cat = db.update_category(db_path, cat_id, body)
                self._send_json(200, {"category": cat})
                return

            if path == "/api/settings":
                settings = db.update_settings(db_path, body)
                self._send_json(200, {"settings": settings})
                return

            self._send_json(404, {"error": "not_found", "message": "API endpoint not found."})
        except db.ValidationError as exc:
            self._send_json(400, {"error": "validation_error", "message": str(exc)})
        except Exception as exc:
            self._send_json(500, {"error": "server_error", "message": str(exc)})

    def do_DELETE(self) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        qs = parse_qs(parsed.query)
        db_path = self.server.db_path

        try:
            if path.startswith("/api/transactions/"):
                tx_id = path.split("/api/transactions/", 1)[1].strip("/")
                db.delete_transaction(db_path, tx_id)
                self._send_json(200, {"deleted": tx_id})
                return

            if path.startswith("/api/categories/"):
                cat_id = path.split("/api/categories/", 1)[1].strip("/")
                reassign_to = qs.get("reassign_to", [None])[0]
                delete_txs = qs.get("delete_transactions", ["false"])[0].lower() == "true"
                db.delete_category(
                    db_path,
                    cat_id,
                    reassign_to=reassign_to,
                    delete_transactions=delete_txs,
                )
                self._send_json(200, {"deleted": cat_id})
                return

            if path.startswith("/api/presets/"):
                preset_id = path.split("/api/presets/", 1)[1].strip("/")
                db.delete_category_preset(db_path, preset_id)
                self._send_json(200, {"deleted": preset_id})
                return

            self._send_json(404, {"error": "not_found", "message": "API endpoint not found."})
        except db.ValidationError as exc:
            self._send_json(400, {"error": "validation_error", "message": str(exc)})
        except Exception as exc:
            self._send_json(500, {"error": "server_error", "message": str(exc)})


def create_server(
    host: str = "127.0.0.1",
    port: int = 8000,
    db_path: Path | str = db.DEFAULT_DB_PATH,
) -> BudgetHTTPServer:
    resolved_db = Path(db_path)
    db.init_db(resolved_db)
    return BudgetHTTPServer((host, port), BudgetRequestHandler, resolved_db)


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Personal Budget & Expense Tracker server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--db", default=str(db.DEFAULT_DB_PATH))
    parser.add_argument("--open", action="store_true", help="Open browser automatically")
    args = parser.parse_args()

    server = create_server(args.host, args.port, args.db)
    url = f"http://{args.host}:{server.server_address[1]}"
    print(f"Personal Budget & Expense Tracker running at {url}")
    print(f"SQLite database: {args.db}")
    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down...")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
