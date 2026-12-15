package com.aiquotahub.widget

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService

class QuotaListRemoteViewsService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent): RemoteViewsFactory {
        return QuotaListRemoteViewsFactory(applicationContext)
    }
}

private class QuotaListRemoteViewsFactory(
    private val context: Context,
) : RemoteViewsService.RemoteViewsFactory {

    private var items: List<QuotaItem> = emptyList()

    override fun onCreate() {
        loadItems()
    }

    override fun onDataSetChanged() {
        loadItems()
    }

    private fun loadItems() {
        val snapshot = QuotaParser.parse(QuotaPrefs.getCachedJson(context))
        items = snapshot.items
    }

    override fun onDestroy() {
        items = emptyList()
    }

    override fun getCount(): Int = items.size

    override fun getViewAt(position: Int): RemoteViews {
        val views = RemoteViews(context.packageName, R.layout.widget_quota_item)
        if (position !in items.indices) return views

        val item = items[position]
        val pct = QuotaParser.progressInt(item.remainingPercent)
        val isError = item.status == "error"

        val statusColor = when {
            isError -> Color.parseColor("#EF4444")
            pct >= 50 -> Color.parseColor("#10B981")
            pct >= 20 -> Color.parseColor("#F59E0B")
            else -> Color.parseColor("#EF4444")
        }

        val title = if (item.plan.isNotBlank()) "${item.name} · ${item.plan}" else item.name
        views.setTextViewText(R.id.tv_model_name, title)
        views.setTextViewText(R.id.tv_percent, if (isError) "ERR" else "$pct%")
        views.setTextColor(R.id.tv_percent, statusColor)

        val reset = QuotaParser.formatResetCountdown(item.resetAt)
        val detail = buildString {
            if (item.summary.isNotBlank()) append(item.summary)
            if (reset.isNotBlank()) {
                if (isNotEmpty()) append(" · ")
                append(reset)
            }
            if (isEmpty() && item.secondaryLabel.isNotBlank()) {
                append(item.secondaryLabel)
            }
        }
        views.setTextViewText(R.id.tv_detail, detail)

        // Toggle between green / amber / red progress bar drawables (safe across all Android launchers)
        views.setViewVisibility(R.id.pb_green, if (!isError && pct >= 50) View.VISIBLE else View.GONE)
        views.setViewVisibility(R.id.pb_amber, if (!isError && pct in 20..49) View.VISIBLE else View.GONE)
        views.setViewVisibility(R.id.pb_red, if (isError || pct < 20) View.VISIBLE else View.GONE)

        val progress = if (isError) 100 else pct
        views.setProgressBar(R.id.pb_green, 100, progress, false)
        views.setProgressBar(R.id.pb_amber, 100, progress, false)
        views.setProgressBar(R.id.pb_red, 100, progress, false)

        val fillInIntent = Intent()
        views.setOnClickFillInIntent(R.id.item_root, fillInIntent)
        return views
    }

    override fun getLoadingView(): RemoteViews? = null

    override fun getViewTypeCount(): Int = 1

    override fun getItemId(position: Int): Long = position.toLong()

    override fun hasStableIds(): Boolean = false
}
