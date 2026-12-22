package xyz.a10023456.todowidget

import java.time.LocalDate
import java.time.ZoneOffset

/**
 * 标题自然语言截止日期识别，规则与网页 assets.js#todoParseNaturalDue 保持一致。
 * 返回的区间为 Kotlin/Compose 使用的左闭右开字符下标；只识别，不改写原标题。
 */
object TodoDateParser {

    data class Match(val due: LocalDate, val start: Int, val end: Int)

    private data class Rule(
        val regex: Regex,
        val resolve: (MatchResult, LocalDate) -> LocalDate?
    )

    private val weekNums = mapOf(
        "一" to 1, "二" to 2, "三" to 3, "四" to 4,
        "五" to 5, "六" to 6, "日" to 0, "天" to 0
    )

    private val rules = listOf(
        Rule(Regex("""([0-9]{4})年([0-9]{1,2})月([0-9]{1,2})(?![0-9])[日号]?""")) { m, _ ->
            validDate(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt())
        },
        Rule(Regex("""([0-9]{4})[/.-]([0-9]{1,2})[/.-]([0-9]{1,2})(?![0-9])[日号]?""")) { m, _ ->
            validDate(m.groupValues[1].toInt(), m.groupValues[2].toInt(), m.groupValues[3].toInt())
        },
        Rule(Regex("""([0-9]{1,2})(?:月|[/.-])([0-9]{1,2})(?![0-9])[日号]?""")) { m, today ->
            monthDay(m.groupValues[1].toInt(), m.groupValues[2].toInt(), today)
        },
        Rule(Regex("""(大后天|后天|明天|明日|今天|今日)""")) { m, today ->
            val offsets = mapOf(
                "今天" to 0L, "今日" to 0L, "明天" to 1L, "明日" to 1L,
                "后天" to 2L, "大后天" to 3L
            )
            today.plusDays(offsets[m.groupValues[1]] ?: 0L)
        },
        Rule(Regex("""(下下|下个|下|本|这)?(?:星期|周|礼拜)([一二三四五六日天])""")) { m, today ->
            weekDate(m.groupValues[1], weekNums[m.groupValues[2]] ?: 0, today)
        }
    )

    /** 网页固定按 UTC+8 取“今天”，避免海外设备时区与账号推送口径不一致。 */
    fun currentDate(): LocalDate = LocalDate.now(ZoneOffset.ofHours(8))

    fun parse(text: String, today: LocalDate = currentDate()): Match? {
        for (rule in rules) {
            val result = rule.regex.find(text) ?: continue
            // 与网页一致：命中某类日期但值非法时直接失败，不再尝试后续规则。
            val due = rule.resolve(result, today) ?: return null
            return Match(due, result.range.first, result.range.last + 1)
        }
        return null
    }

    /** 解析失败时用于判断是否曾输入日期样式片段，与网页 todoLooksLikeDateText 同口径。 */
    fun looksLikeDateText(text: String): Boolean = Regex(
        """[0-9]+[./月年-]|[0-9]+[日号]|(?:星期|周|礼拜)[一二三四五六日天]|大后天|后天|明天|明日|今天|今日"""
    ).containsMatchIn(text)

    fun label(due: LocalDate, today: LocalDate = currentDate()): String = when (due) {
        today -> "今天"
        today.plusDays(1) -> "明天"
        today.plusDays(2) -> "后天"
        else -> {
            val md = "${due.monthValue}月${due.dayOfMonth}日"
            if (due.year == today.year) md
            else "${(due.year % 100).toString().padStart(2, '0')}年$md"
        }
    }

    private fun validDate(year: Int, month: Int, day: Int): LocalDate? =
        runCatching { LocalDate.of(year, month, day) }.getOrNull()

    /** 无年份月日：取今年或之后最近的有效日期，最多向后尝试 8 年。 */
    private fun monthDay(month: Int, day: Int, today: LocalDate): LocalDate? {
        for (offset in 0..8) {
            val candidate = validDate(today.year + offset, month, day) ?: continue
            if (!candidate.isBefore(today)) return candidate
        }
        return null
    }

    private fun weekDate(prefix: String, target: Int, today: LocalDate): LocalDate {
        val baseDow = today.dayOfWeek.value % 7 // 周日=0，周一=1……周六=6
        val monday = today.minusDays((today.dayOfWeek.value - 1).toLong())
        val targetOffset = ((target + 6) % 7).toLong()
        return when (prefix) {
            "下下" -> monday.plusDays(14 + targetOffset)
            "下", "下个" -> monday.plusDays(7 + targetOffset)
            "本", "这" -> monday.plusDays(targetOffset)
            else -> today.plusDays(((target - baseDow + 7) % 7).toLong())
        }
    }
}
