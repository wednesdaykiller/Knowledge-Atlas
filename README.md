# Knowledge Atlas · 知识星图 V1.1

本地个人知识管理与 Python 课程实践项目。基于 V1.0 的 Python 标准库 HTTP 服务、JSON 存储和 SVG 交互继续开发。内置 14 个学科、65 个知识点、100 条有向关系。首次运行从 `example.json` 创建独立的 `data.json`，不会把示例掌握度当成真实学习记录。

![全局知识星图](screenshots/01-global.png)

## 在 macOS 上启动

1. 解压项目到可写文件夹，在 VS Code 中打开含 `app.py` 的 `Knowledge_Atlas` 文件夹，选择“终端 → 新建终端”。也可在终端输入 `cd `，把该文件夹拖入终端后按回车。
2. 执行以下命令。实测环境为 macOS ARM64、Python 3.12.7。日常运行无需 pip、Node.js、API 密钥或联网。

   ```bash
   python3 --version
   python3 app.py
   ```

3. 浏览器会打开 [本机星图](http://127.0.0.1:8765/)。若未打开，手动访问终端打印的地址。不要直接双击 index.html。服务运行时保持终端开启，按 Ctrl+C 停止。
4. 如果端口被占用，使用 `python3 app.py --port 8766`。添加 `--no-browser` 可禁止自动打开网页。若要单独演示，使用 `python3 app.py --data classroom.json`。请勿让两个服务进程同时写入同一个数据文件。

## 课堂演示（约三分钟）

1. 在全局图拖动 Python 节点，滚轮缩放、拖动空白处平移。右下角适应画布可重新取景，已保存的节点坐标不变。点击左栏学科查看对应子集，点击“知识星图”回到全局。
2. 按 ⌘ K 或 Ctrl K 搜索“测试集调参”，选择“机器学习”。查看定义、笔记及有向关系。箭头从当前节点视角表示方向。将掌握程度改为“学习中”，点击“1 跳”查看当前节点和九个邻居，再试“2 跳”。详情下方按共同邻居数推荐最多三个尚未直接连接的节点。
3. 新建“验证集”，学科填“机器学习”。在详情里选择“添加关系”，建立“验证集 → 用于 → 交叉验证”。铅笔可修改端点和标签，叉号可删除关系。删除节点同时移除其关联边。
4. 导入 `demo.ipynb`，选择“Python 程序设计”。预览后确认，搜索“IPO 程序设计方法”，切到一跳图。文件根节点和四个标题共新增五个知识点。再导入 `evaluation.md`，检查“留一被试法 → 提及 → 跨被试泛化”。包含手动修改时，全局数量会与纯示例测试不同。
5. 进入“统计分析”查看学科分布、连通分量和学习状态。点击“导出”下载完整 JSON，最后刷新验证持久化。恢复 JSON 前先确认文件内容，恢复会替换当前整库。

## 数据与导入规则

- 只监听 127.0.0.1。静态文件采用白名单。浏览器提交当前版本摘要，服务在锁内检查并执行写入。其他标签页已提交时，先复制未保存文本，再刷新并重试。本机文件为明文，应用没有账号、加密、同步或多人协作机制。不要将服务暴露给公网。
- 默认数据文件为项目目录下的 `data.json`。写入使用同目录临时文件、刷盘和原子替换。每次内容变化保留上一版 `data.bak.json`。恢复 JSON 时另外保存 `data.before-import.json`，下次恢复会更新这份备份。使用 --data 时，备份随文件名变化。备份不能代替独立离线副本。
- 恢复旧版数据可以在界面导入 V1.0 的 nodes/edges JSON，缺失的定义与掌握度会补默认值。只保留本项目支持的字段。数据损坏时应用会停止读取。先关闭服务，另存损坏文件，再将可用备份复制为 data.json 并重启。请勿把含个人笔记的 data 文件、备份或导出文件公开提交。
- 文件使用 UTF-8。Markdown 支持 # 到 ###### 标题和 [[概念]]、[[概念|显示名]]，围栏代码保存在笔记里，不从中抽取标题或双链。Notebook 只读取 Markdown 单元，忽略代码和输出。文件名去扩展名后作为根节点，正文按段合并到同学科同名节点。双链优先使用本学科节点，其次匹配全库唯一同名节点，否则在本学科创建。标题同名合并可能丢失章节区分，导入前宜检查预览。
- 导入不执行代码、不渲染笔记 HTML。解析采用规则，未实现任意自然语言推理、完整 Markdown 方言或 PDF/OCR。学科从节点字段生成，内置颜色固定，自定义学科自动配色。缩放、平移、显示设置只在当前页面有效。
- 导入文件上限 15 MiB，HTTP 请求上限 16 MiB，保存数据上限 12 MiB。最多 3000 节点、15000 条边。名称、学科、定义、笔记、关系标签上限分别为 100、60、2000、50000、80 字符。以上为校验阈值，未做极限负载测试。较大图建议筛选学科或局部浏览。
- 关系按起点、终点、标签三项去重。连通分量、节点度和局部跳数忽略方向，重复邻居只计一次。图中连线悬停显示名称与关系，重叠边可在详情分别管理。推荐只衡量共同邻居，不能证明因果或先修关系。

## 可选本机模型

默认关闭。仅当本机已有 Ollama 服务和已安装的本地模型时，使用 `python3 app.py --model 模型名称`（把“模型名称”换成本机实际名称）。打开编辑窗口并点击“用本机模型起草定义”，确认后仅将当前笔记（最多 8000 字符）和提示词发送到本机 127.0.0.1:11434/api/generate。检查 Ollama 配置，勿选云端模型。结果可拒绝或采用，点击保存才写入。未安装时保持默认启动即可。此接口只做了模拟响应测试。

## 代码与复测

| 文件 | 职责 |
| --- | --- |
| app.py | HTTP 路由、版本冲突检查、保存和备份 |
| graph.py | 图校验、编辑、广度优先遍历、导入 |
| local_model.py | 可选 Ollama 接口 |
| index.html、atlas.css、atlas.js | 页面结构、样式、SVG 图谱与交互 |
| example.json、demo.ipynb、evaluation.md | 示例图谱和两种导入文件 |
| test_atlas.py、browser_test.cjs | Python 回归测试和可选浏览器测试 |
| TEST_RESULTS.txt、DEVELOPMENT.md、screenshots/ | 运行证据、开发记录、真实截图 |

在项目目录中执行 `python3 -B -m unittest -v`。只使用标准库，会开临时回环端口并使用临时文件。可选界面复测需要 Node.js、Playwright 和本机 Google Chrome。若尚无 Playwright，可在独立测试目录执行 `npm install playwright`，再设置 NODE_PATH 指向该目录的 node_modules，或直接在项目中安装开发依赖。

```bash
node browser_test.cjs
# 仅在要重新生成并覆盖六张截图时运行下一行
ATLAS_CAPTURE=1 node browser_test.cjs
```

## 来源与声明

本次在用户提供的 V1.0 源码及演示笔记上使用 OpenAI Codex 辅助开发。V1.0 README 记录曾使用 ChatGPT。本版参考 [Obsidian 图谱视图](https://obsidian.md/help/plugins/graph) 的浏览方式，自行实现界面与数据逻辑。技术资料见 [Python HTTP 服务](https://docs.python.org/3.12/library/http.server.html)、[Python JSON](https://docs.python.org/3.12/library/json.html)、[Jupyter 文件格式](https://nbformat.readthedocs.io/en/latest/format_description.html)、[MDN 指针捕获](https://developer.mozilla.org/en-US/docs/Web/API/Element/setPointerCapture)、[Ollama 生成接口](https://docs.ollama.com/api/generate)。
