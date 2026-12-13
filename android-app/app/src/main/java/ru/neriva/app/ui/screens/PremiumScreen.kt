package ru.neriva.app.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.navigation.NavHostController
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.CancellationException
import ru.neriva.app.NERIVAApp
import ru.neriva.app.R
import ru.neriva.app.data.model.PremiumPlan
import ru.neriva.app.data.model.SessionData
import ru.neriva.app.data.model.UserProfile

internal data class PlanGroup(val tier: String, val current: Boolean, val plans: List<PremiumPlan>)

internal fun groupPlans(plans: List<PremiumPlan>, current: String?) =
    plans.groupBy { it.tier?.takeIf(String::isNotBlank)?.lowercase() ?: it.product }
        .map { (tier, offers) ->
            PlanGroup(tier, !current.isNullOrBlank() && tier.equals(current, ignoreCase = true), offers)
        }.sortedByDescending { it.current }

internal fun planRemaining(used: Int, limit: Int) = (limit - used).coerceIn(0, limit.coerceAtLeast(0))

@Composable
fun PremiumScreen(navController: NavHostController) {
    var attempt by remember { mutableIntStateOf(0) }
    var loading by remember(attempt) { mutableStateOf(true) }
    var session by remember(attempt) { mutableStateOf<SessionData?>(null) }
    LaunchedEffect(attempt) {
        try {
            session = NERIVAApp.instance.sessionRepo.getSession().takeIf { it.authenticated }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            session = null
        } finally {
            loading = false
        }
    }
    ScreenScaffold(stringResource(R.string.premium), navController) { padding ->
        val user = session?.user
        val groups = groupPlans(session?.premium_plans.orEmpty(), user?.plan)
        LazyColumn(
            Modifier.padding(padding).fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            if (loading) {
                item { LinearProgressIndicator(Modifier.fillMaxWidth()) }
            } else {
                if (user != null) item { PlanUsage(user) }
                if (user == null || groups.isEmpty()) {
                    item {
                        Text(stringResource(R.string.plans_load_failed))
                        OutlinedButton(onClick = { attempt++ }) { Text(stringResource(R.string.retry)) }
                    }
                } else {
                    items(groups, key = { it.tier }) { group -> PlanOptions(group) }
                }
            }
        }
    }
}

@Composable
private fun PlanUsage(user: UserProfile) {
    val locale = LocalConfiguration.current.locales[0]
    val until = user.premiumUntil?.takeIf { user.premium && it.isNotBlank() }?.let {
        runCatching {
            DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
                .withLocale(locale).withZone(ZoneId.systemDefault()).format(Instant.parse(it))
        }.getOrNull()
    }
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer)) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            user.plan?.let { Text(it, style = MaterialTheme.typography.headlineSmall) }
            until?.let { Text(stringResource(R.string.plan_valid_until, it)) }
            Text(stringResource(R.string.plan_left_today), style = MaterialTheme.typography.titleMedium)
            PlanAllowance(R.string.lessons_today, user.lessonsToday, user.lessonLimit)
            PlanAllowance(R.string.practice_today, user.practiceToday, user.practiceLimit)
            PlanAllowance(R.string.voices_today, user.voiceToday, user.voiceLimit)
        }
    }
}

@Composable
private fun PlanAllowance(label: Int, used: Int, limit: Int) {
    val remaining = planRemaining(used, limit)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(label), Modifier.weight(1f))
        Text(if (limit > 0) "$remaining / $limit" else stringResource(R.string.plan_excluded))
    }
    if (limit > 0) LinearProgressIndicator(progress = { remaining.toFloat() / limit }, modifier = Modifier.fillMaxWidth())
}

@Composable
private fun PlanOptions(group: PlanGroup) {
    val plan = group.plans.first()
    val title = when (group.tier) {
        "free" -> "Free"
        "premium" -> "Premium"
        "platinum" -> "Platinum"
        else -> plan.label ?: plan.title ?: plan.product
    }
    Card(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            if (group.current) Text(stringResource(R.string.current_plan), color = MaterialTheme.colorScheme.primary)
            Text(title, style = MaterialTheme.typography.titleLarge)
            plan.body?.takeIf { it.isNotBlank() }?.let { Text(it) }
            plan.features.filter(String::isNotBlank).distinct().forEach { Text("• $it") }
            if (plan.lockedFeatures.isNotEmpty()) {
                Text(stringResource(R.string.plan_excluded), style = MaterialTheme.typography.titleSmall)
                plan.lockedFeatures.filter(String::isNotBlank).distinct().forEach {
                    Text("• $it", color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (group.tier != "free") {
                HorizontalDivider()
                group.plans.forEach { offer ->
                    val prices = listOfNotNull(
                        offer.rubPrice?.takeIf { it > 0 }?.let { "$it ₽" },
                        offer.starsPrice?.takeIf { it > 0 }?.let { "$it Telegram Stars" },
                    )
                    Text(offer.daysLabel?.takeIf { it.isNotBlank() } ?: offer.title ?: offer.product,
                        style = MaterialTheme.typography.labelLarge)
                    Text(prices.joinToString("  ·  ").ifBlank { stringResource(R.string.plan_price_unknown) },
                        style = MaterialTheme.typography.titleMedium)
                }
            }
            plan.note?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
        }
    }
}
