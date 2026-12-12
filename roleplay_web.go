package main

import "strings"

type roleplayTurn struct {
	setup, line, instructions string
}

// Keep the client scene separate from the text used for feedback and transcription.
func parseRoleplayTurn(text string) (roleplayTurn, bool) {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	if !strings.HasPrefix(text, "ROLEPLAY_TOOL_V2\n") {
		return roleplayTurn{}, false
	}
	setup, rest, ok := strings.Cut(text, "\nLearner line: ")
	if !ok || !strings.Contains(setup, "\nScenario: ") || !strings.Contains(setup, "\nAI role: ") || !strings.Contains(setup, "\nGoal: ") {
		return roleplayTurn{}, false
	}
	line, instructions, _ := strings.Cut(rest, "\n\nRun this as a roleplay")
	if instructions != "" {
		instructions = "\n\nRun this as a roleplay" + instructions
	}
	return roleplayTurn{setup, strings.TrimSpace(line), instructions}, true
}

func (input *webPracticeInput) applyTranscript(transcript string) {
	if scene, ok := parseRoleplayTurn(input.text); ok {
		input.roleplay = scene.setup + "\nLearner line: " + strings.TrimSpace(transcript) + scene.instructions
	}
	input.text = strings.TrimSpace(transcript)
	input.fromVoice = true
}
