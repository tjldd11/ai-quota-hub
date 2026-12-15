package com.aiquotahub.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.os.Bundle
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.Spinner
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

class MainActivity : AppCompatActivity() {

    private val scope = CoroutineScope(Dispatchers.Main + Job())
    private val intervals = listOf(15L, 30L, 60L, 120L)

    private lateinit var etServerUrl: EditText
    private lateinit var etApiToken: EditText
    private lateinit var spInterval: Spinner
    private lateinit var tvStatus: TextView
    private lateinit var tvPreview: TextView
    private lateinit var btnSaveSync: Button
    private lateinit var btnPinList: Button
    private lateinit var btnPinCompact: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        etServerUrl = findViewById(R.id.et_server_url)
        etApiToken = findViewById(R.id.et_api_token)
        spInterval = findViewById(R.id.sp_interval)
        tvStatus = findViewById(R.id.tv_status)
        tvPreview = findViewById(R.id.tv_preview)
        btnSaveSync = findViewById(R.id.btn_save_sync)
        btnPinList = findViewById(R.id.btn_pin_list)
        btnPinCompact = findViewById(R.id.btn_pin_compact)

        val labels = listOf("每 15 分钟", "每 30 分钟", "每 60 分钟", "每 2 小时")
        spInterval.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, labels)

        // Restore saved preferences
        etServerUrl.setText(QuotaPrefs.getServerUrl(this))
        etApiToken.setText(QuotaPrefs.getApiToken(this))
        val savedInterval = QuotaPrefs.getIntervalMinutes(this)
        val idx = intervals.indexOf(savedInterval).takeIf { it >= 0 } ?: 0
        spInterval.setSelection(idx)

        renderPreviewFromCache()

        btnSaveSync.setOnClickListener {
            saveAndSync()
        }

        btnPinList.setOnClickListener {
            pinWidget(QuotaListWidgetProvider::class.java)
        }

        btnPinCompact.setOnClickListener {
            pinWidget(QuotaCompactWidgetProvider::class.java)
        }
    }

    private fun saveAndSync() {
        val url = etServerUrl.text.toString().trim()
        val token = etApiToken.text.toString().trim()
        val interval = intervals.getOrElse(spInterval.selectedItemPosition) { 15L }

        if (url.isBlank() || (!url.startsWith("http://") && !url.startsWith("https://"))) {
            Toast.makeText(this, "请输入完整的 NAS 地址（例如 http://192.168.1.100:8787）", Toast.LENGTH_LONG).show()
            return
        }

        QuotaPrefs.saveConfig(this, url, token, interval)
        QuotaSyncWorker.schedulePeriodic(this, interval)

        btnSaveSync.isEnabled = false
        tvStatus.text = "正在连接 NAS 同步模型额度..."

        scope.launch {
            val result = withContext(Dispatchers.IO) {
                QuotaApiClient.fetchQuota(url, token, forceRefresh = true)
            }
            btnSaveSync.isEnabled = true
            if (result.ok && !result.rawJson.isNullOrBlank()) {
                QuotaPrefs.saveCachedJson(this@MainActivity, result.rawJson)
                QuotaSyncWorker.refreshAllWidgets(this@MainActivity)
                tvStatus.text = "同步成功，桌面小组件已更新"
                renderPreviewFromCache()
            } else {
                QuotaPrefs.saveLastError(this@MainActivity, result.error)
                tvStatus.text = "同步失败：${result.error}"
            }
        }
    }

    private fun renderPreviewFromCache() {
        val snapshot = QuotaParser.parse(QuotaPrefs.getCachedJson(this))
        if (snapshot.items.isEmpty()) {
            tvPreview.text = "暂无缓存数据。配置 NAS 地址后点击「保存并立即同步」。"
            return
        }
        val sb = StringBuilder()
        sb.append("上次同步：").append(QuotaParser.formatShortTime(snapshot.updatedAt)).append("\n\n")
        for (item in snapshot.items) {
            val pct = QuotaParser.progressInt(item.remainingPercent)
            val plan = if (item.plan.isNotBlank()) " (${item.plan})" else ""
            val reset = QuotaParser.formatResetCountdown(item.resetAt)
            sb.append("• ").append(item.name).append(plan).append("：剩余 ").append(pct).append("%")
            if (item.summary.isNotBlank()) sb.append("  |  ").append(item.summary)
            if (reset.isNotBlank()) sb.append("  |  ").append(reset)
            sb.append("\n")
        }
        tvPreview.text = sb.toString().trimEnd()
    }

    private fun pinWidget(providerClass: Class<*>) {
        val manager = AppWidgetManager.getInstance(this)
        val provider = ComponentName(this, providerClass)
        if (manager.isRequestPinAppWidgetSupported) {
            manager.requestPinAppWidget(provider, null, null)
        } else {
            Toast.makeText(this, "当前桌面不支持一键添加，请长按手机桌面空白处 → 小组件 → 找到「AI 模型额度」手动添加", Toast.LENGTH_LONG).show()
        }
    }
}
