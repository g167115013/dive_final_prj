# 3D 微生物實驗室探索網頁遊戲 — 開發啟動包

本資料夾包含專案的完整技術規格與跨 AI 模型協作規範，專為在 **Windows + Antigravity** 環境進行分階段 Vibe Coding 設計。

## 檔案說明

* **`SPEC.md`**：完整技術規格書，定義系統架構、五類實驗室角色（教授、助理、學長姐、大專生、菜鳥）、雙色挑染髮型、雙層實驗衣權限機制、實驗器材道具庫，以及 Phase 0 ~ Phase 5 開發路線圖。
* **`AGENTS.md`**：給 Antigravity / Claude / Gemini 讀取的協作邊界規則，確保在 Phase 0 驗收通過角色外觀後，後續開發不會意外改壞已定案的 3D 模型。

## 快速開始步驟

1. 將本資料夾解壓縮至你的本機工作目錄（例如 `D:\Projects\microbio-lab-game\`）。
2. 使用 **Antigravity** 開啟該資料夾。
3. 直接將 `AGENTS.md` 第 4 節中的 **「啟動 Phase 0」** 指令貼給 Agent，請它初始化專案並啟動 `npm run dev` 預覽 3D 角色沙盒。
4. 在瀏覽器中微調並確認所有角色造型與穿脫實驗衣效果無誤後，再依序推進至 Phase 1 ~ Phase 5。
