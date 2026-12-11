# iOS App 开发手册（定时 Post）

生活清单（品牌名「定时 Post」）的 iOS 配套应用，功能由 Android 版（`../android/`）等效迁移：**SwiftUI 原生壳 + WKWebView 多槽位**（待办/基金/体重/资产四个 Tab 加载后端网页）+ **WidgetKit 桌面小组件**（待办/体重/基金/资产四个）+ 本地通知（任务闹钟、每日早晚提醒）。

- Bundle ID：主 App `xyz.a10023456.todowidget`；Extension `xyz.a10023456.todowidget.widgets`
- 部署目标 iOS 17.0（交互式 Widget、新版 SwiftUI 组件下限），Swift 5.9
- 技术栈：SwiftUI、WidgetKit、App Intents、UserNotifications、AVFoundation、WKWebView、Combine、BGTaskScheduler；无三方依赖
- 后端接口：同仓库 `src/`（Cloudflare Worker / Docker Node 双运行时），iOS 迁移期后端零改动
- 后端/网页侧架构见仓库根 `DEV_GUIDE.md`，Android 对等实现见 `../android/DEV_GUIDE.md`；本手册只覆盖 `ios/`

---

## 1. 构建环境与运行

无 Mac 环境下不手维护 `.xcodeproj`：工程由 **XcodeGen** 从 `project.yml` 生成，CI 与本地同一条命令链。

```bash
cd ios
xcodegen generate
xcodebuild build -project TodoWidget.xcodeproj -scheme TodoWidget \
  -destination 'platform=iOS Simulator,name=<任一可用 iPhone 模拟器>' \
  -configuration Debug CODE_SIGNING_ALLOWED=NO
xcodebuild test  ...（同上 destination，跑 TodoWidgetTests 逻辑单测）
```

- 三个 target：`TodoWidget`（主 App）、`TodoWidgetWidgets`（Extension，内嵌）、`TodoWidgetTests`（XCTest）；`WidgetCore/` 是三 target 共享的无 WidgetKit 数据层。
- CI：`.github/workflows/build-ios.yml`，`macos-15` runner，push `ios/**` 或手动 workflow_dispatch 触发；动态选版本号最高的可用 iPhone 模拟器，编译 + 逻辑测试，`CODE_SIGNING_ALLOWED=NO`，**本期不出签名包**。
- 签名现状与终态：付费 Apple Developer 账号到位前不签名、不上 TestFlight；账号到位后只加证书/profile 与 App Store Connect API Key 配置，代码与 entitlement 已预留（App Group、URL Scheme、BGTask 白名单）。
- 铃声资源 `TodoWidget/Resources/Sounds/*.caf` 为线性 PCM（44.1kHz/16bit/单声道/5s），由 ffmpeg 合成，替换时保持 caf 容器与 ≤30s（通知声硬限制）。

## 2. 模块地图

### 主 App（`TodoWidget/`）

| 目录/文件 | 职责 |
|---|---|
| `App/TodoWidgetApp.swift` | `@main` 入口：崩溃捕获、通知代理安装、通知分类注册、BGTask 启动期注册 |
| `App/AppRootView.swift` | TabView 五 Tab（仪表盘可选/待办/基金/体重/资产/我的）、sheet/cover 装配、桥回调与补偿队列注入、回前台 check/drain |
| `App/AppEnvironment.swift` | 依赖容器（SharedStore + APIClient） |
| `App/WebViewSlotStore.swift` / `App/AppTab.swift` | 多 WebView 槽位路由（核心路径独立槽、未知路径 aux 全屏） |
| `App/DeepLinkBus.swift` | `todowidget://` 总线：`open`（网页路径）、`alarm`（响铃快照）、`refresh`（预留） |
| `App/BackgroundRefreshTask.swift` | BGAppRefreshTask 注册/调度（15 分钟建议间隔）+ `WidgetCenterReloader`（todoChanged 桥落地） |
| `Web/WebViewContainer.swift` / `WebViewPool.swift` | WKWebView 封装、保活池、下拉刷新、加载失败态 |
| `Web/CookieSync.swift` | HttpOnly sid 提取/清理；sid 增删立即 reload 全部 widget |
| `Web/JSBridge.swift` | JS 桥协调器：prompt 同步桥 + messageHandler 异步桥、路由纯函数、800ms 防抖、AppShell shim 注入 |
| `Web/AlarmPickerSheet.swift` / `WebHeaderConfig.swift` | 网页闹钟时间选择回调、app_shell 标识 |
| `Network/APIClienting.swift` | 网络协议（6 方法）与 `AccountInfo` |
| `Network/URLSessionAPIClient.swift` | 15s 超时、UA `TodoWidgetApp (iOS)`、3xx 手动跟随最多 3 跳且保持 method/body（防 PUT 降级 GET） |
| `Network/DecodableDefault.swift` / `JSONCoders.swift` | 宽松解码属性包装器（缺键/null/类型错回退默认，**属性必须带显式初始值才生效**）、蛇形驼峰转换 |
| `Network/TodoModels.swift` / `WidgetModels.swift` | 全部 Codable 响应模型 |
| `Network/APIError.swift` | 错误映射，4xx 为补偿队列的永久失败判据 |
| `Storage/SharedStoring.swift` / `SharedStore.swift` | App Group UserDefaults 探测与 `widgetonly_` 降级；全部键名在 `SharedKey` |
| `Storage/AppConfig.swift` | 服务器地址 normalize（trim/去尾斜杠/必须 http(s)/不自动升级 http→https/非法回退默认） |
| `Storage/AlarmStore.swift` | 任务闹钟单条 JSON 持久化、requestCode 30000 起、同 key 覆盖 |
| `Storage/RetryQueue.swift` | 断网补偿队列（提醒动作 + 闹钟完成两类），按动作/根 todoID 去重，4xx 清除、其余持久重试 |
| `Features/Alarm/AlarmRules.swift` | 闹钟纯规则：触发时刻、六句中文校验、完成目标展开、贪睡前缀 |
| `Features/Alarm/AlarmScheduler.swift` | 通知调度、reconcile 对账、贪睡、markFired、通知分类三动作、userInfo 快照 |
| `Features/Alarm/AlarmSound.swift` | 五档铃声（三内置 caf/系统默认/无声）与 UNNotificationSound 映射 |
| `Features/Alarm/AlarmAudioPlayer.swift` | AVAudioPlayer 循环（.playback 会话静音照响）+ Timer 节拍震动 |
| `Features/Alarm/AlarmRingingController.swift` | 响铃状态机：呈现/停止/贪睡/完成/5 分钟超时/试听/通知响应分发 |
| `Features/Alarm/AlarmRingingView.swift` | 强制深色玻璃风响铃页（不随主题），色值逐一对齐 Android A 方案 |
| `Features/Alarm/AlarmManagerView.swift` | 铃声选择、试听、待响闹钟列表（滑动删除） |
| `Features/Reminder/ReminderScheduler.swift` | 早晚提醒 check 模型（固定 8:30/21:00 时间窗、当日去重、闹钟 5 分钟避让、测试通知） |
| `Features/Reminder/ReminderContent.swift` | 提醒文案纯函数（分组/过滤/6 行折叠/多账号前缀） |
| `Features/Reminder/ReminderActionHandler.swift` | 提醒通知动作 + `NotificationDelegate`（闹钟分支扩展在 AlarmRingingController.swift） |
| `Features/Me/` | 我的页、服务器地址 sheet、主题选择 |
| `Theme/AppTheme.swift` | 三套主题（light/dark/eye）CSS 变量对等色值、`Color(hex:)`、`appColors` 环境 |
| `Logging/` | 文件日志双文件轮转（512KB）、崩溃捕获、分享导出 |

### Widget Extension（`TodoWidgetWidgets/`）

| 目录 | 职责 |
|---|---|
| `Todo/` | 待办 widget（small/medium/large）、TimelineProvider、交互 App Intent（勾选/折叠/刷新） |
| `Modules/` | 体重/基金/资产三个 widget：各自 Provider/视图/Intent，共用 `ModulePalette`（色值逐字抄 Android）、`ModuleComponents`、`SparklineCanvas`（SwiftUI Canvas 曲线，替代 Android Bitmap） |
| `Common/` | widget 主题与骨架（NotReady/Empty/Loading/Failed 卡片） |
| `TodoWidgetBundle.swift` | 四个 widget 注册入口 |

### 共享数据层（`WidgetCore/`）

`TodoWidgetLoader` / `ModuleWidgetLoader`（退避重试、401/403/404 fatal、缓存键分区）、`TodoWidgetConfig`、`SparklineGeometry`（曲线几何纯函数）、模型桥接。同一份源编译进主 App、Extension、测试三个 target。

### 测试（`TodoWidgetTests/`）

全部为离线逻辑单测（XCTest，无三方依赖）：Smoke、AppConfig、SharedStore 降级、模型解码（含缺键/未知字段）、APIClient（URLProtocol mock 重定向/口径/UA/超时）、WebView 槽位路由、JS 桥分发、日志轮转、Widget 失败态、曲线几何、提醒文案、闹钟规则与存储、补偿队列。UI/WKWebView/通知/音频/Widget 渲染不在自动化范围，走真机验收。

## 3. 服务器域名配置

三级来源，与 Android 同口径：

1. **App 内**：「我的」→「服务器地址」，保存后清 Cookie/sid 要求重登。
2. **编译期默认**：`AppConfig.defaultBaseURL = https://cron.10023456.xyz`。
3. Widget 未单独配地址时回退全局地址。

规则：trim、去全部尾斜杠、必须 `http(s)://` 前缀、**不自动升级 http→https**（Info.plist 已开 `NSAllowsArbitraryLoads`，兼容局域网 Docker）。后端 PUBLIC_BASE_URL 仍需在网页系统设置里填（推送免密链接域名）。

## 4. 密钥 / Token 体系

| 凭证 | 是什么 | 来源 |
|---|---|---|
| **sid**（会话 Cookie） | 登录态；widget 走 `/api/*-widget` 登录态端点 | WKWebView 登录后 `httpCookieStore` 变更监听自动提取，写 SharedStore；登出/换服务器清除 |
| **report_token**（免密） | 未登录时 widget 备用，走 `/api/public/...` | 网页个人设置生成；widget 配置面板填写，模块不匹配/失效 → 404 |
| **App Group** | 主 App 与 Extension 的共享通道 | entitlement 声明 `group.xyz.a10023456.todowidget`；运行时探测 suite 与容器目录双在才启用 |

免费账号期 Group 不生效：`SharedStore` 降级到标准 UserDefaults 且键名加 `widgetonly_` 前缀隔离，widget 仅能走 token 自包含路径；账号到位 Group 生效后 sid 口径自动启用，两套口径代码同源、运行时探测切换。日志严禁写入 sid/token。

## 5. 小组件 ↔ 后端接口契约

| 用途 | 登录态（sid） | 免密（token） |
|---|---|---|
| 待办数据 | `GET /api/todo-widget?scope=&limit=20` | `GET /api/public/todo-widget/:token?scope=&limit=20` |
| 体重/基金/资产 | `GET /api/{weight,fund,asset}-widget` | `GET /api/public/{weight,fund,asset}-widget/:token` |
| 勾选 | `PUT /api/todo/:id/done`，body `{"done":true}` | `PUT /api/public/todo-all/:token/:id/done` |
| 提醒动作 | `PUT .../reminder/complete|tomorrow` | —（单账号 sid 口径，无免密分支） |

- `scope ∈ cur | today | overdue | all`；`markDone` 的 id 端上统一 **Int64**；重复任务由后端滚动，端上幂等重试。
- 宽松解码：未知键忽略；缺键/null/类型不符由 `@DecodableDefault` 回退默认值（属性声明显式写 `= 默认值` 时合成解码才走 `decodeIfPresent` 兜底，裸 wrapper 缺键会抛 keyNotFound）。
- 深链字段 `open_path`/`add_path`：null 时不渲染快捷动作；点击统一拼 `todowidget://open?path=` 经 DeepLinkBus 进 WebView 槽位。

## 6. JS 桥（网页零改动，10 个方法）

注入在 documentStart 的 `window.AppShell` shim，与 Android `@JavascriptInterface` 同名同方法：

| 方法 | 通道 | 语义 |
|---|---|---|
| `setTodoAlarm(raw)` | prompt 同步，返回字符串 | 闹钟 upsert，`ok`/六句中文错误 |
| `getTodoAlarm(id)` | prompt 同步，返回 Int | 已存分钟数，无记录 -1 |
| `cancelTodoAlarm(id)` | prompt 同步 | 删除闹钟与通知 |
| `hasMottoShown()` | prompt 同步，返回 "1"/"0" | 冷启动勉励状态 |
| `todoChanged()` | messageHandler | 800ms 防抖 → reloadAllTimelines |
| `pickTodoAlarm(reqId,due,min)` | messageHandler | 原生 DatePicker，回传 `window.__todoAlarmPickResult` |
| `setPullRefresh(Bool)` | messageHandler | 下拉刷新开关 |
| `setDefaultHome(String)` | messageHandler | 默认首页（dashboard/todo） |
| `markMottoShown()` | messageHandler | 勉励已展示标记 |
| `reconcileTodoAlarms(raw)` | messageHandler | 闹钟全量/增量对账（Android 同期方法，规划期漏项，实现期补齐） |

同步语义靠 `WKUIDelegate` 拦截 `window.prompt("__appshell__:...")` 在主线程回调；网页自身 prompt 不带前缀，原样放行。

## 7. 通知、闹钟与每日提醒

### 任务闹钟

- 调度：`UNCalendarNotificationTrigger`（本机时区），记录存 `AlarmStore`（单条 JSON，requestCode 30000 起）；通知 userInfo 带 `task_alarm_key` + `alarm_json` 全量快照 + `base_url` + `todo_id`，记录被过期清理时靠快照兜底。
- 分类 `todo_task_alarm` 三动作：`alarm.stop` / `alarm.snooze` / `alarm.complete`。完成按 `completeTargetIds` 展开（childDue 取最早到期一个未完成子任务，否则全部未完成子任务，无则自身；贪睡 id 去 `__snooze__` 前缀）。
- 贪睡：5 分钟本地瞬态（`__snooze__` 前缀，不写服务端、不参与 reconcile）；测试闹钟 id `__alarm_test__` 不入库，贪睡仅停铃。
- 响铃页：仅在 App 被唤起后呈现（点通知本体/前台收到/试听），AVAudioPlayer 无限循环 + 1.4s 节拍震动，5 分钟自动停。
- 铃声五档：清脆叮咚/雷达提醒/柔和慢铃（内置 caf）、系统默认、无声（仅震动）；通知声随调度时配置固化。

### 每日提醒

固定 **8:30 / 21:00**（用户不可配，对齐 Android `reminder_config.xml`）。iOS 无定时唤醒拉数能力、Notification Service Extension 无法取消「无候选」通知，故放弃精确日历触发，采用与 Android 同构的 **check 模型**：App 启动/回前台/BGAppRefresh 时判断时间窗 → 实时拉取 → 有候选才发、当日同档去重、闹钟响铃 5 分钟内避让。分类 `todo_reminder`（双动作）/`todo_reminder_complete`（仅完成），动作 id `reminder.complete` / `reminder.tomorrow`。

### 补偿队列

提醒动作与闹钟完成的网络失败：4xx 永久失败丢弃，断网/5xx 入 `RetryQueue`（SharedStore 持久化，提醒按动作名、闹钟按根 todoID 去重），App 启动/回前台/后台刷新 drain，服务端幂等。

## 8. 刷新机制与系统预算

- Timeline `reloadPolicy = .after(15 分钟)` 仅为建议；真实节奏由系统预算决定，**不承诺固定频率**。
- 立即刷新：widget ↻ App Intent、网页 `todoChanged` 800ms 防抖、登录态变化、配置保存、闹钟完成后。
- BGAppRefreshTask（`xyz.a10023456.todowidget.refresh`，Info.plist 白名单）：reload 全部 timeline + drain 补偿队列 + 提醒 check，同样受预算约束。
- Widget 无 appWidgetId 等价物：缓存按数据身份分区（sid 口径 `auth`，免密口径 `tok_<token>`）。

## 9. 平台限制清单（对齐设计第 7 节，含实现期校准）

1. **无锁屏全屏响铃页、无后台无限铃声**：锁屏只呈现系统通知，通知声单遍且 ≤30s；循环铃声/震动只在点通知进 App 后的响铃页。Critical Alerts 可穿静音但需苹果审核，本期不申请。
2. **Widget 刷新频率不保证**：15 分钟是建议值，系统预算决定实际频率。
3. **免费账号期无 App Group**：widgetonly 降级，widget 仅 token 路径功能完整。
4. **无精确闹钟/电池优化授权体系**：只需通知权限；错误文案保留「请先在系统设置中允许精确闹钟」是为与 Android 逐句对齐，实际对应通知开关。
5. **WKWebView 后台可被系统回收**：靠逻辑 URL 与槽位状态恢复，不承诺五个 WebView 永不重建。
6. **铃声不读音乐库**：仅 bundle 内置 caf 与系统默认；震动无自定义波形，用系统震动节拍模拟。
7. **每日提醒非精确定时**：check 模型 best-effort，App 长时间不打开则错过的档位不补历史通知（当日标记去重，下次进窗即发）。
8. **多闹钟同刻简化为单响**：新响铃取代当前响铃（Android 有前台服务队列逐个响，iOS 无后台播放载体不做队列）。
9. **键盘避让待真机验证**：WKWebView visualViewport 表现未经真机确认，见 `../.ai/plans/2026-12-11-iOS键盘避让结论.md`；若需改网页另开 LIGHT 评审。

## 10. 常见坑

1. `@DefaultString/@DefaultInt/...` 属性必须写显式初始值（`= ""` 等），否则缺键走 `decode(forKey:)` 直接抛错，wrapper 兜底不执行。
2. 新增/改通知 category 必须在 App 启动期 `registerCategories`；通知动作的 identifier 与 `NotificationDelegate` 分支逐字对应。
3. `BGTaskSchedulerPermittedIdentifiers` 与 `BackgroundRefreshTask.identifier` 必须逐字一致，否则 register 直接崩溃。
4. 通知 sound 资源必须在主 App main bundle 根（project.yml 已登记 Resources/Sounds），Extension 内不可见。
5. 存储抽象：业务只经 `SharedStoring`/`AlarmStore`/`RetryQueue`，不裸写 UserDefaults；新键进 `SharedKey`。
6. 双 target 共享代码（Network/Storage/Theme/WidgetCore）不可 import WidgetKit 之外的 UI 框架；Extension 能用的 API 子集小于主 App。
7. 本地无 Swift 工具链，改名/签名靠静态自查与 CI；`#if DEBUG`、新文件资源登记、entitlement 改动必须在 CI 验证后才算通过。
8. 日志不含 sid/token；任何新日志路径遵守此红线。

## 11. 验收用例核对表（设计第 10 节 15 条）

状态分两档：**CI**＝逻辑单测/编译自动化覆盖（首次 push 后由 CI 实际判定）；**真机**＝运行时行为，签名能力到位前不得声称通过。

| # | 用例 | 状态 | 承接位置 |
|---|---|---|---|
| 1 | CI 对 ios/ 提交编译成功无签名 | CI（待首次 push 实跑） | build-ios.yml |
| 2 | 登录捕获 sid、退出/换服清除 | 真机（存储路由有单测） | CookieSync、SharedStoreTests |
| 3 | 五 Tab 切页保活、回收后恢复同 URL | 真机 | WebViewPool/SlotStore（槽位路由有单测） |
| 4 | 10 个 JS 桥消息逐条生效、同步返回正确 | 真机 + CI（路由层） | JSBridgeDispatchTests |
| 5 | sid/token 双口径拉数、401/404 缓存兜底不崩 | CI + 真机 | ModelDecodingTests、WidgetFailureStateTests、Loader 退避 |
| 6 | widget 勾选 Intent 成功后时间线刷新 | 真机（接口契约有测试） | TodoIntents、APIClientTests |
| 7 | 三模块各尺寸布局/曲线/语义色对齐 | 真机（几何纯函数有单测） | SparklineTests、ModulePalette |
| 8 | 网页增删改 800ms 防抖 reload | 真机（防抖有单测） | testDebouncerCancelsPreviousWork、WidgetCenterReloader |
| 9 | 闹钟到点三动作、贪睡、父任务批量勾选 | 真机（规则层 CI） | AlarmSchedulerTests、AlarmRingingController |
| 10 | 断网点完成入队、恢复后补勾、幂等不重复 | CI + 真机 | RetryQueueTests 六例 |
| 11 | 提醒文案/分组/避让口径对齐 Android | CI（文案）+ 真机（投递/避让） | ReminderContentTests 九例 |
| 12 | 服务器地址非法/合法/http 明文处理 | CI + 真机 | AppConfigTests 六例 |
| 13 | 三主题 App 壳与 widget 配色切换 | 真机（色值静态对齐 Theme.kt/WLight/WDark） | AppTheme、WidgetTheme |
| 14 | 日志导出无凭证、崩溃 FATAL 留痕 | CI（轮转）+ 真机（导出/崩溃） | AppLogTests、CrashReporter |
| 15 | 无 App Group 不崩、widget token 路径完整 | CI（降级有单测）+ 真机 | SharedStoreTests |
