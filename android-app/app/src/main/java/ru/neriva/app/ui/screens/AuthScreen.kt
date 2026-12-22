package ru.neriva.app.ui.screens

import ru.neriva.app.R
import androidx.compose.foundation.Image
import androidx.compose.ui.res.painterResource

import ru.neriva.app.LanguageManager

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import ru.neriva.app.NERIVAApp
import ru.neriva.app.ThemeManager
import ru.neriva.app.ui.components.AnimatedBackground

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AuthScreen(
    onAuthSuccess: () -> Unit,
    onOffline: () -> Unit,
    onThemeChange: (ThemeManager.ThemeMode) -> Unit = {},
    currentThemeMode: ThemeManager.ThemeMode = ThemeManager.ThemeMode.SYSTEM,
) {
    val app = NERIVAApp.instance
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    // WebView may reload system resources with the device locale.
    val language = LanguageManager.getInterfaceLanguage(context)
    val strings = remember(language) {
        val cfg = android.content.res.Configuration(context.resources.configuration)
        cfg.setLocale(java.util.Locale.forLanguageTag(language))
        context.createConfigurationContext(cfg)
    }
    var trial by remember { mutableStateOf(false) }
    if (trial) TrialLesson(language == "ru") { trial = false }
    val systemDark = isSystemInDarkTheme()
    val darkTheme = when (currentThemeMode) {
        ThemeManager.ThemeMode.DARK -> true
        ThemeManager.ThemeMode.LIGHT -> false
        ThemeManager.ThemeMode.SYSTEM -> systemDark
    }
    var mode by remember { mutableStateOf("login") }
    var login by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordConfirm by remember { mutableStateOf("") }
    var referral by remember { mutableStateOf("") }
    var inviteExpanded by remember { mutableStateOf(false) }
    var captchaToken by remember { mutableStateOf("") }
    var captchaKey by remember { mutableStateOf("") }
    var ready by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var offline by remember { mutableStateOf(false) }
    var attempt by remember { mutableIntStateOf(0) }
    var browserId by remember { mutableStateOf("") }
    var browserVerified by remember { mutableStateOf(false) }
    LaunchedEffect(browserId) {
        if (browserId.isEmpty()) return@LaunchedEffect
        val id = browserId
        try {
            kotlinx.coroutines.withTimeoutOrNull(120_000L) {
                while (browserId == id) {
                    kotlinx.coroutines.delay(3000)
                    val response = app.apiClient.mobileChallenge(mapOf("id" to id))
                    val token = response["token"].orEmpty()
                    if (token.isNotBlank() && browserId == id) {
                        captchaToken = token
                        browserVerified = true
                        failed = false
                        break
                    }
                }
            }
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (_: Exception) {
            failed = true
        } finally {
            if (browserId == id) browserId = ""
        }
    }
    LaunchedEffect(browserVerified) {
        if (browserVerified) {
            kotlinx.coroutines.delay(120_000)
            captchaToken = ""
            browserVerified = false
            failed = true
        }
    }
    LaunchedEffect(attempt) {
        browserId = ""
        browserVerified = false
        ready = false
        offline = false
        failed = false
        captchaToken = ""
        captchaKey = ""
        try {
            val captcha = app.sessionRepo.getSession().captcha
            if (captcha?.enabled == true) {
                require(captcha.provider == "turnstile" && !captcha.site_key.isNullOrBlank())
                captchaKey = captcha.site_key
            }
            ready = true
        } catch (e: kotlinx.coroutines.CancellationException) {
            throw e
        } catch (e: Exception) {
            offline = e is java.io.IOException
            failed = true
        }
    }
    var showPassword by remember { mutableStateOf(false) }
    var isLoading by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            CenterAlignedTopAppBar(
                title = { Text(strings.getString(R.string.app_name), fontWeight = FontWeight.Bold) },
                actions = {
                    IconButton(onClick = {
                        val next = if (darkTheme) ThemeManager.ThemeMode.LIGHT else ThemeManager.ThemeMode.DARK
                        ThemeManager.setThemeMode(context, next)
                        onThemeChange(next)
                    }) {
                        Icon(
                            if (darkTheme) Icons.Default.LightMode else Icons.Default.DarkMode,
                            contentDescription = strings.getString(R.string.toggle_theme),
                        )
                    }
                }
            )
        }
    ) { padding ->
        AnimatedBackground(modifier = Modifier.padding(padding)) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Spacer(Modifier.height(24.dp))

                Image(
                    painter = painterResource(R.drawable.neriva_brand_symbol),
                    contentDescription = null,
                    modifier = Modifier.width(140.dp).aspectRatio(1024f / 569f),
                )

                Spacer(Modifier.height(16.dp))
                Text(strings.getString(if (mode == "login") R.string.auth_login_title else R.string.auth_create_account), style = MaterialTheme.typography.headlineSmall, color = MaterialTheme.colorScheme.onBackground)
                Spacer(Modifier.height(12.dp))

                val offlineOwner by app.study.owners.collectAsState()
                val cookieGeneration by app.cookieJar.generation.collectAsState()
                val saved = remember(offline, offlineOwner, cookieGeneration) {
                    offline && offlineOwner?.let { id ->
                        runCatching { app.study.read(id).cards.isNotEmpty() }.getOrDefault(false)
                    } == true
                }
                if (saved) {
                    OutlinedButton(onClick = onOffline, enabled = !isLoading) { Text(strings.getString(R.string.study_local)) }
                }
                TextButton(onClick = { trial = true }) {
                    Text(strings.getString(R.string.trial_open))
                }
                // Mode toggle
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(selected = mode == "login", onClick = { mode = "login"; error = null }, label = { Text(strings.getString(R.string.auth_login)) }, modifier = Modifier.weight(1f))
                    FilterChip(selected = mode == "register", onClick = { mode = "register"; error = null }, label = { Text(strings.getString(R.string.auth_create)) }, modifier = Modifier.weight(1f))
                }
                Spacer(Modifier.height(20.dp))

                OutlinedTextField(
                    value = login, onValueChange = { login = it },
                    label = { Text(strings.getString(R.string.auth_username)) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                )
                Spacer(Modifier.height(12.dp))

                OutlinedTextField(
                    value = password, onValueChange = { password = it },
                    label = { Text(strings.getString(R.string.auth_password)) },
                    modifier = Modifier.fillMaxWidth(),
                    singleLine = true,
                    visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    trailingIcon = {
                        IconButton(onClick = { showPassword = !showPassword }) {
                            Icon(if (showPassword) Icons.Default.VisibilityOff else Icons.Default.Visibility, contentDescription = strings.getString(if (showPassword) R.string.hide_password else R.string.show_password))
                        }
                    }
                )

                if (mode == "register") {
                    Spacer(Modifier.height(12.dp))
                    OutlinedTextField(
                        value = passwordConfirm, onValueChange = { passwordConfirm = it },
                        label = { Text(strings.getString(R.string.auth_password_repeat)) },
                        modifier = Modifier.fillMaxWidth(),
                        singleLine = true,
                        visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    )
                    Text(strings.getString(R.string.auth_password_hint), style = MaterialTheme.typography.bodySmall)
                    TextButton(onClick = { inviteExpanded = !inviteExpanded }) {
                        Text(strings.getString(R.string.auth_invite_toggle) + if (inviteExpanded) " −" else " +")
                    }
                    if (inviteExpanded) {
                        OutlinedTextField(
                            value = referral, onValueChange = { referral = it },
                            label = { Text(strings.getString(R.string.auth_referral)) },
                            modifier = Modifier.fillMaxWidth(),
                            singleLine = true,
                        )
                    }
                    TextButton(onClick = {
                        context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW,
                            android.net.Uri.parse("https://neriva.ru/privacy.html?lang=ru")))
                    }) { Text(strings.getString(R.string.auth_privacy_policy)) }
                }

                if (browserVerified) {
                    Text(strings.getString(R.string.challenge_done))
                } else if (failed) {
                    if (browserId.isNotEmpty()) {
                        Text(strings.getString(R.string.challenge_wait))
                    } else {
                        Text(strings.getString(R.string.challenge_failed))
                        if (captchaKey.isNotEmpty()) {
                            OutlinedButton(onClick = {
                                val id = java.util.UUID.randomUUID().toString().replace("-", "")
                                val url = android.net.Uri.parse("https://neriva.ru/api/auth/mobile-challenge#$id")
                                try {
                                    context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, url))
                                    browserId = id
                                } catch (_: android.content.ActivityNotFoundException) {
                                    error = strings.getString(R.string.challenge_failed)
                                }
                            }) { Text(strings.getString(R.string.challenge_browser)) }
                        }
                    }
                    TextButton(onClick = { attempt++ }) { Text(strings.getString(R.string.retry)) }
                } else if (!ready) {
                    LinearProgressIndicator()
                } else if (captchaKey.isNotEmpty()) {
                    key(attempt) {
                        AuthChallenge(captchaKey, { captchaToken = it }, { failed = true; captchaToken = "" })
                    }
                }
                Spacer(Modifier.height(8.dp))
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall,
                        textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
                    Spacer(Modifier.height(8.dp))
                }

                Spacer(Modifier.height(16.dp))
                Button(
                    onClick = {
                        if (mode == "register" && password.length < 8) {
                            error = strings.getString(R.string.auth_error_password_too_short)
                            return@Button
                        }
                        if (mode == "register" && password != passwordConfirm) {
                            error = strings.getString(R.string.auth_password_mismatch)
                            return@Button
                        }
                        val token = captchaToken.ifBlank { null }
                        isLoading = true; error = null
                        scope.launch {
                            try {
                                val change = checkNotNull(app.phrasebookAccounts.beginChange())
                                val previous = change.previous
                                var success = false
                                try {
                                    if (previous != null) app.study.clearActive(previous)
                                    if (mode == "login") {
                                        app.authRepo.login(login.trim(), password, token)
                                    } else {
                                        app.authRepo.register(login.trim(), password, passwordConfirm,
                                            referralCode = inviteCode(inviteExpanded, referral), captchaToken = token)
                                    }
                                    app.study.clearActive()
                                    success = true
                                } finally {
                                    app.phrasebookAccounts.finish(change, app.phrasebookCookie().takeUnless { success })
                                    app.phrasebookAccounts.active.value?.let(app.study::activate)
                                }
                                onAuthSuccess()
                            } catch (e: Exception) {
                                error = strings.getString(when ((e as? retrofit2.HttpException)?.code()) {
                                    401 -> R.string.auth_error_invalid_credentials
                                    409 -> R.string.auth_error_login_taken
                                    429 -> R.string.auth_error_rate_limited
                                    400 -> if (inviteCode(inviteExpanded, referral) != null && mode == "register")
                                        R.string.check_invite else R.string.auth_failed
                                    else -> R.string.auth_failed
                                })
                                captchaToken = ""
                                if (captchaKey.isNotEmpty()) attempt++
                            } finally { isLoading = false }
                        }
                    },
                    modifier = Modifier.fillMaxWidth().height(52.dp),
                    enabled = !isLoading && login.isNotBlank() && password.isNotBlank() &&
                        (mode == "login" || passwordConfirm.isNotBlank()) &&
                        authReady(ready && !failed, captchaKey.isNotEmpty(), captchaToken),
                ) {
                    if (isLoading) CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp)
                    else Text(if (mode == "login") strings.getString(R.string.auth_login) else strings.getString(R.string.auth_create_account))
                }

                Spacer(Modifier.height(24.dp))
            }
        }
    }
}
