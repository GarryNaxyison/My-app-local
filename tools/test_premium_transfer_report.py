import runpy
import sqlite3
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

report = runpy.run_path(str(Path(__file__).with_name("premium-transfer-report.py")))["report"]


class PremiumTransferReportTest(unittest.TestCase):
    def test_uses_mature_cohorts_and_bounded_outcomes(self):
        start = datetime(2026, 11, 1, tzinfo=timezone.utc)
        with sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE learning_events (telegram_id, event_id, stage, format, created_at)")
            for user, event, stage, format_, day in (
                (1, "premium-transfer-v1", "premium_transfer_control", "", 0),
                (2, "premium-transfer-v1", "premium_transfer_offer", "", 1),
                (3, "premium-transfer-v1", "premium_transfer_offer", "", 0),
                (1, "purchase", "premium_transfer_purchased", "", 3),
                (1, "return", "today_opened", "", 7),
                (1, "retry", "retry_submitted", "voice", 2),
                (3, "late-purchase", "premium_transfer_purchased", "", 7),
                (3, "too-early", "today_opened", "", 6),
                (3, "too-late", "lesson_started", "", 8),
            ):
                db.execute("INSERT INTO learning_events VALUES (?, ?, ?, ?, ?)",
                           (user, event, stage, format_, (start + timedelta(days=day)).isoformat()))
            result = report(db, start + timedelta(days=8))
            db.execute("""CREATE TABLE premium_transfer_outcomes
                (telegram_id, free_started, free_completed, voice_calls, voice_priced, voice_credits)""")
            db.execute("INSERT INTO premium_transfer_outcomes VALUES (1, 1, 1, 3, 2, 0.25)")
            current = report(db, start + timedelta(days=8))
            self.assertEqual(current["control"]["free_completion_rate"], 1)
            self.assertEqual(current["control"]["voice_calls"], 3)
            self.assertEqual(current["control"]["voice_priced"], 2)
            self.assertEqual(current["control"]["voice_credits"], 0.25)
            self.assertIsNone(current["offer"]["voice_credits"])
        self.assertEqual(result["control"], {
            "shown": 0, "clicked": 0, "after_click": 0,
            "learners": 1, "purchasers": 1, "day_seven_returns": 1,
            "free_started": 0, "free_completed": 0, "free_completion_rate": None,
            "voice_calls": 0, "voice_priced": 0, "voice_credits": None,
            "recorded_voice_retries": 1, "purchase_rate": 1, "day_seven_return_rate": 1,
        })
        self.assertEqual(result["offer"]["learners"], 1)
        self.assertEqual(result["offer"]["purchase_rate"], 0)
        self.assertEqual(result["offer"]["day_seven_return_rate"], 0)

    def test_click_counts_as_exposure_and_only_later_payments_count(self):
        start = datetime(2026, 11, 1, tzinfo=timezone.utc)
        with sqlite3.connect(":memory:") as db:
            db.execute("CREATE TABLE learning_events (telegram_id, event_id, stage, format, created_at)")
            for user, stage, day in (
                (1, "purchased", 1), (1, "clicked", 2),
                (2, "shown", 1), (2, "clicked", 2), (2, "purchased", 3),
                (3, "shown", 6), (3, "clicked", 7), (4, "shown", 7),
            ):
                db.execute("INSERT INTO learning_events VALUES (?, ?, ?, '', ?)",
                           (user, stage, "premium_transfer_" + stage, (start + timedelta(days=day)).isoformat()))
            for user in range(1, 5):
                db.execute("INSERT INTO learning_events VALUES (?, 'premium-transfer-v1', 'premium_transfer_offer', '', ?)",
                           (user, start.isoformat()))
            group = report(db, start + timedelta(days=8))["offer"]
            self.assertEqual((group["shown"], group["clicked"], group["after_click"]), (3, 2, 1))
