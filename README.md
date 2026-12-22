# WORD RACE

*Find words. Get points. Beat the clock.*

英文單字競速遊戲（Boggle / Word Hunt 類型）。在字母棋盤上連接相鄰字母拼出英文單字，任何符合連線規則且在字庫內的單字都算分，沒有固定答案。

- 25 萬個英文詞形（SCOWL），完全在本機驗證，離線可玩
- 3×3 到 12×12（含長方形）智慧生成棋盤，Web Worker 背景搜尋全部答案
- 同裝置雙人（Same Board Race / Turn Battle / Quick Duel）、對戰電腦（五種難度 + 自訂）、Practice
- 完整賽後分析、路徑回放、單字意思、發音、單字本、棋盤編輯器、自訂字庫、9 種主題

技術細節（字庫、生成演算法、電腦、測試、效能、限制）請見 [docs/TECHNICAL.md](docs/TECHNICAL.md)。

---

## 1. 安裝與啟動

需要 Node.js 20 以上。

```powershell
npm install
```

```powershell
npm run dev
```

開啟 http://localhost:5173（或終端機顯示的網址）。

| 指令 | 用途 |
|---|---|
| `npm run dev` | 開發伺服器 |
| `npm run build` | 型別檢查 + 正式版建置到 `dist/` |
| `npm run preview` | 預覽正式版（含 PWA / 離線快取） |
| `npm test` | 執行單元測試（vitest） |
| `npm run bench` | 棋盤生成與搜尋效能測試，可加參數：`npm run bench -- 6,8,10,12 balanced,rich` |
| `npm run build:dict` | 從 `scripts/scowl/final` 重新建置字庫檔 |

`dist/` 是純靜態檔案（`base: './'`），可放到任何靜態主機或直接用 `npm run preview` 開啟。

## 2. 資料夾結構

```text
word-race/
  public/
    dictionaries/     words-v1.txt（字庫）、defs-v1.json（意思）、meta-v1.json、授權檔
    assets/           icon.svg
    manifest.webmanifest, sw.js   PWA
  scripts/
    build-dictionary.mjs   字庫建置與清理
    bench.ts               效能測試
    scowl/                 SCOWL 原始字表（含 Copyright）
  src/
    game/          與 UI 無關的遊戲引擎
      config.ts      GameConfig、預設規則、電腦難度、設定檢查
      board.ts       棋盤、相鄰規則、路徑驗證、Board Code 編碼
      trie.ts        字典 Trie（typed arrays）
      dictionary.ts  字庫解析、字庫模式、自訂字庫（Lexicon）
      solver.ts      DFS 棋盤搜尋（可分段、可取消、有預算）
      generator.ts   智慧棋盤生成
      scoring.ts     所有計分模式、特殊方塊、連擊
      engine.ts      提交單字（所有檢查與錯誤訊息）
      match.ts       回合、重複單字規則、勝負判定
      computer.ts    電腦對手
      hints.ts       漸進式提示
      rulesText.ts   規則中心文字
      rng.ts         可重現的亂數
    workers/engine.worker.ts   背景生成 + 搜尋
    services/      engine（Worker 用戶端）、storage、audio、TTS
    state/         Zustand：app（設定/統計/單字本）、game（對戰）、ui、progress（成就）
    components/    BoardView（棋盤與操作）、共用 UI
    screens/       主選單、設定頁、遊戲畫面、規則中心、統計、棋盤、字庫
    settings/      規則編輯器、外觀設定
    results/       賽後分析
    learning/      單字說明、單字本、複習
    tutorials/     互動教學
    themes/        主題
    tests/         單元測試
  docs/TECHNICAL.md
```

## 3. 功能清單

**模式**：Play with a Friend（Same Board Race、Turn Battle、Quick Duel）、Play vs Computer（Buddy / Sunny / Hunter / Ace / Legend / Custom Computer）、Practice（無時間限制、無限提示）。

**規則預設**：Classic Race、Speed Race、Big Board、Long Word Challenge、Arcade Race、Learning Race、Custom Game；任何規則都可另存為自己的預設（Save These Rules）。

**棋盤**：3×3–12×12 與自訂長方形；Balanced / Easy / Long Word / Word Rich / Challenge / Random 六種類型；Board Seed 與 Board Code；八方向或四方向、Wraparound、可重複使用方塊（有上限）；QU、Wild、Locked 方塊。

**計分**：Classic、Race、Letter、One Word One Point、Custom（每長度分數、每字母分數、長字獎勵）；All Words Count / Unique Words Only / Extra Points for Unique Words；連擊；錯字、重複字、提示扣分；Bonus Words 加分；特殊方塊 2×L、3×L、2×W、3×W、Gold、Time。

**回合**：Single Round、Best of 3/5、Total Score、First to a Score、Most Words、Longest Word、Custom Goal；平手決勝（More Words / Longest Word / Best Word / Extra Round / Keep the Tie）。

**時間**：15 秒到 15 分鐘、無限、自訂；3-2-1-GO；30 秒與 10 秒提醒、最後 5 秒倒數；暫停次數上限；查看規則時雙方（含電腦）一起暫停；交接畫面不計時。

**操作**：滑鼠拖曳、觸控滑動、點擊模式、鍵盤（方向鍵 / Space / Enter / Backspace / Escape）、Type a Word；往回移一格可取消字母；快速滑動有插值不漏格；Pointer Capture 防止離開棋盤出錯。

**學習**：單字詞性、意思、例句、預估程度（Estimated Level）、美式 / 英式發音、提示（6 級，固定同一目標字）、單字本（收藏、分類、搜尋、CSV / TXT 匯出、單字卡複習）。

**賽後**：勝負、完成比例（You found 42 of 386 words）、雙方比較表、Your / Opponent / Both / Missed / All / Best Words 分頁、搜尋與篩選、虛擬清單、路徑動畫回放與 Show Another Way、Play Again / Same Board / New Board / Save Board / Copy Board Code。看過答案後重玩同一棋盤會標記為 Replay，不列入正式紀錄。

**其他**：存檔與恢復（重新整理不會重生棋盤、重設時間或重複得分）、Saved Games、存檔匯出 / 匯入、統計（依棋盤大小 / 時間 / 規則分類）、12 個成就、9 種主題與細部外觀、無障礙（大字、高對比、色盲模式、減少動畫、易讀字型、螢幕閱讀器提示）、程式生成音效與音樂、PWA。

## 4. 自訂設定怎麼用

- **對戰規則**：在 Play with a Friend / Play vs Computer 設定頁選 Game Type，再用下方 Quick Rules 或 All Rules 調整。右側 This Game 會即時顯示最後生效的規則；互相衝突的設定會自動修正並顯示提示。按 **Save These Rules** 存成自己的預設。
- **遊戲中**：右上角 ⚙ 可調整不影響公平的設定（音效、外觀、線條粗細）；❓ How to Play 隨時可看本場實際規則。
- **全域設定**：主選單 → Settings（主題、外觀、無障礙、音效、操作方式、學習選項）。

## 5. 自訂棋盤

主選單 → **My Boards** → **+ New Board**。

1. 設定寬高，點一格後直接打字（Q 會變 QU，`*` = Wild，`#` = Locked），方向鍵移動。
2. 上方工具可放特殊方塊；Undo / Redo / Fill Empty Squares / Clear / Reset。
3. **Paste Letters** 可貼上整個字母矩陣（空白或不空白皆可），會自動判斷列數與欄數並檢查每列長度。
4. **Check Board** 顯示總字數、常見字、長字、最長字、可能總分、沒用到的格子，**Show All Words** 列出全部答案。
5. Save / Rename / Duplicate / Delete / Export（JSON）/ Import / Copy Board Code。
6. 在棋盤清單按 **Play** 即可用這張棋盤開始遊戲。

Board Code 有兩種：`WR1-G1-D1-<seed>-<hash>`（種子碼，需要同版本的生成器與字庫）以及 `WRB1:WxH:...`（完整棋盤資料，永遠可重建）。

## 6. 自訂字庫

主選單 → **Word Lists** → **+ New List**（或使用內建的主題清單）。可手動輸入、批次貼上，或匯入 TXT / CSV / JSON。

在遊戲設定 → All Rules → Words → **Custom Words** 選擇清單與用法：

| 用法 | 說明 |
|---|---|
| Bonus Words（建議） | 完整字庫照常有效，找到清單內的字另外加分 |
| Add to All Words | 把清單的字加入完整字庫 |
| Only My Words | 只接受清單內的字（清單太小時會提示 *This word list is small.*） |
| Practice My Words | 生成棋盤時盡量植入清單內的字 |
