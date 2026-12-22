# Atlas Portfolio

[English README](README.md)

Atlas Portfolio 是一个浏览器本地运行的多币种投资组合账本。它记录人民币入金、换汇、美元证券交易、股息和费用，并计算持仓成本、已实现损益、人民币组合价值、XIRR、美元 TWR，以及在具备调整后收盘价时与 IVV、QQQ 的回报比较。

应用没有账户或云端账本；每个浏览器来源（协议、域名、端口）各自保存数据。公开站点位于 [GitHub Pages 上的 Atlas Portfolio](https://xue-bowen.github.io/atlas-portfolio/)。首次打开显示匿名演示账本，开始记录前请点击 **从空白个人账本开始**（Start with an empty personal ledger）。

源码仓库已公开：https://github.com/xue-bowen/atlas-portfolio 。

## 功能

- 人民币与美元入金和出金、人民币兑美元与美元兑人民币换汇、美元证券买卖、现金股息与股息再投资、美元/港币/人民币税后利息、美元费用、支付返现直接到股，以及手工录入的拆股或并股。
- 以移动平均美元成本计算持仓，以及已实现美元损益、人民币/美元/港币现金余额，并根据已保存的证券资料估值。
- 收益摘要：人民币净资产、净投入、人民币累计损益、人民币年化 XIRR（ACTUAL/365），以及美元时间加权收益（TWR）。
- **历史组合收益**（Historical portfolio performance） 中的增长折线图会在账本和证券资料就绪后自动计算，展示人民币组合价值与美元 TWR；在具备调整后收盘价时也会画出 IVV、QQQ 对比线。**重新计算**（Recalculate） 可重新计算。最近一次结果会留在浏览器中，刷新后图还在；账本若已改动，会显示 **已过期**（Stale） 并在后台更新。部分日期无法估值时，会先画出可用的最长区间并标注 **部分历史**（Partial history），问题按类型和证券合并提示，而不是按日期逐条列出。
- **美元现金流水**（USD cash transaction history） 与 **个人账本**（Personal ledger） 默认最新的在最上面，每次显示 20 条，提供 **再显示 20 条**（Show 20 more）、**显示全部**（Show all）、**收起**（Show fewer），以及 **月份**（Month） 筛选。美元流水余额仍按时间顺序计算。
- 新增、编辑、删除或完整导入都会按日期重新排序，并在保存前校验整条时间线。同一天的事件保持原有顺序。
- 美国股票和 ETF 期权（认购和认沽，买方和卖方）：买入/卖出开仓与平仓、到期作废、行权和被指派；未平仓期权表显示标记价、未实现盈亏、距到期天数，以及有备兑 / 现金担保 / 裸卖标签。详见[期权说明](docs/OPTIONS.md)（英文）。
- 备份与合并工具见下文。

## 界面语言

界面支持简体中文和英文。首次打开时，浏览器语言为中文（含 zh-TW、zh-HK）会显示简体中文，其他情况显示英文。桌面端在左侧边栏底部、手机端在 **更多** 菜单和 **设置** 中可用 **中文 / English** 切换。选择只保存在当前浏览器中，不会改变账本、证券资料或 JSON 备份；已经保存的备注等数据保持录入时的原文。下文在首次提到界面按钮时附上英文名称。详见[界面语言说明](docs/I18N.md)。

## 公开站点

公开站点是 https://xue-bowen.github.io/atlas-portfolio/ ，不需要登录。账本仍然只存在该浏览器来源中。

另外还有一个单独的 [ChatGPT Sites 私有试用版](https://atlas-portfolio.schneider200con.chatgpt.site/)，需要有权限的 ChatGPT 账号登录。该托管不会把账本存到云端。

GitHub Pages 只会在手动触发工作流后更新；向仓库推送代码不会自动发布。改动合并到 `main` 后，线上站点会保持上一版构建，直到有人再次运行该工作流。

## 隐私与本地存储

Atlas 没有应用内登录、云端账本或分析服务。计算在浏览器中完成。

- 交易记录保存在 IndexedDB。
- 证券资料和一次性迁移标记使用 localStorage。
- 行情缓存使用单独的 IndexedDB 数据库。
- 最近一次历史收益计算结果会留在 localStorage 中，以便刷新后重新显示图表。它不包含在 JSON 备份里，也不会被发送到服务器。

清除站点数据、使用隐私浏览窗口、更换浏览器或设备，或切换来源，都不会自动迁移账本。若要在另一个来源继续使用，需要自己导出并导入 JSON 备份。在默认的 `xue-bowen.github.io` 域名下，同一主机上的其他 Pages 项目会共享同一个浏览器来源，因此也会共享同一份存储。

[隐私与网络请求说明](docs/PRIVACY.md)列出了存储位置、第三方行情服务，以及当前持仓使用的 Elbstream 标志图片请求。

## 数据来源

行情优先使用本地缓存，其次在已配置中转时尝试 Yahoo Finance，最后回退东方财富。估值汇率来自 Frankfurter（`api.frankfurter.dev`）。持仓标志来自 Elbstream（`api.elbstream.com`）；缺少标志时显示代码字母徽章。

IVV 与 QQQ 比较使用**分红及拆股调整后收盘价**，优先使用本地已有的完整调整数据，其次尝试配置的 Yahoo Finance，最后使用东方财富前复权日线；起止值保持同一来源。缺少调整值时显示不可用，不以未复权价格代替。

本地 `npm run dev` 已启用 Yahoo Finance 日线请求桥，失败时回退东方财富和现有缓存。静态站可通过构建变量 `VITE_YAHOO_BRIDGE_URL` 使用已部署的 Cloudflare 中转。公开 Pages 构建已配置为 `https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/yahoo-chart`。未配置中转或 Yahoo 请求失败时，仍可使用东方财富自动行情与基准，以及已有缓存。

投资组合中的美元 ETF 可打开 **ETF 成分股** 页，查看完整成分、费率、数据日期以及行业或国家/地区权重。该页请求同一本地桥或已配置 Worker 上的 `/api/etf-holdings`。桥接会先读取 Vanguard 基金（含债券 ETF）的 JSON，再读取其他主要美国 ETF 发行商的公开持仓文件。托管站点要加载这些成分股，需要先重新部署 Worker。

行情和汇率仅供参考；缺少所需数据时，应用会显示不可计算，而不是填入零。CSV 解析、存储与历史估值接入已完成，但浏览器行情导入界面仍暂缓。详见[行情 CSV 说明](docs/MARKET_PRICE_CSV.md)、[收益口径](docs/PERFORMANCE_METRICS.md)和[Yahoo 接入说明](docs/YAHOO_FINANCE.md)。

## 备份与恢复

在 **设置 → 本地备份**（Settings → Local backup） 中：

- **导出 JSON 备份**（Export JSON backup） 会下载本地交易记录和证券资料，不包含行情缓存或已保存的图表结果。
- **导入 JSON 备份**（Import JSON backup） 会完整替换当前账本与证券资料。
- **合并交易**（Merge transactions） 可预览并合并 Atlas JSON 备份、原始事件数组或[通用 CSV](docs/CSV_IMPORT.md)。相同 ID 的同一事件会跳过，冲突或无效时间线会被拒绝。合并文件中的证券资料不会被合并。

大量补录前请先导出备份。仓库只能包含源码、匿名示例和文档；请勿提交真实交易、账户号码、券商报表、API 密钥或个人备份。

## 本地运行

需要 Node.js 20.19+ 或 22.12+、npm，以及现代浏览器。

```bash
git clone https://github.com/xue-bowen/atlas-portfolio.git
cd atlas-portfolio/web
npm ci
npm run dev
```

打开终端显示的本地地址。

## 测试

在 `web` 目录下：

- `npm test` 运行 Vitest 测试（计算、导入、列表分页和历史收益）。
- `npm run lint` 检查 Web 应用和 Yahoo Worker 的代码。
- `npm run build` 生成静态站点。
- `npm run build:pages` 生成同样的站点，并使用 GitHub Pages 所需的 `/atlas-portfolio/` 路径前缀。

`npm test`、`npm run lint` 以及两个构建命令也会覆盖 Worker 的测试、检查和 TypeScript 校验，无需再单独安装一份依赖。

## 部署

GitHub Pages 由需手动触发的工作流 **Deploy Atlas Portfolio to GitHub Pages**（`.github/workflows/pages.yml`）发布。推送代码不会部署。该工作流只从 `main` 运行：在 `web` 中安装依赖，执行 `npm test` 和 `npm run lint`，再用 `npm run build:pages` 构建；若已配置仓库 Actions 变量 `VITE_YAHOO_BRIDGE_URL`，构建时会注入该地址。

之后若要发布更新，在 **Actions → Deploy Atlas Portfolio to GitHub Pages** 中从 `main` 运行该工作流，并确认部署地址。托管步骤和可选的 Cloudflare Worker 说明见[部署文档](docs/DEPLOYMENT.md)。

Yahoo Worker 位于 `workers/yahoo-chart`，公开地址为 `https://atlas-yahoo-chart.atlas-portfolio.workers.dev/api/yahoo-chart`。它不是 Yahoo 登录或 API 密钥，只会转发经过校验的证券代码以获取日线历史。来源限制和验证状态见[接入说明](docs/YAHOO_FINANCE.md)。

## 限制

- 本项目按非商业原型继续开发。样例验证不代表所有持仓和历史范围均已覆盖。
- 成本法为移动平均美元成本，尚未实现 FIFO 或指定批次。
- 干净的美股拆股和并股可以根据 Yahoo 数据自动记入，每个持仓最多每 180 天一次；已取回的价格若按拆股比例跳变，会提前检查。不确定的情况会等你确认。手动表单仍在“高级”中。其他公司行动暂不支持。
- 回报比较基准目前只有 IVV 和 QQQ。
- 浏览器行情 CSV 导入界面仍暂缓。
- Yahoo 可用性可能因网络而异。部署说明中，托管站点上的实际 Yahoo 验收仍待完成。
- 第三方行情、汇率和外部网站内容不属于本项目许可证授权范围。

## 文档

- [隐私与本地数据](docs/PRIVACY.md)
- [部署说明](docs/DEPLOYMENT.md)
- [Yahoo Finance 接入](docs/YAHOO_FINANCE.md)
- [收益口径](docs/PERFORMANCE_METRICS.md)
- [通用 CSV 交易导入](docs/CSV_IMPORT.md)
- [行情 CSV 说明](docs/MARKET_PRICE_CSV.md)
- [拆股说明](docs/STOCK_SPLITS.md)
- [发布检查](docs/RELEASE_CHECK.md)
- [项目状态](docs/PROJECT_STATUS.md)
- [开发方案](docs/DEVELOPMENT_PLAN.md)

## 许可证

项目源码采用 [MIT License](LICENSE)。自托管的 Inter 字体（`web/src/fonts/`）单独采用 [SIL Open Font License](web/src/fonts/OFL.txt)，不属于 MIT 授权。第三方行情、汇率和外部网站内容也不属于上述许可证的授权范围。
