# WORD RACE — 技術文件

## 1. 字庫

### 來源與授權

| 用途 | 來源 | 版本 | 授權 |
|---|---|---|---|
| 有效單字（主要字庫） | SCOWL（Spell Checker Oriented Word Lists），Kevin Atkinson | 2020.12.07，size 10–80 的 english / american / british 字表 | SCOWL 授權（MIT-like，允許使用、修改、散布，需保留版權聲明）→ `public/dictionaries/SCOWL-Copyright.txt` |
| 單字意思、例句、詞性、詞形標記 | Princeton WordNet 3.x（npm `wordnet-db`） | 3.1 資料 | WordNet License（BSD-like）→ `public/dictionaries/WordNet-LICENSE.txt` |
| Family Friendly 過濾 | LDNOOBW "List of Dirty, Naughty, Obscene, and Otherwise Bad Words"（npm `naughty-words`） | en 清單 | CC-BY-4.0 |

沒有使用任何商業字典或競賽字表（如 TWL / SOWPODS / Collins）。SCOWL size 80 已包含大量罕見字，但 SCOWL 本身不含 size 95（極罕見、品質較差），刻意不使用。

### 數量（字庫版本 WR-DICT-1）

| 項目 | 數量 |
|---|---:|
| 有效詞形總數 | **251,803** |
| 標記為複數 | 35,000 |
| 標記為動詞變化 | 24,089 |
| 僅美式拼法 | 8,245 |
| 僅英式拼法 | 8,294 |
| 標記為不雅（Family Friendly 時排除） | 333 |
| 有意思資料 | 51,721 |

依 SCOWL 等級：10: 4,014 · 20: 7,097 · 35: 29,122 · 40: 4,912 · 50: 18,364 · 55: 5,946 · 60: 10,325 · 70: 35,880 · 80: 136,143。

### 清理流程（`scripts/build-dictionary.mjs`）

1. 只讀 SCOWL 的 `english-words.*`、`american-words.*`、`british-words.*`；專有名詞、縮寫、縮約形與大寫字在 SCOWL 中是獨立分類，不讀入。
2. 統一小寫；只保留純 a–z；去掉含大寫（專有名詞）、撇號、數字、連字號、空白的項目。
3. 長度至少 2 個字母（最短長度由遊戲設定控制，預設 3）。
4. 去重；同一字取最低（最常見）等級；記錄是否只在美式或英式字表出現。
5. 用 WordNet morphy 規則與 lemma 清單標記 plural / verb form / lemma。
6. 不雅字標記 `x`（不刪除，Family Friendly 關閉時仍可用）。
7. 輸出 `words-v1.txt`（約 2.7 MB）、`defs-v1.json`（等級 ≤70 的字，約 4.4 MB，延遲載入）。

APPLE、MARCH 這類同時是專有名詞的普通字會保留，因為它們在 SCOWL 的一般字表中。

### 字庫模式

| 模式 | 實作 |
|---|---|
| All Words（預設） | 等級 ≤80 全部；Allow Rare Words 關閉時 ≤70 |
| Everyday Words | ≤35 |
| Easy Words | ≤20 |
| School Words | ≤50 |
| Advanced Words | ≤80（與 All Words 相同字集，並強制包含罕見字） |
| Custom Word List | 見 README |
| Family Friendly | 排除標記 `x` 的字，可與任何模式並用 |

**CEFR 等級為預估值**：SCOWL size → Estimated Level（≤10 A1、≤20 A2、≤35 B1、≤50 B2、≤60 C1、其餘 C2），介面一律顯示「Estimated Level」。

### 驗證

主執行緒與 Worker 各自持有一份 Trie（first-child / next-sibling 的 typed arrays，575,604 節點）。提交單字只做路徑檢查 + Trie 查詢，不需要等背景搜尋完成，也不需要網路。

## 2. 棋盤搜尋（`src/game/solver.ts`）

- 預先計算每格鄰居（八方向 / 四方向 / Wraparound）。
- 從每一格開始 DFS，沿 Trie 前進；不是有效前綴就立刻剪枝。
- 使用計數陣列記錄格子使用次數（支援「可重複使用方塊，上限 N 次」）；Locked 不可進入；QU 一次走兩個 Trie 節點；Wild 展開 26 個子節點。
- 記錄每個字的多條路徑（上限可設定），用於回放與 Show Another Way。
- 以 generator 實作，每完成一個起點就可以讓出執行權；有步數預算、截止時間、最大深度（maxLen）、可取消。
- Worker 每 25 ms 處理一段，每 250 ms 回報進度；未完成時介面顯示 *Words found so far: N*，完成才顯示 *Total words: N*。
- 上限：6,000 萬步或 30 秒。

## 3. 智慧棋盤生成（`src/game/generator.ts`，版本 G1）

1. **種子**：mulberry32，相同 seed + 生成器版本 + 字庫版本 + 規則 → 相同棋盤。
2. **先放 Locked 方塊**（若啟用）。
3. **植入長字**：依棋盤大小從常見長字池（SCOWL 等級 ≤35、WordNet 原形、長度 6–11；Long Word Board 植入更多；Practice My Words 改用自訂清單；Random 與 Challenge 不植入）抽出數個字，用隨機 DFS 在棋盤上找一條合法路徑寫入。植入的格子會被標記為 fixed，之後不會被改動。
4. **填滿其餘格子**：依英文字母頻率加權抽樣（E、A、R、I、O、T、N、S、L 較多；Q、X、Z、J 較少但不為零），控制母音比例（預設 40%，Easy +4%、Challenge −5%，可設定 25–55%），並對同一字母過度重複加懲罰。
5. **局部修正**：周圍完全沒有母音的子音格可能改成母音；只修改非 fixed 格子。
6. **特殊方塊**：依設定數量隨機放在非 Locked 格（最多一半格子）。
7. **品質檢查**：用 solver 在步數預算內搜尋，計算 Total / Short / Long / Common Words、Longest Word、Coverage、Possible Score。依棋盤類型的適應度函數評分；未達目標範圍就重新生成，最多 3 / 8 / 16 次（依 Board Quality），取最佳一次。
8. **時間上限**：Worker 生成截止 4 秒；生成失敗時使用備用棋盤（固定的 6×6 常見字母配方，鋪滿所需尺寸）。
9. 自訂小型字庫會依字庫大小自動降低目標字數。

棋盤在對戰開始前生成完畢，遊戲過程中不會修改。

| 類型 | 調整方式 |
|---|---|
| Balanced | 預設權重，評分看總數 + 長字 + 覆蓋率 |
| Easy | 母音較多、常見字母權重加倍，評分看常見字 |
| Long Word | 植入更多、更長的字，評分看長字數 |
| Word Rich | 評分只看總字數，嘗試次數較多 |
| Challenge | 提高罕見字母權重、母音較少、不植入 |
| Random | 不植入、不修正母音、不做品質重試 |

## 4. 電腦對手（`src/game/computer.ts`）

電腦只從 solver 找到的合法單字（含路徑）中挑選，經過與玩家完全相同的 `submitWord`（字庫、路徑、重複、長度、時間、特殊方塊、計分）驗證。

| 難度 | 名稱 | 每分鐘字數 | 字庫上限（SCOWL 等級） | 選字傾向 |
|---|---|---:|---|---|
| Easy | Buddy | 4–8 | 35 | 3–4 字母常見字，常停頓 |
| Normal | Sunny | 8–15 | 50 | 3–6 字母日常字 |
| Hard | Hunter | 15–25 | 60 | 高分字、長字，會用特殊方塊 |
| Expert | Ace | 25–40 | 70 | 長字 + 特殊方塊，分數優先 |
| Master | Legend | 40–65 | 80（完整字庫） | 依分數效率排序 |

- 每個候選字的權重 = 長度偏好（以偏好長度為中心的常態曲線）× 常見度偏好 × 分數偏好 × 特殊方塊偏好（2×W、3×W 等未用完的方塊），再用 temperature 做加權隨機（越難越接近「選最好的」）。超過電腦字庫等級或長度範圍的字權重為 0。目前沒有專門的連擊策略，但高難度的提交速度本身就容易維持連擊。
- 提交間隔 = 60 / WPM，加上隨機變化與停頓機率；長字思考時間較長；剩下的候選字越少，速度越慢（模擬「越來越難找」）。
- 使用帶種子的亂數，存檔恢復後不會重複提交。
- 只依據「電腦自己的遊戲時間」行動，暫停或時間到就停止；不會看玩家分數、不會臨時調整難度。
- Custom Computer 可設定名稱、圖示、WPM、最短 / 偏好 / 最長字長、常見字偏好、長字偏好、特殊方塊策略、思考速度、計分策略，全部會進入上述權重與節奏計算。

## 5. 測試結果

`npm test`：**48 個測試全部通過**（`src/tests/engine.test.ts`），涵蓋規格第 37 節的引擎項目：水平 / 垂直 / 斜向 / 轉彎路徑、不可跳格、不可重複格、相同字母不同格、返回上一格、合法 / 無效 / 重複單字、不同路徑同一字、最短 / 最長長度、QU / Wild / Locked、所有計分模式、特殊方塊計分與觸發次數、連擊時間、額外時間、時間到不可得分、雙人相同初始棋盤、電腦不提交無效字 / 無效路徑、遵守速度與時間、Shared / Unique Words、多回合與平手、大型棋盤生成、自訂棋盤與字庫、搜尋未完成仍可驗證、路徑回放資料、搜尋取消與時間上限、自訂規則不會無限搜尋、匯入錯誤資料、固定種子可重現。

瀏覽器實測（開發伺服器，桌面與 375×812 手機視窗）：主選單、教學提示、電腦對戰（拖曳得分、Already found!、Not in our word list.、拖曳中返回上一格、How to Play 暫停）、重新整理後恢復（同棋盤、同分數、同單字、同時間，並顯示 Welcome back! 暫停畫面）、雙人 Same Board Race（交接畫面隱藏棋盤、對手分數隱藏、結算比較）、結算分頁 / 搜尋 / 路徑回放 / 單字意思、棋盤編輯器貼上與 Check Board、互動教學、主題切換、各選單頁面。

實測時修正的問題：

1. 遊戲時鐘原本以 requestAnimationFrame 驅動並限制每格 250 ms，瀏覽器降低畫面更新頻率時計時會變慢 → 改為 50 ms interval，單次最多 1.5 秒。
2. 交接時棋盤只是被遮住，字母仍在 DOM 中 → 隱藏時不輸出字母與特殊方塊。
3. 傳入 inline `onPath` 的棋盤（教學）每次重繪都會清空路徑，導致教學無法拼字 → 改用 ref 保存回呼。
4. `setPointerCapture` 在指標已結束時可能拋出錯誤 → 加上保護。
5. 「1 points」文法、Time Played 顯示多 1 秒。

`npm run build`：型別檢查通過，產出 JS 402 KB（gzip 126 KB）、Worker 15.5 KB、CSS 34 KB。

## 6. 大型棋盤效能

`npm run bench`（Node，Balanced Board，完整字庫，八方向，最短 3 字母；每種尺寸 4 張固定種子棋盤；Windows 11 筆電）：

| 尺寸 | 目標字數 | 實際字數（4 張） | 生成（含品質重試） | 單次完整搜尋 | 覆蓋率 |
|---|---|---|---:|---:|---:|
| 3×3 | 20–60 | 27 / 20 / 47 / 36 | 2 ms | <1 ms | 0.97 |
| 4×4 | 80–200 | 184 / 177 / 94 / 148 | 5 ms | <1 ms | 1.00 |
| 5×5 | 150–350 | 350 / 242 / 311 / 346 | 2 ms | <1 ms | 0.99 |
| 6×6 | 250–600 | 572 / 475 / 519 / 514 | 4 ms | 1 ms | 0.98 |
| 7×7 | 400–900 | 856 / 848 / 819 / 777 | 9 ms | 1 ms | 1.00 |
| 8×8 | 600–1,200 | 998 / 1,119 / 1,004 / 898 | 18 ms | 1 ms | 1.00 |
| 9×9 | 800–1,600 | 1,295 / 1,450 / 1,388 / 1,577 | 11 ms | 3 ms | 0.99 |
| 10×10 | 1,000–2,500 | 2,338 / 1,925 / 2,047 / 2,067 | 8 ms | 4 ms | 1.00 |
| 12×12 | 1,500–4,000 | 3,459 / 3,212 / 2,704 / 2,954 | 10 ms | 4 ms | 1.00 |

字庫解析 203 ms、Trie 建置 173 ms（575,604 節點）、Heap 約 50 MB。瀏覽器 About 頁實測字庫載入約 0.9 秒（含下載與解析）。所有搜尋在 Worker 中執行，主執行緒不凍結；玩家提交單字只做 O(字長) 的查詢。

## 7. 已知限制

- 詞形標記使用 WordNet morphy 規則，不含不規則變化例外檔，因此 Allow Plural Words / Allow Verb Forms 關閉時，不規則形（如 *mice*、*went*）不會被排除。
- 單字意思來自 WordNet 釋義，英文程度常高於 A2；只涵蓋 SCOWL 等級 ≤70 的字，其餘顯示 *No meaning available yet.*（不捏造）。部分例句在 WordNet 中不存在。
- CEFR 等級是由字頻等級推估，並非官方分級。
- Advanced Words 與 All Words 使用相同字集。
- 存檔使用 localStorage（有版本號與資料驗證），未使用 IndexedDB。
- Adaptive Difficulty 尚未實作。
- Hide Opponent Words 在同裝置對戰中固定開啟（公平性考量）。
- 極端情況下（生成時間超過 4 秒截止），同一 Board Code 在不同速度的裝置上可能得到不同棋盤；完整棋盤分享碼（`WRB1:`）沒有此問題。
- 沒有端對端自動化測試；介面以手動瀏覽器測試驗證。
- 統計與成就只記錄 Player 1（同裝置雙人時第二位玩家不建立個人檔案）。
- 程式生成的背景音樂較簡單。

## 8. 尚未完成的功能

- Adaptive Difficulty（回合間自動調整電腦難度）。
- 多個玩家個人檔案（Player Profile 目前只有名稱、顏色、圖示）。
- IndexedDB 儲存與雲端同步。
- E2E 測試（Playwright）。
- 單字意思的 A2 程度改寫。

## 9. 未來擴充建議

- 用 WordNet 例外檔或其他詞形資料庫改進不規則變化標記。
- 加入開放授權的 CEFR 字表（如 Oxford 3000 為商業授權，需找替代）提升等級準確度。
- 每日挑戰棋盤（以日期為種子）與排行榜（需後端）。
- 線上對戰（WebRTC），沿用現有的種子棋盤與相同驗證引擎。
- DAWG 壓縮字庫以降低記憶體。
- Playwright E2E 測試與手機實機測試。
