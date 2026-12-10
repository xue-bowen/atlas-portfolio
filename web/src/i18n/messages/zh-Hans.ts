import type { Messages } from "./en";
import { optionsZhHans } from "./options.zh-Hans";

/** Simplified Chinese. Typed against the English source: same keys, same `{placeholders}`. */
export const zhHans: Messages = {
  app: {
    name: "Atlas Portfolio",
    loadingLedger: "正在加载本地账本…",
  },
  nav: {
    primary: "主导航",
    mobile: "移动端导航",
    dashboard: "总览",
    portfolio: "投资组合",
    transactions: "交易",
    cash: "现金",
    performance: "收益",
    marketData: "行情数据",
    settings: "设置",
    more: "更多",
    addTransaction: "添加交易",
  },
  language: {
    heading: "Language / 语言",
    description: "选择界面语言。该设置只保存在当前浏览器中，不会改变账本或备份。",
  },
  recovery: {
    title: "本地账本需要恢复",
    notReplaced: "浏览器中现有的数据没有被替换。",
    restoreBackup: "恢复有效的 Atlas JSON 备份",
  },
  options: optionsZhHans,
};
