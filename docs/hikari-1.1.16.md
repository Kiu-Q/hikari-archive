# Hikari 1.1.16 本機交付紀錄

2026 年 12 月 14 日，macOS arm64。安裝位置為 /Applications/Hikari.app，原版保留在 out/Hikari-1.1.15-backup.app。兩版均為本機 ad hoc 簽署。若 macOS 重新要求螢幕錄製、輸入監控或輔助使用權限，請在系統設定核對 Hikari。

## 原始碼和建置

本次使用 out/hikari-1.1.15-source 作基準，其封裝 app.asar 和原來已安裝的版本逐位元組相同。保留根目錄的 hermes-migration 分支和舊版來源。新版完整桌面專案位於 out/hikari-1.1.16-source，屬 Git 忽略的建置目錄。交接包的語音設定、解析器、Telegram 原型及測試已合併至此版本。請勿直接用根目錄 1.0.0 重新打包。

在新版目錄執行以下指令可重測和建置。最後一項會重新產生本機套件。

```sh
node --test test/*.test.js
env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron test/native.smoke.mjs
env -u ELECTRON_RUN_AS_NODE node_modules/.bin/electron test/core.smoke.mjs
npm run make:dmg
```

## 渠道

- 桌面 VRM 預設 oMLX Qwen4 與 Style-Bert-VITS2，這部 Mac 的語音別名是 HikariTTS0。可保留手動 oMLX、Codex、Hermes 及自訂語音。舊版明確選擇 Codex 或 Hermes 的使用者沿用原選擇。Codex 未手選模型時依帳戶 model/list 的預設值，避免 CLI 全域模型與帳戶不相容。
- Telegram 使用 Codex 和本機 Fish Drama 3（HikariTTS2）。進入連線設定的 Telegram 私聊，填寫本人數字 ID、專用 Bot Token，勾選私人回覆並儲存，完整退出後重開才啟用。只可使用沒有其他輪詢服務的 Bot。程式先查 webhook，收到衝突會停止。密鑰經 Electron safeStorage 加密。設定前不輪詢。啟用後會處理待收私聊，對話、照片、人物及共用記憶會交給 ChatGPT。沒有自動附加桌面截圖或 AX 原文。明確 /agent 命令可交給 Hermes。
- 兩個渠道沿用同一個 Electron renderer、對話佇列、人格、本機儲存及記憶壓縮。背景登入時保留隱藏的核心視窗，喚醒時才初始化 VRM。關閉視窗可隱藏桌面，從 Dock 重開。完整退出請用 Cmd+Q。感知沿用原有開關。登入項為 ~/Library/LaunchAgents/local.hikari.core.plist，沒有 KeepAlive。
- 主動聯絡另行勾選，採原有 90 秒閒置門檻，新增每小時最多一次嘗試，送出前覆核。使用者來訊不受此限制。每輪 1–5 段文字加一則 OGG/Opus。只接受本人私聊文字及最多 6 MiB JPEG 相片。明確暫時失敗會重試當前段。連線逾時且無法判定是否送達時不重發，可能漏送，不能保證網絡中斷下每則恰好送達一次。

## 驗證

- 根目錄基線 356 通過、6 略過。新版 Node 測試 149 通過、6 略過、0 失敗。Electron 原生感知測試 30 通過，涵蓋 Node 無法載入的 5 項測試；另 1 項是略過提示。二者部分重疊。
- 已實測 ChatGPT 和 Qwen4 以虛構內容雙向接續、兩個本機 TTS、WAV 轉 Opus、隔離啟動、顯示及隱藏、單一實例、簽章、DMG 校驗和安裝版本。測試紀錄見新版 out/regress.log、out/native.log、out/final-smoke.log、out/release.log。
- Telegram 使用模擬傳輸，沒有讀取真實更新或外發訊息。未驗證手機收聽、Fish 表情及標籤聽感、真實來訊拿手機姿勢、實際重新登入或現有 macOS 權限是否沿用。未找到標為 Qwen 04–06 的獨立測試，已核對本機對話評估及感知測試。

## 回復

先完整退出 Hikari，將 /Applications/Hikari.app 移到其他位置，將原版備份複製回 /Applications 並命名為 Hikari.app。若要保留舊版，先把 1.1.16 DMG 移出 out/make，並卸載 local.hikari.core 登入項，避免舊版收到背景啟動參數。保留 Application Support/Hikari 內的原有記憶與設定。
