package com.aiquotahub.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.widget.RemoteViews
import kotlin.math.roundToInt

class QuotaCompactWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
        QuotaSyncWorker.schedulePeriodic(context)
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == QuotaListWidgetProvider.ACTION_REFRESH) {
            QuotaSyncWorker.triggerImmediate(context, forceRefresh = true)
        }
    }

    companion object {
        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, QuotaCompactWidgetProvider::class.java))
            for (id in ids) {
                updateWidget(context, manager, id)
            }
        }

        private fun updateWidget(
            context: Context,
            manager: AppWidgetManager,
            appWidgetId: Int,
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_quota_compact)
            val snapshot = QuotaParser.parse(QuotaPrefs.getCachedJson(context))
            val items = snapshot.items

            if (items.isEmpty()) {
                views.setTextViewText(R.id.tv_compact_pct, "--")
                views.setTextColor(R.id.tv_compact_pct, Color.parseColor("#94A3B8"))
                views.setTextViewText(R.id.tv_compact_sub, "点击配置 NAS")
                views.setTextViewText(R.id.tv_compact_low, "暂无同步数据")
            } else {
                val avgPct = items.map { it.remainingPercent }.average().roundToInt()
                val lowest = items.minByOrNull { it.remainingPercent }
                val color = when {
                    avgPct >= 50 -> Color.parseColor("#10B981")
                    avgPct >= 20 -> Color.parseColor("#F59E0B")
                    else -> Color.parseColor("#EF4444")
                }
                views.setTextViewText(R.id.tv_compact_pct, "$avgPct%")
                views.setTextColor(R.id.tv_compact_pct, color)
                views.setTextViewText(R.id.tv_compact_sub, "平均剩余 · ${items.size}个模型")
                val lowText = if (lowest != null) {
                    "最低: ${lowest.name} ${QuotaParser.progressInt(lowest.remainingPercent)}%"
                } else {
                    ""
                }
                views.setTextViewText(R.id.tv_compact_low, lowText)
            }

            views.setTextViewText(R.id.tv_compact_time, QuotaParser.formatShortTime(snapshot.updatedAt))

            val openIntent = Intent(context, MainActivity::class.java)
            val openPending = PendingIntent.getActivity(
                context,
                10,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.compact_root, openPending)

            val refreshIntent = Intent(context, QuotaCompactWidgetProvider::class.java).apply {
                action = QuotaListWidgetProvider.ACTION_REFRESH
            }
            val refreshPending = PendingIntent.getBroadcast(
                context,
                11,
                refreshIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.btn_compact_refresh, refreshPending)

            manager.updateAppWidget(appWidgetId, views)
        }
    }
}
