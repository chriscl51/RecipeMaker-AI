# RecipeMaker-AI

## 本地邊緣 AI 食譜生成系統 — MacBook Pro M4 專題實作手冊

> **💡 M4 晶片效能提示**：本系統已針對 Apple Silicon M4 / M4 Pro / M4 Max 的統一記憶體架構（UMA）與 Metal 效能加速（MPS）深度優化，全面啟用半精度（Float16）硬體加速，大幅提升食譜生成與料理示意圖的渲染速度。

---

## 目錄

1. [文件目的](#1-文件目的)
2. [系統架構概覽](#2-系統架構概覽)
3. [專案結構](#3-專案結構)
4. [先備條件](#4-先備條件)
5. [快速開始](#5-快速開始)
   - [安裝 Homebrew 與 M4 環境依賴](#51-安裝-homebrew-與-m4-環境依賴)
   - [安裝 Ollama 與 Llama 3.2 模型](#52-安裝-ollama-與-llama-32-模型)
   - [後端環境設定（FastAPI）](#53-後端環境設定fastapi)
   - [前端環境設定（React）](#54-前端環境設定react)
   - [安裝 Stable Diffusion WebUI（選配）](#55-安裝-stable-diffusion-webui選配)
6. [環境變數設定（.env）](#6-環境變數設定env)
7. [服務對照表](#7-服務對照表)
8. [API 接口文件](#8-api-接口文件)
9. [核心功能說明](#9-核心功能說明)
10. [驗收流程](#10-驗收流程)
11. [常見問題排查](#11-常見問題排查)
12. [技術棧](#12-技術棧)
13. [授權](#13-授權)

---

## 1. 文件目的

本手冊整理一套**完全不需依賴外網、100% 在本機運行**的 AI 食譜生成系統部署流程。

透過 MacBook Pro M4 的強大算力，同時驅動：
- **YOLOv8x** 食材辨識（自訓練模型）
- **Llama 3.2 (3B)** 語言模型食譜生成（透過 Ollama）
- **Stable Diffusion WebUI** 料理影像渲染（選配）

打造高整合度的終端 AI 應用，適合 AI 課程期末展示。

---

## 2. 系統架構概覽

```
使用者 (瀏覽器)
      │
      ▼
┌─────────────────────────────────┐
│   React 前端 (localhost:3000)    │
│  - 食材上傳 / 手動新增            │
│  - 食譜顯示 / 料理圖片展示        │
│  - 小廚師互動聊天室               │
│  - 自訂菜名 / 歷史紀錄生圖        │
└─────────────┬───────────────────┘
              │ HTTP (axios)
              ▼
┌─────────────────────────────────┐
│  FastAPI 後端 (127.0.0.1:8000)  │
│  - YOLOv8x 食材辨識              │
│  - 食譜生成調度                  │
│  - 多輪對話歷史管理               │
│  - 繁中詞彙校正 (OpenCC)         │
│  - 台灣常見食譜資料庫比對          │
└────────┬────────────┬───────────┘
         │            │
         ▼            ▼
┌──────────────┐  ┌──────────────────────────────┐
│  Ollama LLM  │  │  Stable Diffusion WebUI      │
│  (port 11434)│  │  (127.0.0.1:7860) — 選配     │
│  llama3.2 3B │  │  UMA + Metal FP16 全速生圖   │
└──────────────┘  └──────────────────────────────┘
```

**離線容錯**：當 Stable Diffusion 服務離線時，後端自動回傳 `fallback_dish.png` 並給出友善提示，確保展示流暢不中斷。

---

## 3. 專案結構

```
RecipeMaker-AI/
├── Backend/
│   ├── main.py                          # FastAPI 主程式（全部後端邏輯）
│   ├── requirements.txt                 # Python 依賴清單
│   ├── yolo_fruits_and_vegetables_v8x.pt # 自訓練 YOLOv8x 食材辨識模型
│   ├── test.py                          # API 測試腳本
│   ├── data/
│   │   └── common_recipe_catalog.json   # 台灣常見菜色資料庫
│   └── uploads/                         # 上傳圖片暫存目錄（自動建立）
│
├── recipe-maker/                        # React 前端
│   ├── public/
│   │   └── index.html
│   ├── src/
│   │   ├── App.js                       # 主元件（含所有功能）
│   │   ├── App.css                      # 全站樣式
│   │   ├── index.js                     # React 入口
│   │   ├── chef-avatar.png              # 小廚師頭像
│   │   ├── user-avatar.png              # 使用者頭像
│   │   └── fallback_dish.png            # 生圖離線備用圖片
│   └── package.json
│
├── Output/                              # YOLO 辨識結果圖（自動存入）
├── runs/                                # YOLO 推論暫存目錄
├── tomato.jpg                           # 測試用食材圖片
├── .gitignore
├── LICENSE.txt
└── README.md
```

---

## 4. 先備條件

| 項目 | 規格 |
|---|---|
| 作業系統 | macOS（建議更新至最新版本以優化 Metal 驅動） |
| 硬體 | Apple M4 / M4 Pro / M4 Max（統一記憶體 ≥ 16 GB） |
| Python | 3.11（建議，與 M4 原生編譯最佳化最匹配） |
| Node.js | v18+ |
| Git | 任意版本 |

> **M4 硬體優勢**：不同於傳統 PC 需要昂貴的獨立顯卡，M4 統一記憶體讓 GPU 與神經網路引擎（Neural Engine）直接讀取大模型，推論與生圖速度極快。

---

## 5. 快速開始

### 5.1 安裝 Homebrew 與 M4 環境依賴

```bash
# 安裝 Homebrew
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 安裝 M4 編譯必備工具與 Python 3.11
brew install cmake protobuf rust python@3.11 git wget
```

### 5.2 安裝 Ollama 與 Llama 3.2 模型

```bash
# 安裝 Ollama 引擎
curl -fsSL https://ollama.com/install.sh | sh

# 下載 Llama 3.2 3B 模型（M4 可秒速載入並流暢推論）
ollama pull llama3.2

# 驗證模型運作
ollama run llama3.2
```

### 5.3 後端環境設定（FastAPI）

```bash
cd RecipeMaker-AI/Backend

# 使用 Python 3.11 建立虛擬環境
python3.11 -m venv Recipe_Chatbot
source Recipe_Chatbot/bin/activate

# 安裝所有依賴
pip install -r requirements.txt

# 啟動後端服務
uvicorn main:app --reload
```

> ✅ **驗證**：開啟瀏覽器訪問 `http://127.0.0.1:8000/docs`，出現 Swagger API 互動文件即代表成功。

### 5.4 前端環境設定（React）

```bash
cd RecipeMaker-AI/recipe-maker

# 安裝 npm 依賴
npm install

# 啟動開發伺服器
npm start
```

> ✅ **驗證**：瀏覽器自動開啟 `http://localhost:3000` 前端頁面。

### 5.5 安裝 Stable Diffusion WebUI（選配）

針對 M4 晶片優化，**移除舊款 Mac 必須使用的 `--no-half` 減速參數**，改用通道優先（`--opt-channelslast`）充分發揮 UMA 頻寬優勢。

```bash
# 複製 SD WebUI 原始碼
git clone https://github.com/AUTOMATIC1111/stable-diffusion-webui.git
cd stable-diffusion-webui
```

> ⚠️ **重要**：請自行前往 [Hugging Face](https://huggingface.co/) 下載 Stable Diffusion 1.5 基礎模型（如 `v1-5-pruned-emaonly.safetensors`），放入 `stable-diffusion-webui/models/Stable-diffusion/` 目錄。

```bash
# M4 專屬高效啟動（開啟 API 模式、跳過 CUDA 測試）
./webui.sh --api --opt-channelslast --skip-torch-cuda-test
```

> ✅ **驗證**：看到 `http://127.0.0.1:7860` 提示即代表 SD WebUI 運作成功。

---

## 6. 環境變數設定（.env）

在 `Backend/` 目錄下建立 `.env` 檔案，可覆寫預設設定：

```env
OLLAMA_MODEL=llama3.2
STABLE_DIFFUSION_API_URL=http://127.0.0.1:7860/sdapi/v1/txt2img
STABLE_DIFFUSION_FALLBACK_URL=http://127.0.0.1:7861/sdapi/v1/txt2img
```

| 變數 | 預設值 | 說明 |
|---|---|---|
| `OLLAMA_MODEL` | `llama3.2` | 指定使用的 Ollama 語言模型 |
| `STABLE_DIFFUSION_API_URL` | `http://127.0.0.1:7860/...` | SD WebUI 主要 API 位址 |
| `STABLE_DIFFUSION_FALLBACK_URL` | `http://127.0.0.1:7861/...` | SD WebUI 備援 API 位址 |

---

## 7. 服務對照表

| # | 服務名稱 | 啟動指令 | 預設 Port | M4 加速狀態 |
|---|---|---|---|---|
| 1 | Ollama LLM | `ollama run llama3.2` | `127.0.0.1:11434` | ✅ Neural Engine 加速 |
| 2 | FastAPI 後端 | `uvicorn main:app --reload` | `127.0.0.1:8000` | ✅ Python 3.11 優化 |
| 3 | React 前端 | `npm start` | `localhost:3000` | ✅ 正常運作 |
| 4 | Stable Diffusion | `./webui.sh --api --opt-channelslast --skip-torch-cuda-test` | `127.0.0.1:7860` | ✅ Metal GPU FP16 全速（選配） |

---

## 8. API 接口文件

完整 Swagger 互動文件：`http://127.0.0.1:8000/docs`

### `POST /upload`
接收最多 5 張食材圖片，使用 **YOLOv8x** 進行辨識並回傳各食材數量統計。

**Request**：`multipart/form-data`，欄位 `files`（複數圖片）

**Response**：
```json
{
  "files": [{"file_id": "...", "filename": "..."}],
  "ingredients": {"tomato": 2, "onion": 1}
}
```

---

### `POST /recipe`
根據食材清單，調用 Ollama Llama 3.2 生成台灣家常菜食譜。

**Request**：
```json
{"ingredients": ["番茄", "雞蛋"]}
```

**Response**：含 `title`、`subsections`（食材清單 + 料理步驟）、`html`（格式化 HTML）

---

### `POST /chatbot`
支援多輪對話模式，後端維護最多 6 條歷史紀錄。回應自動經過 OpenCC 繁體中文轉換與烹飪詞彙校正。

**Request**：
```json
{
  "query": "可以用豬肉代替雞肉嗎？",
  "ingredients_text": "番茄, 雞蛋",
  "input_mode": "chat",
  "generate_image": false,
  "history": [
    {"role": "user", "content": "..."},
    {"role": "assistant", "content": "..."}
  ]
}
```

`input_mode` 可為：
- `"chat"` — 純對話模式（不重新生成完整食譜）
- `"text"` — 純文字輸入食材，生成食譜
- `"auto"` — 自動判斷模式

---

### `POST /generate_image_from_dish`
使用者手動輸入菜名 → Ollama 生成英文生圖 Prompt → Stable Diffusion 渲染料理圖。

**Request**：
```json
{"dish_name": "番茄炒蛋"}
```

---

### `POST /generate_image_from_history`
從最近 4 條對話記錄中，由 Ollama 智慧萃取當前討論的料理名稱，並發送給 Stable Diffusion 生圖。

**Request**：
```json
{
  "history": [
    {"role": "user", "content": "..."},
    {"role": "assistant", "content": "..."}
  ]
}
```

---

## 9. 核心功能說明

### 9.1 食材辨識（YOLOv8x）
- 使用自訓練的 `yolo_fruits_and_vegetables_v8x.pt` 模型
- 支援單次最多 5 張圖片批次辨識
- 自動聚合多圖的食材數量統計

### 9.2 台灣常見食譜資料庫比對
- 載入 `data/common_recipe_catalog.json`，收錄台灣家常菜名稱、別名、關鍵字、地區、分類
- 使用者輸入或上傳食材時，系統自動在資料庫中模糊比對最接近的菜色，鎖定 Prompt 的料理名稱，避免模型自行發揮

### 9.3 繁體中文校正（OpenCC + 自訂詞典）
- 整合 OpenCC `s2twp` 簡轉繁台灣慣用詞
- 自訂替換規則 50+ 條，例如：
  - `土豆` → `馬鈴薯`
  - `西红柿` → `番茄`
  - `soy sauce` → `醬油`
  - `simmer` → `小火燉`
- 自動過濾泰文、阿拉伯文、梵文等非中英文字元

### 9.4 Stable Diffusion 離線容錯
- 後端依序嘗試主要 URL 與備援 URL
- 全部失敗時回傳 `image: ""`，前端自動展示 `fallback_dish.png` 並顯示友善提示

### 9.5 菜名萃取邏輯
- **模式 1**：正則比對「我想做番茄炒蛋的食譜」等語句
- **模式 2**：在 `common_recipe_catalog.json` 中滑動掃描使用者輸入
- **模式 3**：比對引號中的字串（「...」或 "..."）
- 確保食譜名稱一致、不因模型隨機性而產生差異

---

## 10. 驗收流程

依序確認以下 5 個關鍵節點：

1. ✅ `ollama run llama3.2` — 終端機能秒速回應對話
2. ✅ `http://127.0.0.1:8000/docs` — Swagger 文件正常開啟
3. ✅ `http://localhost:3000` — React 前端頁面正常顯示
4. ✅ `http://127.0.0.1:7860`（選配）— Stable Diffusion WebUI 正常啟動
5. ✅ 上傳食材圖片後，**10 秒內**完成「辨識 → 3B 生成食譜 → 渲染示意圖」完整流程

---

## 11. 常見問題排查

| 問題 | 解決方法 |
|---|---|
| FastAPI 找不到 `ollama` 模組 | 確認已啟動虛擬環境 `source Recipe_Chatbot/bin/activate`，並執行 `pip install ollama` |
| Stable Diffusion 生成全黑圖 | 在啟動參數後補上 `--no-half-vae` |
| 生圖速度緩慢 | 確認未誤用舊款 Mac 的 `--no-half` 參數，M4 **不需要**該參數 |
| CORS 錯誤 | 確認後端 `allow_origins=["*"]` 已設定，或確認前端請求的 Port 正確 |
| OpenCC 找不到 | 執行 `pip install opencc-python-reimplemented` |
| YOLOv8 模型找不到 | 確認 `yolo_fruits_and_vegetables_v8x.pt` 位於 `Backend/` 目錄下 |
| 食譜出現亂碼或泰文 | 系統已內建自動過濾，若仍出現請重新發送請求，或升級 Ollama 版本 |

---

## 12. 技術棧

### 後端
| 套件 | 版本 | 用途 |
|---|---|---|
| `fastapi` | latest | Web 框架 |
| `uvicorn` | latest | ASGI 伺服器 |
| `ultralytics` | latest | YOLOv8x 食材辨識 |
| `ollama` | latest | Llama 3.2 本地推論 |
| `opencc-python-reimplemented` | latest | 簡繁中文轉換 |
| `python-dotenv` | latest | 環境變數管理 |
| `requests` | latest | SD WebUI HTTP 呼叫 |
| `pydantic` | latest | 資料驗證 |
| `werkzeug` | latest | 安全檔名處理 |

### 前端
| 套件 | 版本 | 用途 |
|---|---|---|
| `react` | 19.0 | UI 框架 |
| `@mui/material` | 6.x | Material UI 元件庫 |
| `axios` | 1.x | HTTP 請求 |
| `marked` | 15.x | Markdown 渲染 |

### AI 模型
| 模型 | 來源 | 用途 |
|---|---|---|
| `yolo_fruits_and_vegetables_v8x.pt` | 自訓練 | 食材物件辨識 |
| `llama3.2` (3B) | Ollama / Meta | 食譜生成與對話 |
| Stable Diffusion 1.5 | AUTOMATIC1111 | 料理圖像生成（選配） |

---

## 13. 授權

本專案依照 [LICENSE.txt](LICENSE.txt) 授權條款發布。

---

> **逢甲大學 AI 人工智慧概論 期末專案** — RecipeMaker-AI  
> 結合 YOLOv8、Ollama Llama 3.2 與 Stable Diffusion 的本地端食譜生成系統
