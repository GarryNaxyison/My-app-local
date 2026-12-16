package main

import (
	"path/filepath"
	"testing"
	"time"
)

func TestMistakeLanguageMigrationPreservesRowsAndScopesQueue(t *testing.T) {
	for _, hadLanguage := range []bool{false, true} {
		name := "before-language-column"
		if hadLanguage {
			name = "legacy-language-column"
		}
		t.Run(name, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "old.sqlite")
			s, err := newSQLiteStore(path, "")
			if err != nil {
				t.Fatal(err)
			}
			const learner, neighbor = int64(501), int64(502)
			for _, id := range []int64{learner, neighbor} {
				if _, err := s.getOrCreateUser(id, "fixture"); err != nil {
					t.Fatal(err)
				}
			}
			// Manufacture the exact historical table layouts in the fresh fixture.
			if _, err := s.db.Exec("DROP TABLE mistakes"); err != nil {
				t.Fatal(err)
			}
			languageSQL := ""
			if hadLanguage {
				languageSQL = "language TEXT NOT NULL DEFAULT 'en',"
			}
			if _, err := s.db.Exec(`CREATE TABLE mistakes (
				telegram_id INTEGER NOT NULL, word TEXT NOT NULL, ` + languageSQL + `
				correction TEXT NOT NULL, explanation TEXT NOT NULL DEFAULT '', added_at TEXT NOT NULL,
				PRIMARY KEY (telegram_id,word,correction))`); err != nil {
				t.Fatal(err)
			}
			if hadLanguage {
				if _, err := s.db.Exec(`CREATE INDEX idx_mistakes_user_language_added ON mistakes(telegram_id,language,added_at DESC)`); err != nil {
					t.Fatal(err)
				}
			}
			first := time.Date(2026, 11, 1, 10, 3, 4, 345, time.UTC)
			second := first.Add(time.Hour)
			for _, entry := range []struct {
				id                            int64
				word, correction, explanation string
				added                         time.Time
			}{
				{learner, "menu", "the menu", "original explanation", second},
				{learner, "earlier", "the earlier entry", "dated first", first},
				{neighbor, "menu", "the menu", "another account", first},
			} {
				if _, err := s.db.Exec(`INSERT INTO mistakes (telegram_id,word,correction,explanation,added_at) VALUES (?,?,?,?,?)`,
					entry.id, entry.word, entry.correction, entry.explanation, formatDBTime(entry.added)); err != nil {
					t.Fatal(err)
				}
			}
			if err := s.db.Close(); err != nil {
				t.Fatal(err)
			}

			s, err = newSQLiteStore(path, "")
			if err != nil {
				t.Fatal(err)
			}
			defer func() { _ = s.db.Close() }()
			var text, date, language string
			if err := s.db.QueryRow(`SELECT explanation,added_at,language FROM mistakes WHERE telegram_id=? AND word='menu'`, learner).
				Scan(&text, &date, &language); err != nil || text != "original explanation" || date != formatDBTime(second) || language != "en" {
				t.Fatalf("migration changed existing content, language or timestamp: (%q %q %q), %v", text, date, language, err)
			}
			duplicate := mistakeEntry{Word: "menu", Correction: "the menu", Explanation: "different language", AddedAt: second}
			if err := s.addMistakes(learner, "de", []mistakeEntry{duplicate}); err != nil {
				t.Fatal(err)
			}
			// Reopening the migrated store should neither fail nor recopy data.
			if err := s.db.Close(); err != nil {
				t.Fatal(err)
			}
			s, err = newSQLiteStore(path, "")
			if err != nil {
				t.Fatal(err)
			}
			english, err := s.getOrCreateUser(learner, "fixture")
			if err != nil {
				t.Fatal(err)
			}
			queue, err := listLearningReviews(s, english, second.Add(time.Hour))
			if err != nil || len(queue) != 2 || queue[0].Title != "earlier" || queue[1].Title != "menu" ||
				!queue[0].DueAt.Equal(first) || !queue[1].DueAt.Equal(second) {
				t.Fatalf("English queue did not preserve date ordering and source: %#v, %v", queue, err)
			}
			enID := queue[1].ID
			other, err := s.getOrCreateUser(neighbor, "fixture")
			if err != nil || len(other.Mistakes) != 1 || other.Mistakes[0].Explanation != "another account" {
				t.Fatalf("other account changed: %v", err)
			}

			if err := s.setLearningLanguage(learner, "de"); err != nil {
				t.Fatal(err)
			}
			german, err := s.getOrCreateUser(learner, "fixture")
			if err != nil {
				t.Fatal(err)
			}
			queue, err = listLearningReviews(s, german, second.Add(time.Hour))
			if err != nil || len(queue) != 1 || queue[0].Title != "menu" || queue[0].ID == enID {
				t.Fatalf("a separate German correction was not queued: %#v, %v", queue, err)
			}
			duplicate.Language = "de"
			mode := modeWebMistakePrefix + queue[0].ID
			if err := s.setMode(learner, mode); err != nil {
				t.Fatal(err)
			}
			if complete, err := s.completeMistakeReview(learner, mode, duplicate); err != nil || !complete {
				t.Fatalf("German correction did not complete: %v", err)
			}
			rows, err := s.getMistakes(learner)
			if err != nil || len(rows) != 2 || rows[1].Language != "en" || rows[1].Explanation != "original explanation" {
				t.Fatalf("finishing the German review removed another language: %#v, %v", rows, err)
			}
			if after, err := s.getMistakes(neighbor); err != nil || len(after) != 1 || after[0].Explanation != "another account" {
				t.Fatalf("review changed another account: %#v, %v", after, err)
			}
		})
	}
}
