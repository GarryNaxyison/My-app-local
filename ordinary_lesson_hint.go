package main

import (
	"regexp"
	"strings"
	"unicode"
	"unicode/utf8"
)

var ordinaryHintTokens = regexp.MustCompile(`[\p{L}\p{M}\p{N}]+(?:['’‑-][\p{L}\p{M}\p{N}]+)*`)
var ordinaryHintNumbers = regexp.MustCompile(`\p{N}+`)
var ordinaryHintTypography = strings.NewReplacer("’", "'", "‘", "'", "‑", "-")

const ordinaryHintOuter = " \t\r\n.,!?;:\"“”„«»。！？"

func ordinaryHintNormalize(text string) string {
	return strings.ToLower(ordinaryHintTypography.Replace(strings.Join(strings.Fields(strings.Trim(text, ordinaryHintOuter)), " ")))
}

func ordinaryHintSourceSpan(answer, quote, language string) (start, end int, ok bool) {
	quote = ordinaryHintNormalize(quote)
	count := len(ordinaryHintTokens.FindAllStringIndex(quote, -1))
	if count == 0 || count > 18 || utf8.RuneCountInString(quote) > 160 {
		return 0, 0, false
	}
	tokens := ordinaryHintTokens.FindAllStringIndex(answer, -1)
	exact, yo := 0, 0
	var yoStart, yoEnd int
	for i := 0; i+count <= len(tokens); i++ {
		s, e := tokens[i][0], tokens[i+count-1][1]
		part := ordinaryHintNormalize(answer[s:e])
		if part == quote {
			exact++
			start, end = s, e
		} else if language == "ru" && strings.ReplaceAll(part, "ё", "е") == strings.ReplaceAll(quote, "ё", "е") {
			yo++
			yoStart, yoEnd = s, e
		}
	}
	if exact == 1 {
		return start, end, true
	}
	if exact == 0 && yo == 1 {
		return yoStart, yoEnd, true
	}
	return 0, 0, false
}

func ordinaryHintPlain(s string, limit int) bool {
	if !utf8.ValidString(s) || utf8.RuneCountInString(s) > limit || strings.ContainsAny(s, "\r\n") {
		return false
	}
	for _, r := range s {
		if unicode.IsControl(r) {
			return false
		}
	}
	return true
}

func ordinaryHintHasScript(text, language string) bool {
	if language != "en" && language != "ru" {
		return true
	}
	for _, r := range text {
		if language == "en" && unicode.Is(unicode.Latin, r) || language == "ru" && unicode.Is(unicode.Cyrillic, r) {
			return true
		}
	}
	return false
}

// The anchor returned by ordinaryHintSourceSpan includes lexical content,
// but never its surrounding punctuation. Match that contract for candidates
// as well; quotation wrappers and sentence punctuation belong to the source
// context, not to a word's reusable correction or its audio splice.
func ordinaryHintReplacement(text string) string {
	text = strings.TrimSpace(text)
	const boundaryMarks = ".,!?;:…。，！？；："
	pairs := [][2]string{{"«", "»"}, {"“", "”"}, {"„", "“"}, {`"`, `"`}, {"‘", "’"}, {"'", "'"}}
	for {
		previous := text
		text = strings.TrimSpace(strings.Trim(text, boundaryMarks))
		for _, pair := range pairs {
			if len(text) >= len(pair[0])+len(pair[1]) && strings.HasPrefix(text, pair[0]) && strings.HasSuffix(text, pair[1]) {
				text = strings.TrimSpace(text[len(pair[0]) : len(text)-len(pair[1])])
				break
			}
		}
		if text == previous {
			return text
		}
	}
}

// Correcting a missing apostrophe can surface an existing negation, rather
// than changing it. Only exact apostrophe-only changes get that exception.
func ordinaryHintSamePolarity(before, after string) bool {
	if ordinaryHintNegated(before) == ordinaryHintNegated(after) {
		return true
	}
	return strings.ReplaceAll(ordinaryHintNormalize(before), "'", "") ==
		strings.ReplaceAll(ordinaryHintNormalize(after), "'", "")
}

func ordinaryHintTargetOnly(text, language string) bool {
	if !ordinaryHintHasScript(text, language) {
		return false
	}
	for _, r := range text {
		if language == "en" && unicode.Is(unicode.Cyrillic, r) || language == "ru" && unicode.Is(unicode.Latin, r) {
			return false
		}
	}
	return true
}

func ordinaryHintIsLocal(before, after string) bool {
	left := ordinaryHintTokens.FindAllString(ordinaryHintNormalize(before), -1)
	right := ordinaryHintTokens.FindAllString(ordinaryHintNormalize(after), -1)
	const maxChanges = 2
	if len(left) > len(right)+maxChanges || len(right) > len(left)+maxChanges {
		return false
	}
	// Token edit distance prevents wholesale rewrites from being used as a
	// review target, but keeps short surrounded insertions and deletions.
	prev := make([]int, len(right)+1)
	next := make([]int, len(right)+1)
	for j := range prev {
		prev[j] = j
	}
	for i, token := range left {
		next[0] = i + 1
		for j, other := range right {
			change := 0
			if token != other {
				change = 1
			}
			next[j+1] = min(prev[j]+change, prev[j+1]+1, next[j]+1)
		}
		prev, next = next, prev
	}
	return prev[len(right)] <= maxChanges
}

func ordinaryHintNegated(text string) bool {
	for _, token := range ordinaryHintTokens.FindAllString(ordinaryHintNormalize(text), -1) {
		switch token {
		case "not", "no", "never", "neither", "nor", "не", "нет", "ни", "нельзя", "никогда", "никто", "ничего", "нигде":
			return true
		}
		if strings.HasSuffix(token, "n't") {
			return true
		}
	}
	return false
}

// Use only what can be anchored to the actual learner's answer. This is a
// conservative contract check, not a second grader or a semantic validator.
// The model orders suggestions by relevance; at most the first usable one is
// returned and assigned to future review.
func selectOrdinaryLessonHint(answer string, candidates []mistakeEntry, language, interfaceLanguage string) ([]mistakeEntry, string) {
	for _, entry := range candidates {
		replacement := ordinaryHintReplacement(entry.Correction)
		if !ordinaryHintPlain(replacement, 160) || !ordinaryHintTargetOnly(replacement, language) || ordinaryHintNormalize(replacement) == "" ||
			len(ordinaryHintTokens.FindAllStringIndex(replacement, -1)) == 0 {
			continue
		}
		start, end, ok := ordinaryHintSourceSpan(answer, entry.Word, language)
		if !ok {
			continue
		}
		source := answer[start:end]
		if ordinaryHintNormalize(source) == ordinaryHintNormalize(replacement) || !ordinaryHintIsLocal(source, replacement) ||
			strings.Join(ordinaryHintNumbers.FindAllString(source, -1), "\x00") != strings.Join(ordinaryHintNumbers.FindAllString(replacement, -1), "\x00") ||
			!ordinaryHintSamePolarity(source, replacement) {
			continue
		}
		entry.Word = source
		entry.Correction = replacement
		if !ordinaryHintPlain(entry.Explanation, 160) || !ordinaryHintHasScript(entry.Explanation, interfaceLanguage) {
			entry.Explanation = ""
		}
		// Read only the minimal corrected form of the actual answer, never a
		// model's prose/translation offered as a numbered 'corrected' section.
		audio := strings.TrimSpace(answer[:start] + replacement + answer[end:])
		if !ordinaryHintPlain(audio, 240) || !ordinaryHintTargetOnly(audio, language) {
			audio = replacement
		}
		return []mistakeEntry{entry}, audio
	}
	return nil, ""
}
