package com.aiquotahub.widget

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import java.util.concurrent.TimeUnit

class QuotaSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val url = QuotaPrefs.getServerUrl(applicationContext)
        if (url.isBlank()) {
            refreshAllWidgets(applicationContext)
            return Result.success()
        }
        val token = QuotaPrefs.getApiToken(applicationContext)
        val force = inputData.getBoolean(KEY_FORCE_REFRESH, false)

        val result = QuotaApiClient.fetchQuota(url, token, forceRefresh = force)
        if (result.ok && !result.rawJson.isNullOrBlank()) {
            QuotaPrefs.saveCachedJson(applicationContext, result.rawJson)
        } else {
            QuotaPrefs.saveLastError(applicationContext, result.error ?: "同步失败")
        }

        refreshAllWidgets(applicationContext)
        return Result.success()
    }

    companion object {
        private const val PERIODIC_WORK_NAME = "ai_quota_periodic_sync"
        private const val IMMEDIATE_WORK_NAME = "ai_quota_immediate_sync"
        private const val KEY_FORCE_REFRESH = "force_refresh"

        fun schedulePeriodic(context: Context, intervalMinutes: Long = QuotaPrefs.getIntervalMinutes(context)) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val req = PeriodicWorkRequestBuilder<QuotaSyncWorker>(
                intervalMinutes.coerceAtLeast(15L),
                TimeUnit.MINUTES,
            )
                .setConstraints(constraints)
                .build()

            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                PERIODIC_WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                req,
            )
        }

        fun triggerImmediate(context: Context, forceRefresh: Boolean = true) {
            val req = OneTimeWorkRequestBuilder<QuotaSyncWorker>()
                .setInputData(workDataOf(KEY_FORCE_REFRESH to forceRefresh))
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                IMMEDIATE_WORK_NAME,
                ExistingWorkPolicy.REPLACE,
                req,
            )
        }

        fun refreshAllWidgets(context: Context) {
            QuotaListWidgetProvider.updateAll(context)
            QuotaCompactWidgetProvider.updateAll(context)
        }
    }
}
