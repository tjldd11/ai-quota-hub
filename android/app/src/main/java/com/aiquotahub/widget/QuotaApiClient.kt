package com.aiquotahub.widget

import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL

object QuotaApiClient {
    data class FetchResult(
        val ok: Boolean,
        val rawJson: String? = null,
        val error: String? = null,
    )

    fun fetchQuota(baseUrl: String, apiToken: String, forceRefresh: Boolean = false): FetchResult {
        val trimmed = baseUrl.trim().trimEnd('/')
        if (trimmed.isBlank()) {
            return FetchResult(false, error = "未配置 NAS 服务地址")
        }
        val endpoint = buildString {
            append(trimmed)
            append("/api/quota")
            if (forceRefresh) append("?refresh=1")
        }

        var conn: HttpURLConnection? = null
        return try {
            conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 8_000
                readTimeout = 12_000
                setRequestProperty("Accept", "application/json")
                if (apiToken.isNotBlank()) {
                    setRequestProperty("X-API-Token", apiToken)
                    setRequestProperty("Authorization", "Bearer $apiToken")
                }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.use { input ->
                BufferedReader(InputStreamReader(input, Charsets.UTF_8)).readText()
            }.orEmpty()

            if (code in 200..299) {
                FetchResult(true, rawJson = body)
            } else {
                FetchResult(false, error = "HTTP $code ${body.take(120)}")
            }
        } catch (e: Exception) {
            FetchResult(false, error = e.localizedMessage ?: "网络连接失败")
        } finally {
            conn?.disconnect()
        }
    }
}
