package xyz.a10023456.todowidget

import android.content.Context
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.DeserializationStrategy

/**
 * 体重/基金/资产小组件的数据仓储：拉取、缓存、读取。退避/致命错误口径与待办 [WidgetRepo] 一致
 * （3 次尝试、2s/4s 退避、401/403/404 立即放弃；仅最终失败写 failed 标志）。
 */
object ModuleWidgetRepo {

    internal val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
        coerceInputValues = true
    }

    /** 后台刷新默认尝试次数（含首次）：网络抖动/5xx 间隔退避重试。 */
    private const val MAX_ATTEMPTS = 3

    /** 第 n 次失败后的退避等待（下标 0 = 第一次失败后等 2s，再失败等 4s）。 */
    private val RETRY_DELAYS_MS = longArrayOf(2000L, 4000L)

    /**
     * 拉取最新数据并写入模块前缀缓存。成功返回 true，失败返回 false（界面渲染旧缓存）。
     */
    suspend fun refresh(
        context: Context,
        module: WidgetModule,
        widgetId: Int,
        maxAttempts: Int = MAX_ATTEMPTS
    ): Boolean = withContext(Dispatchers.IO) {
        val sid = Prefs.getSid(context)
        val token = Prefs.getToken(context, widgetId)
        if (sid.isBlank() && token.isBlank()) return@withContext false
        val baseUrl = Prefs.getBaseUrl(context, widgetId)
        var lastMsg: String? = null
        for (attempt in 1..maxAttempts) {
            var fatal = false
            try {
                val body = when (module) {
                    WidgetModule.WEIGHT -> ApiClient.fetchWeightWidget(baseUrl, sid, token)
                    WidgetModule.FUND -> ApiClient.fetchFundWidget(baseUrl, sid, token)
                    WidgetModule.ASSET -> ApiClient.fetchAssetWidget(baseUrl, sid, token)
                }
                val ok = runCatching {
                    json.parseToJsonElement(body).jsonObject["success"]?.jsonPrimitive?.content == "true"
                }.getOrDefault(false)
                if (ok) {
                    Prefs.setModuleCache(context, module, widgetId, body)
                    return@withContext true
                }
                lastMsg = "后端返回 success=false"
            } catch (e: CancellationException) {
                throw e // 被新动作 REPLACE 取消，不要落失败标志
            } catch (e: Exception) {
                lastMsg = e.message
                fatal = isFatalClientError(e.message)
            }
            if (fatal || attempt == maxAttempts) break
            delay(RETRY_DELAYS_MS[attempt - 1])
        }
        Prefs.setModuleFailed(context, module, widgetId, true, lastMsg)
        false
    }.also { ModuleWidgetStateStore.publish(context, module, widgetId) }

    /** 读取最近一次缓存并 decode；无缓存/解析失败返回 null。 */
    fun <T> cached(
        context: Context,
        module: WidgetModule,
        widgetId: Int,
        serializer: DeserializationStrategy<T>
    ): T? {
        val raw = Prefs.getModuleCache(context, module, widgetId) ?: return null
        return runCatching { json.decodeFromString(serializer, raw) }.getOrNull()
    }

    /** 从异常 message 提取 HTTP 码；401/403（登录失效）、404（地址错误）为不可重试的配置类错误。 */
    private fun isFatalClientError(msg: String?): Boolean {
        val code = Regex("""HTTP\s*(\d{3})""").find(msg.orEmpty())?.groupValues?.get(1)
        return code == "401" || code == "403" || code == "404"
    }
}
