# OmniFocus-helper — Agent Guide

## Project Structure

```
ofu                          # CLI 入口 (bash)，不要直接改
lib/                         # ofu 子命令，JXA (.js) 和 AppleScript (.applescript)
tmp/                         # 一次性脚本，用完即弃
```

## 规则

### 永久代码 → `lib/` + `ofu`

可复用的 OmniFocus 操作必须加入 `ofu` CLI：
1. 在 `lib/` 新建 JXA 脚本，用共享 helpers（`ofuDoc`, `findProject`, `parseArgs` 等）
2. 在 `ofu` 的 `cmd_config` 添加一行注册命令
3. 测试通过后保留

**现有命令：** list-projects, list-tags, find-project, find-task, list-tasks, list-inbox, add-task, complete-task, uncomplete-task, update-task, delete-task, clear-tasks, export-done, scan-messages, tag-project

## 架构

- `ofu` — 数据驱动分发器，`cmd_config` 函数注册命令（min_args:language）
- `lib/_shared.js` — 所有 JXA 命令共享的 helpers（ofuApp/ofuDoc, findProject, findTask, findAllTasks, resolveTaskLocator, parseArgs, collectDoneTasks, errorExit, success）
- JXA 命令执行时，分发器将 `_shared.js` + 命令脚本合并后传给 `osascript`
- 错误约定：JXA 用 `errorExit(msg)` 输出 `Error:` 前缀，bash 检测后 exit 1
- AppleScript 命令（tag-project）直接用 `osascript` 执行，不走合并逻辑

## 新增 ofu 命令

1. 在 `lib/` 新建 JXA 脚本，使用 `function run(argv)` 接收参数
2. 在 `ofu` 的 `cmd_config` 函数添加一行配置
3. 测试通过后保留

## ofu 操作手册

所有命令通过 `./ofu <command>` 调用，项目名或 ID 均可作为参数。

```bash
# 查询
ofu list-projects                          # 列出所有项目（名称 + ID + 文件夹层级）
ofu list-tags                              # 列出所有 tag（层级结构 + ID）
ofu find-project <关键词>                   # 模糊搜索项目名
ofu list-tasks <项目名或ID>                 # 列出项目任务（含子任务、defer/due/预估时间、完成状态）

# 创建
ofu add-task <项目名或ID> <任务名>           # 创建任务
    [--note "备注"]                         # 任务备注
    [--defer YYYY-MM-DD|YYYY-MM-DDTHH:MM]  # 推迟日期（可含时间）
    [--due YYYY-MM-DD|YYYY-MM-DDTHH:MM]    # 截止日期（可含时间）
    [--minutes N]                          # 预估分钟数

# 状态
ofu complete-task <任务名或ID>                # 标记任务完成
ofu complete-task <项目名或ID> <任务名>
ofu uncomplete-task <任务名或ID>              # 标记任务未完成
ofu uncomplete-task <项目名或ID> <任务名>

# 修改
ofu update-task <任务名或ID>                  # 修改任务属性
ofu update-task <项目名或ID> <任务名>
    [--note "新备注"]                         # 替换备注
    [--append-note "追加内容"]                # 追加备注
    [--defer YYYY-MM-DD]                      # 推迟日期
    [--due YYYY-MM-DD]                        # 截止日期
    [--minutes N]                             # 预估分钟数

# 删除
ofu delete-task <任务名或ID>                  # 删除单个任务
ofu delete-task <项目名或ID> <任务名>

# 删除（危险：清空项目全部任务）
ofu clear-tasks <项目名或ID>

# 标签（只能用已有 tag，不会创建新 tag）
ofu tag-project <项目名或ID> <tag名称>

# 导出已完成/已取消任务
ofu export-done                                  # 所有已完成任务（文本格式）
ofu export-done --from 2026-05-01                # 起始日期
ofu export-done --from 2026-05-01 --to 2026-05-20   # 日期范围（闭区间）
ofu export-done -p "项目名"                      # 仅指定项目（-p 是 --project 别名）
ofu export-done -F json                          # JSON 格式
ofu export-done -o ~/Desktop/export.json         # 写入文件
ofu export-done -n                               # 包含备注（-n 是 --with-notes 别名）
ofu export-done -d                               # 包含已取消任务（-d 是 --with-dropped 别名）
ofu export-done -D                               # 仅已取消任务
ofu export-done -v                               # 详细模式：defer/due/预估时间
# 导出数据包含：name, status, completedDate/droppedDate, tags[], note(需-n), deferDate/dueDate/estimatedMinutes(需-v)
# JSON 格式中 tags 为数组，文本格式中显示为 #tag1 #tag2

# 消息扫描（iMessage 关键词 → OmniFocus Inbox）
ofu scan-messages                                # 扫描最近 24h，使用配置文件关键词
ofu scan-messages --keywords "快递,取件"          # 指定关键词
ofu scan-messages --hours 12                     # 扫描最近 N 小时
ofu scan-messages --limit 500                    # 查询上限
ofu scan-messages --dry-run                      # 仅显示，不创建任务
# 配置文件：lib/scan-messages-config.json（keywords, hours）
# 去重状态：.scan-state.json
```

### 常用操作示例

```bash
# 查找项目 ID
ofu find-project EZ2ON
# → 游戏 / Games / ... / EZ2ON  [cdfC5wdohxM]

# 查看项目下所有任务
ofu list-tasks cdfC5wdohxM
ofu list-tasks "EZ2ON"

# 给项目创建任务
ofu add-task "EZ2ON" "练 S. T. O. P. [4S]" --note "HD:8 SHD:12" --defer "2026-04-25T19:00" --minutes 10

# 给项目打标签（先用 list-tags 查可用 tag）
ofu tag-project cdfC5wdohxM "感兴趣"
```

### 一次性脚本 → `tmp/`

批量创建任务、数据导入、一次性调整等 **用完就不会再用** 的脚本放 `tmp/`。
文件名带日期前缀：`tmp/2026-04-24_create_ez2on_tasks.js`

### 数据文件 → `tmp/`

爬虫脚本、HTML 原始数据、JSON 中间产物等一律放 `tmp/`。任务已导入 OmniFocus 后可删除。

### 不该做的事

- **不要在根目录创建 .js/.applescript/.py 脚本** — 根目录只保留 `ofu`
- **不要修改 OmniFocus tags 用 JXA** — tags 只能用 AppleScript 操作（JXA API 不支持）
- **不要硬编码项目 ID 在永久脚本中** — 用 `findProject()` 的模糊搜索或让用户传 ID
- **不要用 `$.NSProcessInfo.processInfo.arguments`** — 用 `function run(argv)` 获取参数
- **不要对有真实任务的项目跑 `clear-tasks`** — 它会清空项目下所有任务

## 新增 ofu 命令模板

### JXA 脚本模板 (`lib/<command>.js`)

```javascript
function run(argv) {
    // ofuApp, ofuDoc, findProject, parseArgs, errorExit, success 已由 _shared.js 提供
    var parsed = parseArgs(argv, { note: "string" });
    if (parsed.error) { errorExit(parsed.error); return; }
    // 实现...
}
```

### ofu 入口添加

在 `cmd_config` 函数中加一行：

```bash
command-name)    echo "1:jxa" ;;
```

## JXA 已知陷阱

- tags 属性无法通过 JXA 修改，必须用 AppleScript
- `completed` 属性只读，用 `task.markComplete()` / `task.markIncomplete()` 修改完成状态
- `$.exit()` 不存在，用 `return` 提前退出
- `app.includeStandardAdditions = true` 只在需要 shell 命令时加
- 日期用 `new Date("YYYY-MM-DDT00:00:00")`，注意时区偏移

## Agent skills

### Issue tracker

Issues are tracked as local markdown files under `.scratch/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the default five-label vocabulary (needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout. See `docs/agents/domain.md`.
