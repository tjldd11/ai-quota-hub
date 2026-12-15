package com.aiquotahub.widget

import org.json.JSONObject
import java.text.SimpleDateFormat
import java.time.Instant
import java.util.Date
import java.util.Locale
import kotlin.math.max
import kotlin.math.roundToInt

data class QuotaItem(
    val id: String,
    val name: String,
    val provider: String,
    val plan: String,
    val accent: String,
    val status: String,
    val remainingPercent: Double,
    val summary: String,
    val secondaryLabel: String,
    val resetAt: String?,
    val error: String?,
)

data class QuotaSnapshot(
    val updatedAt: String?,
    val items: List<QuotaItem>,
)

object QuotaParser {
    fun parse(rawJson: String?): QuotaSnapshot {
        if (rawJson.isNullOrBlank()) return QuotaSnapshot(null, emptyList())
        return try {
            val root = JSONObject(rawJson)
            val updatedAt = root.optString("updatedAt").takeIf { it.isNotBlank() }
            val arr = root.optJSONArray("items")
            val list = mutableListOf<QuotaItem>()
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val obj = arr.optJSONObject(i) ?: continue
                    list.add(
                        QuotaItem(
                            id = obj.optString("id", "item-$i"),
                            name = obj.optString("name", "Model"),
                            provider = obj.optString("provider", ""),
                            plan = obj.optString("plan", ""),
                            accent = obj.optString("accent", "#6366f1"),
                            status = obj.optString("status", "ok"),
                            remainingPercent = obj.optDouble("remainingPercent", 0.0),
                            summary = obj.optString("summary", ""),
                            secondaryLabel = obj.optString("secondaryLabel", ""),
                            resetAt = obj.optString("resetAt").takeIf { it.isNotBlank() && it != "null" },
                            error = obj.optString("error").takeIf { it.isNotBlank() && it != "null" },
                        )
                    )
                }
            }
            QuotaSnapshot(updatedAt, list)
        } catch (_: Exception) {
            QuotaSnapshot(null, emptyList())
        }
    }

    fun formatShortTime(iso: String?): String {
        if (iso.isNullOrBlank()) return "未同步"
        return try {
            val instant = Instant.parse(iso)
            SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date.from(instant))
        } catch (_: Exception) {
            "刚刚"
        }
    }

    fun formatResetCountdown(iso: String?): String {
        if (iso.isNullOrBlank()) return ""
        return try {
            val diffMs = Instant.parse(iso).toEpochMilli() - System.currentTimeMillis()
            if (diffMs <= 0) return "即将重置"
            val mins = diffMs / 60_000
            if (mins < 60) return "${mins}分后重置"
            val hours = mins / 60
            if (hours < 48) return "${hours}时后重置"
            "${hours / 24}天后重置"
        } catch (_: Exception) {
            ""
        }
    }

    fun progressInt(percent: Double): Int {
        return max(0, percent.roundToInt().coerceAtMost(100))
    }
}
