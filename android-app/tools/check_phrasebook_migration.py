"""Run the real Android Room phrasebook v1→v2 SQL on a sterile SQLite fixture.

This is a machine check of SQL/rollback/schema, not an Android runtime
MigrationTestHelper or a device test. No local user database is opened.
"""
from pathlib import Path
import re
import sqlite3
import unittest

ROOT = Path(__file__).resolve().parent.parent
MIGRATION = ROOT / "app/src/main/java/ru/neriva/app/data/db/NerivaDatabase.kt"
DAO = MIGRATION.with_name("Daos.kt")
V1 = (
    "CREATE TABLE phrasebook (id TEXT NOT NULL PRIMARY KEY, phrase TEXT NOT NULL,"
    "translation TEXT, note TEXT, source TEXT, language TEXT, createdAt TEXT)"
)

def migration_sql():
    text = MIGRATION.read_text(encoding="utf-8")
    section = text.split("object : Migration(1, 2) {", 1)[1].split("@Volatile", 1)[0]
    matches = re.findall(r'db\.execSQL\(\s*("""[\s\S]*?"""|"[^"]*")', section)
    if len(matches) != 2:
        raise AssertionError("The production migration changed; review this fixture.")
    return [s[3:-3] if s.startswith('"""') else s[1:-1] for s in matches]

def scoped_dao_sql(operation):
    pattern = r'@Query\("([^"]+)"\)\s*(?:suspend\s+)?fun\s+' + operation + r'\('
    match = re.search(pattern, DAO.read_text(encoding="utf-8"))
    if match is None:
        raise AssertionError("The production DAO changed; review this fixture.")
    return match.group(1)

class PhrasebookRoomSQLTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.execute("PRAGMA user_version=1")
        self.db.execute(V1)
        self.db.execute("INSERT INTO phrasebook(id, phrase) VALUES('shared-id','Unverifiable v1 cache')")
        self.db.commit()
        self.addCleanup(self.db.close)

    def migrate(self):
        with self.db:
            self.db.execute("BEGIN")  # Match Room's enclosing transaction.
            for sql in migration_sql():
                self.db.execute(sql)
            self.db.execute("PRAGMA user_version=2")

    def test_actual_sql_quarantines_unowned_v1_and_matches_v2_primary_key(self):
        self.migrate()
        self.assertEqual(self.db.execute("PRAGMA user_version").fetchone(), (2,))
        self.assertEqual(self.db.execute("SELECT count(*) FROM phrasebook").fetchone(), (0,))
        expected = [
            ("id", "TEXT", 1, 2), ("phrase", "TEXT", 1, 0), ("translation", "TEXT", 0, 0),
            ("note", "TEXT", 0, 0), ("source", "TEXT", 0, 0), ("language", "TEXT", 0, 0),
            ("createdAt", "TEXT", 0, 0), ("profile", "TEXT", 1, 1),
        ]
        self.assertEqual([(r[1], r[2], r[3], r[5]) for r in self.db.execute("PRAGMA table_info(phrasebook)")], expected)

    def test_production_queries_are_account_local_with_duplicate_ids(self):
        self.migrate()
        self.db.execute("INSERT INTO phrasebook(id,phrase,profile) VALUES('same','A private','profile-a')")
        self.db.execute("INSERT INTO phrasebook(id,phrase,profile) VALUES('same','B private','profile-b')")
        read = scoped_dao_sql("getAll")
        delete = scoped_dao_sql("clear")
        self.assertEqual([r[1] for r in self.db.execute(read, {"profile": "profile-b"})], ["B private"])
        self.db.execute(delete, {"profile": "profile-a"})
        self.assertEqual([r[1] for r in self.db.execute(read, {"profile": "profile-b"})], ["B private"])
        self.assertEqual(self.db.execute(read, {"profile": "profile-a"}).fetchall(), [])

    def test_failure_rolls_back_schema_and_existing_v1_cache(self):
        with self.assertRaises(sqlite3.IntegrityError):
            with self.db:
                self.db.execute("BEGIN")
                for sql in migration_sql():
                    self.db.execute(sql)
                self.db.execute("INSERT INTO phrasebook(id,phrase) VALUES('bad','missing profile')")
        self.assertEqual(self.db.execute("PRAGMA user_version").fetchone(), (1,))
        self.assertEqual(self.db.execute("SELECT phrase FROM phrasebook").fetchone(), ("Unverifiable v1 cache",))

if __name__ == "__main__":
    unittest.main(verbosity=2)
