package main

import (
	"database/sql"
	"fmt"
	"maps"
)

const mistakeTableDefinition = `(
	telegram_id INTEGER NOT NULL,
	word TEXT NOT NULL,
	language TEXT NOT NULL DEFAULT 'en',
	correction TEXT NOT NULL,
	explanation TEXT NOT NULL DEFAULT '',
	added_at TEXT NOT NULL,
	PRIMARY KEY (telegram_id, language, word, correction)
)`

// The queue and JSON store already scope the word/correction pair by language.
// Repair the old SQLite primary key without translating, trimming or re-dating rows.
func (s *sqliteStore) migrateMistakeLanguageKey() error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	rows, err := tx.Query("PRAGMA table_info(mistakes)")
	if err != nil {
		return err
	}
	key := make(map[string]int)
	for rows.Next() {
		var cid, required, order int
		var name, kind string
		var defaultValue sql.NullString
		if err := rows.Scan(&cid, &name, &kind, &required, &defaultValue, &order); err != nil {
			rows.Close()
			return err
		}
		if order != 0 {
			key[name] = order
		}
	}
	err = rows.Err()
	rows.Close()
	if err != nil {
		return err
	}
	desired := map[string]int{"telegram_id": 1, "language": 2, "word": 3, "correction": 4}
	if maps.Equal(key, desired) {
		return nil
	}
	legacy := map[string]int{"telegram_id": 1, "word": 2, "correction": 3}
	if !maps.Equal(key, legacy) {
		return fmt.Errorf("mistakes migration: unexpected existing primary key")
	}
	// The standard index is re-created during init. Never silently discard
	// extra local constraints, indexes or triggers on a customized database.
	var customObjects int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE tbl_name='mistakes'
		AND type IN ('index','trigger') AND sql IS NOT NULL AND name<>'idx_mistakes_user_language_added'`).Scan(&customObjects); err != nil {
		return err
	}
	if customObjects != 0 {
		return fmt.Errorf("mistakes migration: unexpected custom index or trigger")
	}

	var before int64
	if err := tx.QueryRow("SELECT COUNT(*) FROM mistakes").Scan(&before); err != nil {
		return err
	}
	if _, err := tx.Exec("CREATE TABLE mistakes_multilingual_next " + mistakeTableDefinition); err != nil {
		return err
	}
	result, err := tx.Exec(`INSERT INTO mistakes_multilingual_next (telegram_id,word,language,correction,explanation,added_at)
		SELECT telegram_id,word,language,correction,explanation,added_at FROM mistakes`)
	if err != nil {
		return err
	}
	copied, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if copied != before {
		return fmt.Errorf("mistakes migration: copied %d of %d rows", copied, before)
	}
	if _, err := tx.Exec("DROP TABLE mistakes"); err != nil {
		return err
	}
	if _, err := tx.Exec("ALTER TABLE mistakes_multilingual_next RENAME TO mistakes"); err != nil {
		return err
	}
	return tx.Commit()
}
