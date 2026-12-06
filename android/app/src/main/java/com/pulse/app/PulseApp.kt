package com.pulse.app

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL

private enum class Screen { LOGIN, WALLET, IN_CALL }

private data class CallState(
    val callId: String,
    val listenerName: String,
    val elapsedSeconds: Int,
    val balance: Int,
    val status: String,
    val endReason: String?
)

@Composable
fun PulseApp(baseUrl: String) {
    val scope = rememberCoroutineScope()

    var screen by remember { mutableStateOf(Screen.LOGIN) }
    var phone by remember { mutableStateOf("+910000000001") }
    var otpCode by remember { mutableStateOf("") }
    var devOtpHint by remember { mutableStateOf<String?>(null) }
    var token by remember { mutableStateOf<String?>(null) }

    var balance by remember { mutableIntStateOf(0) }
    var listenerId by remember { mutableStateOf("listener_asha") }
    var listenerName by remember { mutableStateOf("Asha") }

    var isStartingCall by remember { mutableStateOf(false) }
    var activeCall by remember { mutableStateOf<CallState?>(null) }
    var bannerMessage by remember { mutableStateOf<String?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }

    suspend fun refreshWallet(authToken: String) {
        val json = httpRequest(
            url = "$baseUrl/wallet",
            method = "GET",
            token = authToken
        )
        balance = json.optInt("balance", balance)
        val listeners = json.optJSONArray("listeners")
        if (listeners != null && listeners.length() > 0) {
            val first = listeners.getJSONObject(0)
            listenerId = first.optString("id", "listener_asha")
            listenerName = first.optString("name", "Asha")
        }
    }

    val currentCallId = activeCall?.callId
    val currentCallStatus = activeCall?.status
    LaunchedEffect(currentCallId, currentCallStatus) {
        val authToken = token ?: return@LaunchedEffect
        if (currentCallId == null || currentCallStatus != "active") return@LaunchedEffect

        while (true) {
            delay(15_000L)
            try {
                val res = httpRequest(
                    url = "$baseUrl/calls/$currentCallId/heartbeat",
                    method = "POST",
                    token = authToken
                )
                val updated = CallState(
                    callId = currentCallId,
                    listenerName = res.optString("listener_name", listenerName),
                    elapsedSeconds = res.optInt("elapsed_seconds", 0),
                    balance = res.optInt("balance", balance),
                    status = res.optString("status", "active"),
                    endReason = res.optString("end_reason", "").ifBlank { null }
                )
                activeCall = updated
                balance = updated.balance

                if (updated.status == "ended") {
                    bannerMessage = if (updated.endReason == "zero_balance") {
                        "Call ended — wallet balance reached ₹0."
                    } else {
                        "Call ended."
                    }
                    activeCall = null
                    screen = Screen.WALLET
                    break
                }
            } catch (e: Exception) {
                errorMessage = e.message ?: "Heartbeat failed"
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .statusBarsPadding()
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Text(
            text = "Pulse",
            style = MaterialTheme.typography.headlineMedium,
            fontWeight = FontWeight.Bold
        )

        bannerMessage?.let { msg ->
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer)) {
                Text(text = msg, modifier = Modifier.padding(12.dp))
            }
        }

        errorMessage?.let { err ->
            Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer)) {
                Text(
                    text = err,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }

        when (screen) {
            Screen.LOGIN -> {
                OutlinedTextField(
                    value = phone,
                    onValueChange = { phone = it },
                    label = { Text("Phone Number") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                Button(
                    onClick = {
                        errorMessage = null
                        bannerMessage = null
                        scope.launch {
                            try {
                                val res = httpRequest(
                                    url = "$baseUrl/auth/otp/request",
                                    method = "POST",
                                    body = JSONObject().put("phone", phone).toString()
                                )
                                val otp = res.optString("dev_otp", "")
                                devOtpHint = otp
                                otpCode = otp
                            } catch (e: Exception) {
                                errorMessage = e.message ?: "Failed to request OTP"
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Request OTP")
                }

                devOtpHint?.let {
                    Text("Dev OTP: $it", style = MaterialTheme.typography.bodySmall)
                }

                OutlinedTextField(
                    value = otpCode,
                    onValueChange = { otpCode = it },
                    label = { Text("OTP Code") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                Button(
                    onClick = {
                        errorMessage = null
                        scope.launch {
                            try {
                                val res = httpRequest(
                                    url = "$baseUrl/auth/otp/verify",
                                    method = "POST",
                                    body = JSONObject()
                                        .put("phone", phone)
                                        .put("code", otpCode)
                                        .toString()
                                )
                                val sessionToken = res.getString("token")
                                token = sessionToken
                                refreshWallet(sessionToken)
                                screen = Screen.WALLET
                            } catch (e: Exception) {
                                errorMessage = e.message ?: "OTP verification failed"
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Verify & Continue")
                }
            }

            Screen.WALLET -> {
                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text("Account: $phone", style = MaterialTheme.typography.bodyMedium)
                        Text(
                            text = "Wallet Balance: ₹$balance",
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    errorMessage = null
                                    scope.launch {
                                        try {
                                            val authToken = token ?: return@launch
                                            val res = httpRequest(
                                                url = "$baseUrl/wallet/topups",
                                                method = "POST",
                                                token = authToken,
                                                body = JSONObject().put("amount", 5).toString()
                                            )
                                            balance = res.optInt("balance", balance)
                                        } catch (e: Exception) {
                                            errorMessage = e.message ?: "Top-up failed"
                                        }
                                    }
                                }
                            ) {
                                Text("Top Up +₹5")
                            }

                            OutlinedButton(
                                onClick = {
                                    scope.launch {
                                        token?.let {
                                            try {
                                                refreshWallet(it)
                                            } catch (e: Exception) {
                                                errorMessage = e.message
                                            }
                                        }
                                    }
                                }
                            ) {
                                Text("Refresh")
                            }
                        }
                    }
                }

                Card(modifier = Modifier.fillMaxWidth()) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Text("Listener: $listenerName", style = MaterialTheme.typography.titleMedium)
                        Text("Rate: ₹1 / started minute (mock audio)")

                        Button(
                            enabled = !isStartingCall,
                            onClick = {
                                if (isStartingCall) return@Button
                                isStartingCall = true
                                errorMessage = null
                                bannerMessage = null
                                scope.launch {
                                    try {
                                        val authToken = token ?: return@launch
                                        val res = httpRequest(
                                            url = "$baseUrl/calls",
                                            method = "POST",
                                            token = authToken,
                                            body = JSONObject().put("listener_id", listenerId).toString()
                                        )
                                        val call = CallState(
                                            callId = res.getString("call_id"),
                                            listenerName = res.optString("listener_name", listenerName),
                                            elapsedSeconds = res.optInt("elapsed_seconds", 0),
                                            balance = res.optInt("balance", balance),
                                            status = res.optString("status", "active"),
                                            endReason = null
                                        )
                                        activeCall = call
                                        balance = call.balance
                                        screen = Screen.IN_CALL
                                    } catch (e: Exception) {
                                        errorMessage = e.message ?: "Unable to start call"
                                    } finally {
                                        isStartingCall = false
                                    }
                                }
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(if (isStartingCall) "Connecting..." else "Call $listenerName")
                        }
                    }
                }
            }

            Screen.IN_CALL -> {
                val call = activeCall
                if (call != null) {
                    val mins = call.elapsedSeconds / 60
                    val secs = call.elapsedSeconds % 60
                    val formattedTime = String.format("%02d:%02d", mins, secs)

                    Card(modifier = Modifier.fillMaxWidth()) {
                        Column(
                            modifier = Modifier.padding(20.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            Text(
                                text = "Connected to ${call.listenerName}",
                                style = MaterialTheme.typography.titleLarge,
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "Elapsed: $formattedTime",
                                style = MaterialTheme.typography.headlineSmall
                            )
                            Text(
                                text = "Remaining Balance: ₹${call.balance}",
                                style = MaterialTheme.typography.titleMedium
                            )
                            Text(
                                text = "Mock audio active • Heartbeat every 15s",
                                style = MaterialTheme.typography.bodySmall
                            )

                            Spacer(modifier = Modifier.height(8.dp))

                            Button(
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = MaterialTheme.colorScheme.error
                                ),
                                onClick = {
                                    scope.launch {
                                        try {
                                            val authToken = token ?: return@launch
                                            val res = httpRequest(
                                                url = "$baseUrl/calls/${call.callId}/end",
                                                method = "POST",
                                                token = authToken
                                            )
                                            balance = res.optInt("balance", balance)
                                            bannerMessage = "Call ended."
                                        } catch (e: Exception) {
                                            errorMessage = e.message ?: "Failed to end call"
                                        } finally {
                                            activeCall = null
                                            screen = Screen.WALLET
                                        }
                                    }
                                },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text("End Call")
                            }
                        }
                    }
                }
            }
        }
    }
}

private suspend fun httpRequest(
    url: String,
    method: String,
    token: String? = null,
    body: String? = null
): JSONObject = withContext(Dispatchers.IO) {
    val conn = (URL(url).openConnection() as HttpURLConnection).apply {
        requestMethod = method
        connectTimeout = 8_000
        readTimeout = 8_000
        setRequestProperty("Accept", "application/json")
        if (token != null) {
            setRequestProperty("Authorization", "Bearer $token")
        }
        if (body != null) {
            doOutput = true
            setRequestProperty("Content-Type", "application/json")
            OutputStreamWriter(outputStream, Charsets.UTF_8).use { it.write(body) }
        }
    }

    val code = conn.responseCode
    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
    val text = BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
    conn.disconnect()

    val parsed = if (text.isBlank()) JSONObject() else JSONObject(text)
    if (code !in 200..299) {
        throw IllegalStateException(parsed.optString("error", "HTTP $code"))
    }
    parsed
}