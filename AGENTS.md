# AI Agent 跨模型協作與開發規範 (`AGENTS.md`)

> **適用對象**：所有在本專案中進行開發的 AI Coding Agents（包含 Antigravity、Claude、Gemini 等）。  
> **核心原則**：本專案採用「分階段驗收 ＋ 模組邊界鎖定」策略。請在執行任何修改前先閱讀本文件與 `SPEC.md`。

---

## 1. 專案狀態與階段紀律

1. **嚴禁跳階段開發**：請確認目前專案所處的開發階段（Phase 0 ~ Phase 5），一次只實作當前階段範圍內的功能，**切勿一次性生成整個遊戲的假程式碼**。
2. **Phase 0 優先原則**：在 Phase 0（`CharacterSandbox`）尚未獲得使用者視覺驗收確認前，不要急著開發複雜的任務系統或地圖系統。

---

## 2. 已驗收模組鎖定邊界（Module Lock Protocol）

一旦 Phase 0 通過使用者驗收，以下兩個檔案視為**已鎖定基礎設施（Locked Core Modules）**：
* `src/world/LabCharacter.ts`
* `src/world/LabPropFactory.ts`

### 下游開發（Phase 1 ~ Phase 5）協作規則：
* **禁止重寫幾何與骨架**：後續負責開發場景、NPC 站位、對話或任務的 Agent，**嚴禁修改上述兩個檔案內部的 3D 網格建構邏輯、關節軸心（Pivot）或動畫數學公式**，以免破壞已調校好的視覺比例與防穿模姿勢。
* **僅允許透過公開 API 調用**：若需在劇情中改變角色狀態，只能呼叫公開方法（例如：`character.setLabCoat(true)`、`character.equipRightHand(...)`、`character.setCarryingHeavy(true)`、`character.update(dt, speed)`）。
* **新增角色請改設定檔**：若需新增不同性別、髮型、挑染髮色或道具組合的 NPC，請在 `src/data/characterRoster.ts` 中新增資料物件，不要在邏輯層寫死角色外觀。

---

## 3. 程式碼架構強制約束（Guardrails）

1. **嚴格分離 3D 渲染與 DOM UI**：
   * 禁止在 `requestAnimationFrame` 迴圈中查詢或修改 HTML DOM（如 `document.getElementById`）。
   * 3D 世界與 UI 之間的狀態同步必須透過 `src/core/EventBus.ts` 發送事件。
2. **禁止繞過輸入抽象層**：
   * 角色移動與互動系統只能讀取 `InputManager` 輸出的 `InputState`，不得在控制器內直接綁定 `window.addEventListener('keydown', ...)`。
   * 當任何 Modal（對話框、地圖、測驗視窗）開啟時，必須鎖定輸入（`inputLocked = true`）。
3. **資源與效能紀律**：
   * 維持 Zero-Backend 純前端架構，不引入需要後端伺服器的依賴。
   * 所有場景碰撞網格必須以 `COL_` 命名並註冊至 `three-mesh-bvh`。

---

## 4. Antigravity 階段啟動指令範本（供使用者複製貼上）

### 啟動 Phase 0（角色與道具檢視沙盒）
> 「請閱讀 `SPEC.md` 與 `AGENTS.md`。請幫我初始化 Vite + TypeScript + Three.js 專案環境，並實作 **Phase 0：3D 角色與道具沙盒（`CharacterSandbox.ts`）**。畫面需支援滑鼠 360 度軌道旋轉與縮放，右側提供控制面板讓我即時測試：1) 五類身分預設檔（教授、助理、學長姐、大專生、菜鳥）；2) 性別特徵與雙色挑染髮型；3) 穿/脫實驗衣與護目鏡開關；4) 持握微量吸管、紀錄板、培養皿與走跑動畫。」

### 啟動 Phase 1（實驗室白盒與移動控制）
> 「Phase 0 的角色外觀已驗收定案，請遵守 `AGENTS.md` 的模組鎖定規則，不要更動 `LabCharacter.ts` 與 `LabPropFactory.ts` 的內部建模。現在請實作 **Phase 1**：建立實驗室白盒場景（緩衝區、主實驗區、辦公室）、`InputManager`（含手機虛擬搖桿）、`PlayerController` 與 `CameraRig`。」
