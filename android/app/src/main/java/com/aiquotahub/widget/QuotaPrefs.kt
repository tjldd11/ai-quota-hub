package com.aiquotahub.widget

import android.content.Context

object QuotaPrefs {
    private const val PREF_NAME = "ai_quota_hub_prefs"
    private const val KEY_SERVER_URL = "server_url"
    private const val KEY_API_TOKEN = "api_token"
    private const val KEY_INTERVAL_MIN = "interval_min"
    private const val KEY_CACHED_JSON = "cached_json"
    private const val KEY_LAST_ERROR = "last_error"

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)

    fun getServerUrl(context: Context): String =
        prefs(context).getString(KEY_SERVER_URL, "")?.trim().orEmpty()

    fun getApiToken(context: Context): String =
        prefs(context).getString(KEY_API_TOKEN, "")?.trim().orEmpty()

    fun getIntervalMinutes(context: Context): Long =
        prefs(context).getLong(KEY_INTERVAL_MIN, 15L).coerceAtLeast(15L)

    fun saveConfig(context: Context, serverUrl: String, apiToken: String, intervalMinutes: Long) {
        val cleaned = serverUrl.trim().trimEnd('/')
        prefs(context).edit()
            .putString(KEY_SERVER_URL, cleaned)
            .putString(KEY_API_TOKEN, apiToken.trim())
            .putLong(KEY_INTERVAL_MIN, intervalMinutes.coerceAtLeast(15L))
            .apply()
    }

    fun getCachedJson(context: Context): String? =
        prefs(context).getString(KEY_CACHED_JSON, null)

    fun saveCachedJson(context: Context, json: String) {
        prefs(context).edit()
            .putString(KEY_CACHED_JSON, json)
            .remove(KEY_LAST_ERROR)
            .apply()
    }

    fun getLastError(context: Context): String? =
        prefs(context).getString(KEY_LAST_ERROR, null)

    fun saveLastError(context: Context, error: String?) {
        prefs(context).edit()
            .putString(KEY_LAST_ERROR, error)
            .apply()
    }
}
