# RupeeFlow — Personal Budget & Expense Tracker

A full-stack, mobile-first Personal Budget & Expense Tracker built with Python (SQLite + HTTP REST API) and a modular ES-module frontend tailored for Indian Rupees (`₹`).

## Quick Start (PC)

1. Double-click `start.bat` **or** run in terminal:
   ```powershell
   python server.py --open
   ```
2. Open `http://127.0.0.1:8000` in your browser.

## Run on Android via ADB (USB Port Forwarding + PWA)

1. Enable **USB Debugging** in Android Developer Options and connect your phone via USB.
2. When prompted on your phone, tap **Allow USB debugging**.
3. Double-click `android_adb_start.bat` (or run `adb reverse tcp:8000 tcp:8000` and start `python server.py`).
4. RupeeFlow will open on your phone at `http://127.0.0.1:8000`. In Chrome, tap the menu (`⋮`) -> **Add to Home screen / Install app** to use it like a native app.

## Project Structure

- `server.py` — Threaded HTTP server + JSON REST API + static file server
- `db.py` — SQLite schema, default categories, calculation engine, backup/restore & CSV export
- `static/index.html` — Responsive web app shell
- `static/css/tokens.css`, `static/css/app.css` — Light/dark themes and mobile-first UI styles
- `static/js/` — Modular state store, SVG charts, modals, dashboard, category ledger, transaction manager, savings, and monthly reports
- `tests/test_app.py` — Unit and live HTTP API integration tests

## Running Tests

```powershell
python -m unittest discover -s tests -v
```
