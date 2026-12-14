"""Report aggregate Premium experiment outcomes from SQLite (read-only)."""

import argparse
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path


def report(db, as_of):
    db.row_factory = sqlite3.Row
    query = Path(__file__).with_name("premium-transfer.sql").read_text(encoding="utf8")
    if not db.execute("SELECT 1 FROM sqlite_master WHERE name='premium_transfer_outcomes'").fetchone():
        # Databases from before outcome tracking still support payment and D7 reports.
        query = query.replace("WITH enrolled", """WITH premium_transfer_outcomes AS (
            SELECT NULL telegram_id, 0 free_started, 0 free_completed, 0 voice_calls,
                   0 voice_priced, 0 voice_credits WHERE 0
        ), enrolled""")
    rows = db.execute(
        query,
        (as_of.isoformat(),),
    )
    result = {variant: {
        "shown": 0, "clicked": 0, "after_click": 0,
        "learners": 0, "purchasers": 0, "day_seven_returns": 0, "recorded_voice_retries": 0,
        "free_started": 0, "free_completed": 0, "free_completion_rate": None,
        "voice_calls": 0, "voice_priced": 0, "voice_credits": None,
        "purchase_rate": None, "day_seven_return_rate": None,
    } for variant in ("control", "offer")}
    for row in rows:
        metrics = dict(row)
        variant = metrics.pop("variant").removeprefix("premium_transfer_")
        metrics["purchase_rate"] = row["purchasers"] / row["learners"]
        metrics["day_seven_return_rate"] = row["day_seven_returns"] / row["learners"]
        metrics["free_completion_rate"] = row["free_completed"] / row["free_started"] if row["free_started"] else None
        if not row["voice_priced"]:
            metrics["voice_credits"] = None
        result[variant] = metrics
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("database", type=Path)
    args = parser.parse_args()
    with sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True) as db:
        print(json.dumps(report(db, datetime.now(timezone.utc)), indent=2))
