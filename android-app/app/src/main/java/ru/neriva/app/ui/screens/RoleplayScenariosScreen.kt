package ru.neriva.app.ui.screens

import ru.neriva.app.NERIVAApp
import ru.neriva.app.R

import androidx.compose.ui.res.stringResource

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

private val RoleplayScene.icon get() = when (this) {
    RoleplayScene.RESTAURANT -> Icons.Default.Restaurant
    RoleplayScene.WORK -> Icons.Default.Work
    RoleplayScene.TRAVEL -> Icons.Default.Flight
    RoleplayScene.EXAM -> Icons.Default.Quiz
    RoleplayScene.SMALL_TALK -> Icons.Default.Chat
    RoleplayScene.HOTEL -> Icons.Default.Hotel
    RoleplayScene.SHOPPING -> Icons.Default.ShoppingBag
    RoleplayScene.DOCTOR -> Icons.Default.LocalHospital
    RoleplayScene.JOB_INTERVIEW -> Icons.Default.BusinessCenter
    RoleplayScene.BANK -> Icons.Default.AccountBalance
}

@Composable
fun RoleplayScenariosScreen(navController: androidx.navigation.NavHostController) {
    ScreenScaffold(stringResource(R.string.roleplay), navController) { padding ->
        LazyColumn(
            Modifier.padding(padding).fillMaxSize().padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(vertical = 16.dp)
        ) {
            items(RoleplayScene.entries, key = { it.id }) { scenario ->
                Card(
                    modifier = Modifier.fillMaxWidth(),
                    onClick = {
                        val app = NERIVAApp.instance
                        app.study.owner?.let { owner ->
                            runCatching { app.study.update(owner) { it.chooseScene(scenario.id) } }
                                .onSuccess { app.syncStudyEvents() }
                        }
                        navController.navigate(scenario.route) { launchSingleTop = true }
                    }
                ) {
                    Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(scenario.icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(32.dp))
                        Spacer(Modifier.width(16.dp))
                        Column {
                            Text(stringResource(scenario.title), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                            Text(stringResource(scenario.description), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
}
