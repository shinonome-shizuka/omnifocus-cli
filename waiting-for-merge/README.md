# ofu — OmniFocus CLI Utility

通过命令行操作 OmniFocus 的轻量工具，适合 AI agent 调用和批量操作。

## 安装

```bash
git clone <repo-url> OmniFocus-helper
cd OmniFocus-helper
chmod +x ofu
```

首次运行时 macOS 会请求自动化权限，允许即可。

## 使用

```bash
./ofu <command> [args...]
```

### 查询

```bash
ofu list-projects                          # 列出所有项目
ofu list-tags                              # 列出所有标签
ofu find-project <关键词>                   # 模糊搜索项目
ofu find-task <关键词>                      # 全局搜索任务
ofu list-tasks <项目名或ID>                 # 列出项目任务
ofu list-inbox                             # 列出收件箱任务
```

### 创建

```bash
ofu add-task "任务名"                       # 创建到收件箱
ofu add-task "项目名" "任务名"              # 创建到指定项目
    --note "备注" --defer 2026-05-01 --due 2026-05-15 --minutes 30
```

### 状态

```bash
ofu complete-task "任务名"                  # 标记完成
ofu uncomplete-task "任务名"                # 标记未完成
```

### 修改

```bash
ofu update-task "任务名"                    # 修改任务属性
    --note "新备注"                         # 替换备注
    --append-note "追加内容"                # 追加备注
    --defer 2026-05-01 --due 2026-05-15     # 修改日期
    --minutes 30                           # 修改预估时间
```

### 删除

```bash
ofu delete-task "任务名"                    # 删除单个任务
ofu clear-tasks <项目名或ID>                # 清空项目所有任务（危险）
```

### 标签

```bash
ofu tag-project "项目名" "标签名"           # 给项目添加已有标签
```

### 导出

```bash
ofu export-done                             # 导出所有已完成任务（文本）
ofu export-done --from 2026-05-01           # 指定起始日期
ofu export-done --from 2026-05-01 --to 2026-05-20  # 日期范围
ofu export-done -p "项目名"                 # 仅导出指定项目
ofu export-done -F json                     # JSON 格式输出
ofu export-done -o ~/Desktop/export.json    # 写入文件（默认 ~/Desktop/ofu-export.*）
ofu export-done -n                          # 包含任务备注
ofu export-done -d                          # 包含已取消任务
ofu export-done -D                          # 仅已取消任务
ofu export-done -v                          # 详细模式（defer/due/预估时间）
```

导出数据包含：任务名、状态（completed/dropped）、完成/取消日期、tags、备注（`-n`）、详细元数据（`-v`）。

### 消息扫描

```bash
ofu scan-messages                           # 扫描 iMessage 关键词，匹配消息创建 Inbox 任务
ofu scan-messages --keywords "快递,取件"     # 指定关键词（逗号分隔）
ofu scan-messages --hours 12                # 扫描最近 N 小时（默认 24）
ofu scan-messages --limit 500               # 查询消息数量上限
ofu scan-messages --dry-run                 # 仅显示匹配结果，不创建任务
```

关键词可通过 `--keywords` 参数指定，也可配置在 `lib/scan-messages-config.json`。已处理的消息会自动去重。

### 任务定位方式

所有任务命令支持统一的定位方式：

```bash
ofu complete-task "任务名"                  # 全局模糊搜索
ofu complete-task "项目名" "任务名"          # 项目内搜索
ofu complete-task "项目名" "父任务/子任务"    # 嵌套路径
ofu complete-task --id abc123XYZ            # 精确 ID
ofu complete-task --id omnifocus:///task/abc123XYZ  # URI
```

匹配多条结果时会列出路径并报错，需要指定项目名消歧。

## 项目结构

```
ofu                  # CLI 入口（bash 分发器）
lib/
  _shared.js         # 共享 JXA helpers（findProject, parseArgs, resolveTaskLocator 等）
  *.js               # JXA 子命令
  *.applescript      # AppleScript 子命令（标签操作）
test/
  test-shared.js     # _shared.js 的单元测试（node）
```

## 运行测试

```bash
node test/test-shared.js
```

## 技术栈

- **Bash 3.2** — macOS 自带，CLI 分发器
- **JXA** (JavaScript for Automation) — OmniFocus 操作
- **AppleScript** — 标签操作（JXA 不支持）
- **Node.js** — 仅用于运行单元测试

## License

MIT
