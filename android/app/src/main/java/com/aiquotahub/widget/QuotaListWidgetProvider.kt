package com.aiquotahub.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

class QuotaListWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
        QuotaSyncWorker.schedulePeriodic(context)
        if (QuotaPrefs.getCachedJson(context).isNullOrBlank()) {
            QuotaSyncWorker.triggerImmediate(context, forceRefresh = false)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) {
            QuotaSyncWorker.triggerImmediate(context, forceRefresh = true)
        }
    }

    companion object {
        const val ACTION_REFRESH = "com.aiquotahub.widget.ACTION_REFRESH"

        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(ComponentName(context, QuotaListWidgetProvider::class.java))
            if (ids.isEmpty()) return
            for (id in ids) {
                updateWidget(context, manager, id)
            }
            @Suppress("DEPRECATION")
            manager.notifyAppWidgetViewDataChanged(ids, R.id.list_quotas)
        }

        private fun updateWidget(
            context: Context,
            manager: AppWidgetManager,
            appWidgetId: Int,
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_quota_list)

            val snapshot = QuotaParser.parse(QuotaPrefs.getCachedJson(context))
            val lastError = QuotaPrefs.getLastError(context)
            val serverUrl = QuotaPrefs.getServerUrl(context)

            val statusText = when {
                serverUrl.isBlank() -> "点击配置 NAS"
                !lastError.isNullOrBlank() && snapshot.items.isEmpty() -> "同步失败"
                else -> "更新 ${QuotaParser.formatShortTime(snapshot.updatedAt)}"
            }
            views.setTextViewText(R.id.tv_updated, statusText)

            val emptyMsg = when {
                serverUrl.isBlank() -> "请先点此打开 App 配置 NAS 地址"
                !lastError.isNullOrBlank() -> "同步失败：$lastError"
                else -> "暂无模型数据，点击右上角刷新"
            }
            views.setTextViewText(R.id.tv_empty, emptyMsg)

            val serviceIntent = Intent(context, QuotaListRemoteViewsService::class.java).apply {
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
                data = Uri.parse(toUri(Intent.URI_INTENT_SCHEME))
            }
            @Suppress("DEPRECATION")
            views.setRemoteAdapter(R.id.list_quotas, serviceIntent)
            views.setEmptyView(R.id.list_quotas, R.id.tv_empty)

            // Open MainActivity on header / empty / row tap
            val openAppIntent = Intent(context, MainActivity::class.java)
            val openPending = PendingIntent.getActivity(
                context,
                0,
                openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.tv_title, openPending)
            views.setOnClickPendingIntent(R.id.tv_empty, openPending)
            views.setPendingIntentTemplate(R.id.list_quotas, openPending)

            // Manual refresh button
            val refreshIntent = Intent(context, QuotaListWidgetProvider::class.java).apply {
                action = ACTION_REFRESH
            }
            val refreshPending = PendingIntent.getBroadcast(
                context,
                1,
                refreshIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.btn_refresh, refreshPending)

            manager.updateAppWidget(appWidgetId, views)
        }
    }
}
