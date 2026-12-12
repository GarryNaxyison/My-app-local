package ru.neriva.app.ui.screens

import android.annotation.SuppressLint
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.delay
import org.json.JSONTokener

internal fun inviteCode(expanded: Boolean, value: String) =
    value.trim().takeIf { expanded && it.isNotEmpty() }

internal fun authReady(loaded: Boolean, required: Boolean, token: String) =
    loaded && (!required || token.isNotBlank())

// The widget gets only the public site key. No native JS interface or account data.
@SuppressLint("SetJavaScriptEnabled")
@Composable
internal fun AuthChallenge(siteKey: String, onToken: (String) -> Unit, onFailure: () -> Unit) {
    var view by remember { mutableStateOf<WebView?>(null) }
    val html = remember(siteKey) {
        val safeKey = android.text.TextUtils.htmlEncode(siteKey)
        """
        <!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>body{margin:0;text-align:center}</style>
        <script>
          window.result = "";
          function done(value){window.result=value}
          function expired(){window.result=""}
          function failed(){window.result="failed"}
        </script>
        <div class="cf-turnstile" data-sitekey="$safeKey" data-size="flexible"
          data-callback="done" data-expired-callback="expired" data-error-callback="failed"></div>
        <script src="https://challenges.cloudflare.com/turnstile/v0/api.js" onerror="failed()" async defer></script>
        """.trimIndent()
    }
    AndroidView(
        modifier = Modifier.fillMaxWidth().height(90.dp),
        factory = { context ->
            WebView(context).apply {
                settings.javaScriptEnabled = true
                settings.domStorageEnabled = true
                settings.allowFileAccess = false
                settings.allowContentAccess = false
                webViewClient = object : WebViewClient() {
                    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) =
                        request.isForMainFrame
                }
                loadDataWithBaseURL("https://neriva.ru/", html, "text/html", "UTF-8", null)
                view = this
            }
        },
        onRelease = { it.destroy() },
    )
    LaunchedEffect(view) {
        val widget = view ?: return@LaunchedEffect
        var waiting = 0
        var active = true
        try {
            while (true) {
                delay(750)
                widget.evaluateJavascript("window.result || ''") { raw ->
                    if (!active) return@evaluateJavascript
                    val token = runCatching { JSONTokener(raw).nextValue() as? String }.getOrNull().orEmpty()
                    waiting = if (token.isEmpty()) waiting + 1 else 0
                    if (token == "failed" || waiting >= 80) onFailure() else onToken(token)
                }
            }
        } finally {
            active = false
        }
    }
}
