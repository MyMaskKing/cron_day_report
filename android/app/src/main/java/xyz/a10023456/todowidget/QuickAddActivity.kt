package xyz.a10023456.todowidget

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.OffsetMapping
import androidx.compose.ui.text.input.TransformedText
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate

/**
 * 小组件「＋」的轻量新增面板：只收集标题与自然语言日期。
 * 登录态走 /api/todo，免密 report_token 走 /api/public/todo-all/:token；成功后立即刷新全部待办组件。
 */
class QuickAddActivity : ComponentActivity() {

    private var widgetId = -1
    private var parentId = -1L
    private var canSetDue = true
    private var fullAddUrl = ""

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // singleTop 被其他小组件再次唤起时换掉旧 widget/父任务参数，并重建面板状态。
        setIntent(intent)
        recreate()
    }

    @OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        widgetId = intent?.extras?.getInt(Keys.AppWidgetId.name, -1) ?: -1
        parentId = intent?.getLongExtra(Keys.RootId.name, -1L) ?: -1L
        canSetDue = intent?.getBooleanExtra(Keys.ChildDue.name, true) ?: true
        fullAddUrl = intent?.getStringExtra(Keys.Url.name).orEmpty()
        if (fullAddUrl.isBlank()) {
            val baseUrl = Prefs.getBaseUrl(this, widgetId)
            fullAddUrl = "$baseUrl/todo?add=1"
        }

        setContent {
            AppTheme(themeKey = Prefs.getTheme(applicationContext)) {
                val scope = rememberCoroutineScope()
                val focusRequester = remember { FocusRequester() }
                val keyboard = LocalSoftwareKeyboardController.current
                LaunchedEffect(Unit) {
                    focusRequester.requestFocus()
                    keyboard?.show()
                }

                val today = remember { TodoDateParser.currentDate() }
                var title by remember { mutableStateOf("") }
                var dueDate by remember { mutableStateOf<LocalDate?>(if (canSetDue) today else null) }
                var dateMatch by remember { mutableStateOf<TodoDateParser.Match?>(null) }
                var error by remember { mutableStateOf<String?>(null) }
                var submitting by remember { mutableStateOf(false) }

                QuickAddSheet(
                    isChild = parentId > 0,
                    title = title,
                    canSetDue = canSetDue,
                    dueText = dueDate?.let { TodoDateParser.label(it, today) },
                    dateMatch = dateMatch,
                    error = error,
                    submitting = submitting,
                    focusRequester = focusRequester,
                    onTitleChange = { raw ->
                        title = raw
                        error = null
                        if (canSetDue) {
                            val parsed = TodoDateParser.parse(raw, today)
                            if (parsed != null) {
                                dueDate = parsed.due
                                dateMatch = parsed
                            } else {
                                // 与网页一致：已经识别出日期后又删成非法/不完整片段时回落今天。
                                if (dateMatch != null || TodoDateParser.looksLikeDateText(raw)) {
                                    dueDate = today
                                }
                                dateMatch = null
                            }
                        }
                    },
                    onDismiss = { if (!submitting) finish() },
                    onMore = {
                        if (!submitting) {
                            startActivity(
                                Intent(this@QuickAddActivity, MainActivity::class.java)
                                    .putExtra(Keys.Url.name, fullAddUrl)
                            )
                            finish()
                        }
                    },
                    onSubmit = {
                        val finalTitle = title.trim()
                        when {
                            finalTitle.isEmpty() -> error = "请填写任务标题"
                            Prefs.getSid(this).isBlank() &&
                                Prefs.getToken(this, widgetId).isBlank() ->
                                error = "请先登录 App，或在小组件设置中填写免密 Token"
                            else -> {
                                submitting = true
                                error = null
                                val baseUrl = Prefs.getBaseUrl(this, widgetId)
                                val sid = Prefs.getSid(this)
                                val token = Prefs.getToken(this, widgetId)
                                val due = if (canSetDue) dueDate?.toString() else null
                                scope.launch {
                                    val result = withContext(Dispatchers.IO) {
                                        runCatching {
                                            ApiClient.createTodo(
                                                baseUrl, sid, token,
                                                finalTitle, parentId, due
                                            )
                                        }
                                    }
                                    result.fold(
                                        onSuccess = {
                                            RefreshWorker.refreshAllNow(applicationContext)
                                            Toast.makeText(
                                                this@QuickAddActivity,
                                                "已添加",
                                                Toast.LENGTH_SHORT
                                            ).show()
                                            finish()
                                        },
                                        onFailure = { e ->
                                            error = friendlyErrorMsg(e.message)
                                            submitting = false
                                        }
                                    )
                                }
                            }
                        }
                    }
                )
            }
        }
    }
}

@Composable
private fun QuickAddSheet(
    isChild: Boolean,
    title: String,
    canSetDue: Boolean,
    dueText: String?,
    dateMatch: TodoDateParser.Match?,
    error: String?,
    submitting: Boolean,
    focusRequester: FocusRequester,
    onTitleChange: (String) -> Unit,
    onDismiss: () -> Unit,
    onMore: () -> Unit,
    onSubmit: () -> Unit
) {
    val interactionSource = remember { MutableInteractionSource() }
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color.Black.copy(alpha = 0.32f))
            .clickable(
                indication = null,
                interactionSource = interactionSource,
                onClick = onDismiss
            )
    ) {
        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.BottomCenter)
                .clickable(
                    indication = null,
                    interactionSource = remember { MutableInteractionSource() }
                ) { /* 吞噬面板内点击，避免触发 scrim 关闭 */ },
            shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp),
            color = MaterialTheme.colorScheme.surface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .imePadding()
                    .navigationBarsPadding()
                    .padding(horizontal = 20.dp)
                    .padding(top = 12.dp, bottom = 16.dp)
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        if (isChild) "添加子任务" else "添加任务",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.weight(1f)
                    )
                    TextButton(onClick = onDismiss, enabled = !submitting) {
                        Text("取消")
                    }
                }
                Spacer(Modifier.height(4.dp))
                OutlinedTextField(
                    value = title,
                    onValueChange = onTitleChange,
                    modifier = Modifier
                        .fillMaxWidth()
                        .focusRequester(focusRequester),
                    placeholder = { Text("准备做什么？") },
                    singleLine = true,
                    enabled = !submitting,
                    isError = error != null,
                    visualTransformation = if (dateMatch != null && canSetDue) {
                        DateHighlightTransformation(
                            dateMatch.start,
                            dateMatch.end,
                            MaterialTheme.colorScheme.primary
                        )
                    } else {
                        VisualTransformation.None
                    },
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { onSubmit() })
                )
                Spacer(Modifier.height(8.dp))
                if (canSetDue) {
                    Text(
                        "📅 截止 ${dueText ?: "未设置"} · 输入“明天”“12/25”等可自动识别",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                        lineHeight = 17.sp
                    )
                } else {
                    Text(
                        "↳ 日期跟随主任务，完整日期与闹钟请在「更多选项」中设置",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontSize = 12.sp,
                        lineHeight = 17.sp
                    )
                }
                if (error != null) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        error,
                        color = MaterialTheme.colorScheme.error,
                        fontSize = 13.sp
                    )
                }
                Spacer(Modifier.height(8.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    TextButton(onClick = onMore, enabled = !submitting) {
                        Text("更多选项")
                    }
                    Spacer(Modifier.weight(1f))
                    Button(onClick = onSubmit, enabled = !submitting) {
                        Text(if (submitting) "添加中…" else "添加")
                    }
                }
            }
        }
    }
}

/** 只给识别出的日期片段着色并加浅底，不删除、不移动标题中的任何字符。 */
private class DateHighlightTransformation(
    private val start: Int,
    private val end: Int,
    private val accent: Color
) : VisualTransformation {
    override fun filter(text: AnnotatedString): TransformedText {
        val safeStart = start.coerceIn(0, text.length)
        val safeEnd = end.coerceIn(safeStart, text.length)
        val styled = if (safeEnd > safeStart) {
            buildAnnotatedString {
                append(text)
                addStyle(
                    SpanStyle(
                        color = accent,
                        fontWeight = FontWeight.SemiBold,
                        background = accent.copy(alpha = 0.14f)
                    ),
                    safeStart,
                    safeEnd
                )
            }
        } else {
            text
        }
        return TransformedText(styled, OffsetMapping.Identity)
    }
}
