# RecipeMaker-AI + Ollama + 本地 Stable Diffusion

## MacBook Pro M4 邊緣運算專題實作手冊

> **💡 M4 晶片效能提示**：本手冊已針對 M4 / M4 Pro / M4 Max 晶片的統一記憶體架構（UMA）與 Metal 效能加速（MPS）進行深度優化，全面啟用半精度（Float16）硬體加速，大幅提升食譜與圖像的生成速度。

## 目錄

1. 文件目的
2. 先備條件與 M4 架構亮點
3. 架構概覽
4. VSCode 專案管理設定
5. 安裝 Homebrew 與 M4 環境依賴
6. 安裝 Ollama 與升級 Llama 3.2 3B 模型
7. 下載 RecipeMaker-AI 專案
8. 設定後端與前端環境（Python 3.11 優化）
9. 安裝 Stable Diffusion WebUI（M4 速度解放版）
10. 開啟 API 與連線測試
11. 整合生圖功能（Python 程式碼優化）
12. VSCode 多專案管理與服務對照表
13. 驗收流程
14. 常見問題排查
15. 最小可展示版本（MVP）
16. M4 一鍵安裝指令總表
17. 結語（專題口試加分答辯）

## 1. 文件目的
本手冊整理一套完全不需依賴外網、100% 在本機運行的 AI 專題部署流程。透過 MacBook Pro M4 的強大算力，同時驅動 YOLOv8 食材辨識、Llama 3.2 語言模型食譜生成、以及 Stable Diffusion 料理影像渲染，打造高整合度的終端 AI 應用。

## 2. 先備條件與 M4 架構亮點

- **作業系統**：macOS (建議更新至最新版本以優化 Metal 驅動)。
- **硬體優勢**：M4 晶片具備超高記憶體頻寬。不同於傳統 PC 需要昂貴的獨立顯卡，M4 的統一記憶體能讓內建 GPU 與神經網路引擎（Neural Engine）直接讀取大模型，生圖與推論速度極快。
- **開發工具**：具備 Terminal（終端機）基本操作能力。

## 3. 架構概覽
整體流程由四個本地服務協作完成：

1. **React 前端**：使用者互動介面，負責拍攝/上傳食材照片。
2. **FastAPI 後端**：核心中樞，運行 YOLOv8 辨識食材，並調度本地 API。
3. **Ollama (LLM)**：接收食材清單，以 Llama 3.2 (3B) 模型生成結構化食譜與生圖 Prompt。
4. **Stable Diffusion (API)**：接收生圖 Prompt，利用 M4 的 GPU 加速渲染出高畫質料理示意圖。

## 4. VSCode 專案管理設定
建議先安裝 VSCode 擴充套件：`Python`、`Pylance`、`ESLint`、`GitLens`、`Markdown All in One`。

### 4.1 打開專案
Bash

```
cd ~/AIProjects/RecipeMaker-AI
code .
```

### 4.2 建議的 VSCode 全域設定 (`.vscode/settings.json`)
JSON

```
{
  "files.encoding": "utf8",
  "editor.formatOnSave": true,
  "python.analysis.typeCheckingMode": "basic",
  "python.terminal.activateEnvironment": true
}
```

## 5. 安裝 Homebrew 與 M4 環境依賴
M4 晶片搭配 **Python 3.11** 能獲得極佳的原生編譯優化與執行效率。

Bash

```
# 安裝 Homebrew
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 安裝 M4 編譯必備工具與 Python 3.11
brew install cmake protobuf rust python@3.11 git wget
```

## 6. 安裝 Ollama 與升級 Llama 3.2 3B 模型
手冊捨棄了邏輯較弱的 1B 模型，直升 Llama 3.2 3B（30億參數）模型。M4 晶片能秒速載入並流暢運行該模型。

Bash

```
# 安裝 Ollama 引擎
curl -fsSL https://ollama.com/install.sh | sh

# 下載並運行 Llama 3.2 3B 核心模型
ollama pull llama3.2
ollama run llama3.2
```

## 7. 下載 RecipeMaker-AI 專案
Bash

```
mkdir -p ~/AIProjects
cd ~/AIProjects
git clone https://github.com/alok-ahirrao/RecipeMaker-AI.git
```

## 8. 設定後端與前端環境

### 8.1 FastAPI 後端設定
使用 Python 3.11 建立虛擬環境，並額外安裝 `ollama` 官方套件。

Bash

```
cd ~/AIProjects/RecipeMaker-AI/Backend
# 指定使用 Python 3.11
python3.11 -m venv Recipe_Chatbot
source Recipe_Chatbot/bin/activate

# 安裝專案依賴與 Ollama 套件
pip install -r requirements.txt
pip install ollama

# 啟動後端服務
uvicorn main:app --reload
```

> **驗證**：打開瀏覽器訪問 `http://127.0.0.1:8000/docs`，看見 Swagger API 文件即代表成功。

### 8.2 React 前端設定
Bash

```
cd ~/AIProjects/RecipeMaker-AI/recipe-maker
npm install
npm start
```

> **驗證**：通常會在 `http://localhost:3000` 自動開啟前端網頁。

## 9. 安裝 Stable Diffusion WebUI（M4 效能全開版）
針對 M4 晶片優化，**移除舊款 Mac 必須使用的 `--no-half` 減速參數**，改用通道優先（`--opt-channelslast`）充分發揮 UMA 頻寬優勢。

Bash

```
cd ~/AIProjects
git clone https://github.com/AUTOMATIC1111/stable-diffusion-webui.git
cd stable-diffusion-webui
```

> **⚠️ 重要步驟**：請自行前往 Hugging Face 下載 Stable Diffusion 1.5 的基礎模型檔（如 `v1-5-pruned-emaonly.safetensors`），並放入 `~/AIProjects/stable-diffusion-webui/models/Stable-diffusion/` 目錄中。
Bash

```
# M4 專屬高效啟動指令（開啟 API 模式並跳過 CUDA 測試）
./webui.sh --api --opt-channelslast --skip-torch-cuda-test
```

> **驗證**：看到 `http://127.0.0.1:7860` 提示即代表 WebUI 運作成功。

## 10. 開啟 API 與連線測試
確保後端可成功透過 API 連入 Stable Diffusion。

- **驗證網址**：`http://127.0.0.1:7860/sdapi/v1/txt2img`

### 10.1 測試用 Python 腳本
Python

```
import requests

response = requests.post(
  "http://127.0.0.1:7860/sdapi/v1/txt2img",
  json={
    "prompt": "a delicious gourmet pasta plating, 8k resolution, studio food photography, depth of field",
    "steps": 20
  }
)
print("與 SD WebUI 連線狀態碼:", response.status_code)
```

## 11. 整合生圖功能
在 FastAPI 後端中，修改原有的生成邏輯。利用 `llama3.2` 生成高質量的英文 Prompt，再自動發送給 Stable Diffusion。

Python

```
import requests
import ollama

def generate_recipe_image(recipe_text):
  # 1. 呼叫本地 Llama 3.2 3B 生成精準的生圖關鍵字
  prompt_response = ollama.chat(
    model="llama3.2",
    messages=[
      {
        "role": "user",
        "content": f"根據以下食譜內文，萃取出最適合呈現該料理的視覺外觀，並轉化成一段給 Stable Diffusion 用的英文 food photography 生圖 prompt (只需給 prompt 本身，不要有額外問候語): {recipe_text}"
      }
    ]
  )
  image_prompt = prompt_response["message"]["content"]
    
  # 2. 推送給本地 Stable Diffusion 進行 M4 硬體加速生圖
  sd_response = requests.post(
    "http://127.0.0.1:7860/sdapi/v1/txt2img",
    json={
      "prompt": image_prompt,
      "steps": 25,
      "width": 512,
      "height": 512
    }
  )
  return sd_response.json()
```

## 12. VSCode 多專案管理與服務對照表
建議在 VSCode 中將 `RecipeMaker-AI` 與 `stable-diffusion-webui` 資料夾一同加入工作區（Workspace）管理。

| 編號 | 本地服務名稱 | 核心啟動指令 | 預設監聽連接埠 (Port) | M4 加速狀態 |
| --- | --- | --- | --- | --- |
| 1 | Ollama 模型 | `ollama run llama3.2` | `127.0.0.1:11434` | Neural Engine 加速 |
| 2 | FastAPI 後端 | `uvicorn main:app --reload` | `127.0.0.1:8000` | Python 3.11 優化 |
| 3 | React 前端 | `npm start` | `localhost:3000` | 正常運作 |
| 4 | Stable Diffusion | `./webui.sh --api --opt-channelslast --skip-torch-cuda-test` | `127.0.0.1:7860` | Metal GPU FP16 全速 |
## 13. 驗收流程

1. `ollama run llama3.2` 是否能在終端機秒速回應對話。
2. `http://127.0.0.1:8000/docs` 能否正常開啟 Swagger。
3. `http://localhost:3000` 前端頁面能否正常上傳照片。
4. `http://127.0.0.1:7860` 能否開啟 Stable Diffusion 網頁。
5. 前端上傳食材照片後，是否能在 **10 秒內**完成「辨識 → 3B 生成食譜 → 繪製示意圖」的全套流程。

## 14. 常見問題排查

- **Stable Diffusion 出現 LayerNorm 報錯或全黑圖**：M4 晶片對 Float16 支援極佳，若因系統版本舊有衝突，可在啟動參數最後補上 `--no-half-vae`。
- **FastAPI 找不到 ollama 模組**：請確認啟動後端前，確實激活了虛擬環境（`source Recipe_Chatbot/bin/activate`），並執行了 `pip install ollama`。
- **生圖速度緩慢**：請確認是否誤用了舊款 Mac 的 `--no-half` 參數，M4 晶片**不需要**該參數。

## 15. 最小可展示版本（MVP）

- 前端上傳隨意食材圖（如：番茄、雞肉）。
- 後端 YOLO 辨識出食材標籤。
- 本地大模型 Llama 3.2 吐出完整中文食譜。
- 本地 SD 自動生成一張色香味俱全的料理照片。

## 16. M4 一鍵安裝指令總表
可將以下終端機指令依序或打包執行：

Bash

```
# 1. 環境依賴與 Homebrew 安裝
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
brew install cmake protobuf rust python@3.11 git wget

# 2. Ollama 部署與 Llama 3.2 3B 模型下載
curl -fsSL https://ollama.com/install.sh | sh
ollama pull llama3.2

# 3. 複製並配置 RecipeMaker-AI 後端
mkdir -p ~/AIProjects
cd ~/AIProjects
git clone https://github.com/alok-ahirrao/RecipeMaker-AI.git
cd ~/AIProjects/RecipeMaker-AI/Backend
python3.11 -m venv Recipe_Chatbot
source Recipe_Chatbot/bin/activate
pip install -r requirements.txt
pip install ollama
# 啟動後端指令: uvicorn main:app --reload

# 4. 配置前端環境
cd ~/AIProjects/RecipeMaker-AI/recipe-maker
npm install
# 啟動前端指令: npm start

# 5. 複製並配置 Stable Diffusion WebUI
cd ~/AIProjects
git clone https://github.com/AUTOMATIC1111/stable-diffusion-webui.git
# (注意：請在此時將下載好的模型放至 stable-diffusion-webui/models/Stable-diffusion/ 下)

# 6. M4 全效能優化啟動 Stable Diffusion
cd ~/AIProjects/stable-diffusion-webui
./webui.sh --api --opt-channelslast --skip-torch-cuda-test
```

## 17. 結語
RecipeMaker-AI 搭配 Ollama 與本地 Stable Diffusion 的組合，適合做成本機 AI 實作專案，因為食譜生成與圖片生成都可在 MacBook Pro 上本地完成，不必依賴雲端 API 才能展示完整流程。

若後續要再提升展示品質，可進一步加入語言自動辨識、甜點模式、食材庫管理，或把 Stable Diffusion 生圖結果回傳到 React 前端頁面中做完整呈現。

