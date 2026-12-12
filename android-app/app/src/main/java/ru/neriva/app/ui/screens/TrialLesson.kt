package ru.neriva.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.unit.dp

private data class TrialStep(val prompt: String, val answer: String, val other: String, val ru: String, val en: String)

private val steps = listOf(
    TrialStep("I’d ___ a coffee.", "like", "want", "I’d like — вежливая просьба.", "I’d like is a polite request."),
    TrialStep("With milk, ___.", "please", "welcome", "Please добавляет просьбе вежливости.", "Use please when asking for something."),
    TrialStep("Can I get it ___?", "to go", "to walk", "To go означает «с собой».", "To go means you take the drink away."),
)

@Composable
internal fun TrialLesson(ru: Boolean, close: () -> Unit) {
    var index by remember { mutableIntStateOf(0) }
    var score by remember { mutableIntStateOf(0) }
    var choice by remember { mutableStateOf("") }
    val step = steps.getOrNull(index)
    AlertDialog(
        onDismissRequest = close,
        title = { Text(if (ru) "В кафе" else "At the café") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (step == null) {
                    Text((if (ru) "Верных ответов" else "Correct answers") + " · $score / ${steps.size}")
                    Text("I’d like a coffee. With milk, please. Can I get it to go?")
                    Text(if (ru) "Пробный урок не сохраняется." else "Trial progress is not saved.")
                } else {
                    Text("${index + 1} / ${steps.size}")
                    Text(if (choice.isEmpty()) step.prompt else step.prompt.replace("___", step.answer),
                        style = MaterialTheme.typography.titleLarge)
                    if (choice.isEmpty()) {
                        val options = listOf(step.answer, step.other)
                        for (word in if (index == 1) options.reversed() else options) {
                            OutlinedButton(onClick = {
                                choice = word
                                if (word == step.answer) score++
                            }) { Text(word) }
                        }
                    } else {
                        Text(if (choice == step.answer) (if (ru) "Верно!" else "Correct!")
                            else (if (ru) "Правильный ответ — " else "Correct answer — ") + step.answer)
                        Text(if (ru) step.ru else step.en)
                    }
                }
            }
        },
        confirmButton = {
            if (choice.isNotEmpty()) {
                Button(onClick = { choice = ""; index++ }) { Text(if (ru) "Дальше" else "Next") }
            }
        },
        dismissButton = { TextButton(onClick = close) { Text(if (ru) "Закрыть" else "Close") } }
    )
}
