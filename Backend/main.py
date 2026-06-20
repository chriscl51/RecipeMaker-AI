from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from ultralytics import YOLO
from werkzeug.utils import secure_filename
import os
import uuid
import json
import re
import requests
import logging
from pathlib import Path
from pydantic import BaseModel
from typing import List, Dict
from dotenv import load_dotenv

try:
    from opencc import OpenCC
except ImportError:
    OpenCC = None

# Initialize FastAPI app
app = FastAPI()
load_dotenv()
# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Load YOLOv8x model for ingredient detection
model = YOLO("yolo_fruits_and_vegetables_v8x.pt")

# Create uploads folder if not exists
UPLOAD_FOLDER = "uploads"
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

# Store ingredients and dish state
app.state.ingredients = []
app.state.current_dish = ""

# ✅ Use environment variables
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2")
STABLE_DIFFUSION_API_URL = os.getenv(
    "STABLE_DIFFUSION_API_URL", "http://127.0.0.1:7860/sdapi/v1/txt2img"
)
STABLE_DIFFUSION_FALLBACK_URL = os.getenv(
    "STABLE_DIFFUSION_FALLBACK_URL", "http://127.0.0.1:7861/sdapi/v1/txt2img"
)

# ✅ Set up logging
logging.basicConfig(level=logging.INFO)

OPENCC_CONVERTER = OpenCC("s2twp") if OpenCC else None

# ✅ Define Pydantic Models
class RecipeRequest(BaseModel):
    ingredients: List[str]

class ChatbotQuery(BaseModel):
    query: str = ""
    ingredients_text: str = ""
    input_mode: str = "auto"
    generate_image: bool = False


def format_recipe_html(recipe_text: str) -> str:
    lines = [line.strip() for line in recipe_text.strip().split("\n") if line.strip()]
    if not lines:
        return ""

    html_parts = []
    list_open = False

    def to_inline_html(text: str) -> str:
        return re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)

    for line in lines:
        rendered_line = to_inline_html(line)
        if line.startswith(("- ", "* ", "• ")):
            if not list_open:
                html_parts.append("<ul>")
                list_open = True
            html_parts.append(f"<li>{rendered_line[2:].strip()}</li>")
        else:
            if list_open:
                html_parts.append("</ul>")
                list_open = False
            if rendered_line.endswith(":"):
                html_parts.append(f"<h5>{rendered_line}</h5>")
            else:
                html_parts.append(f"<p>{rendered_line}</p>")

    if list_open:
        html_parts.append("</ul>")

    return "".join(html_parts)


def normalize_traditional_text(text: str) -> str:
    normalized_text = text

    if OPENCC_CONVERTER:
        try:
            normalized_text = OPENCC_CONVERTER.convert(normalized_text)
        except Exception:
            pass

    replacements = {
        "汤匙": "湯匙",
        "个": "個",
        "鸡": "雞",
        "葱": "蔥",
        "煎饼": "煎餅",
        "搅拌": "攪拌",
        "烘烤": "烘烤",
        "土豆": "馬鈴薯",
        "西红柿": "番茄",
    }

    for source, target in replacements.items():
        normalized_text = normalized_text.replace(source, target)
    return normalized_text


CATALOG_FILE_PATH = Path(__file__).resolve().parent / "data" / "common_recipe_catalog.json"


def load_common_recipe_catalog() -> List[Dict[str, object]]:
    if not CATALOG_FILE_PATH.exists():
        logging.warning("Recipe catalog file not found: %s", CATALOG_FILE_PATH)
        return []

    try:
        with CATALOG_FILE_PATH.open("r", encoding="utf-8") as file:
            payload = json.load(file)
    except Exception as exc:
        logging.exception("Failed to load recipe catalog: %s", exc)
        return []

    recipes = payload.get("recipes") if isinstance(payload, dict) else []
    if not isinstance(recipes, list):
        logging.warning("Invalid recipe catalog format. Expected 'recipes' list.")
        return []

    normalized = []
    for item in recipes:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name", "")).strip()
        if not name:
            continue
        keywords = item.get("keywords", [])
        aliases = item.get("aliases", [])
        if not isinstance(keywords, list):
            keywords = []
        if not isinstance(aliases, list):
            aliases = []
        normalized.append(
            {
                "name": name,
                "keywords": [str(word).strip() for word in keywords if str(word).strip()],
                "aliases": [str(alias).strip() for alias in aliases if str(alias).strip()],
                "region": str(item.get("region", "")).strip(),
                "category": str(item.get("category", "")).strip(),
            }
        )

    logging.info("Loaded %d recipes from %s", len(normalized), CATALOG_FILE_PATH)
    return normalized


COMMON_RECIPE_CATALOG = load_common_recipe_catalog()


def _normalize_for_match(text: str) -> str:
    return re.sub(r"[\s，。！？、;；:：\-_/]+", "", text).lower()


def _dish_terms(dish: Dict[str, object]) -> List[str]:
    terms = [str(dish.get("name", "")).strip()]
    terms.extend([str(alias).strip() for alias in dish.get("aliases", []) if str(alias).strip()])
    terms.extend([str(word).strip() for word in dish.get("keywords", []) if str(word).strip()])
    seen = set()
    deduped = []
    for term in terms:
        if not term or term in seen:
            continue
        seen.add(term)
        deduped.append(term)
    return deduped


def _dish_name_terms(dish: Dict[str, object]) -> List[str]:
    terms = [str(dish.get("name", "")).strip()]
    terms.extend([str(alias).strip() for alias in dish.get("aliases", []) if str(alias).strip()])
    seen = set()
    deduped = []
    for term in terms:
        if not term or term in seen:
            continue
        seen.add(term)
        deduped.append(term)
    return deduped


def _find_requested_dish_candidates(user_query: str) -> List[Dict[str, object]]:
    compact_query = _normalize_for_match(user_query)
    candidates = []

    for dish in COMMON_RECIPE_CATALOG:
        for term in _dish_name_terms(dish):
            normalized_term = _normalize_for_match(term)
            if len(normalized_term) < 2:
                continue

            match_index = compact_query.find(normalized_term)
            if match_index == -1:
                continue

            candidates.append(
                {
                    "name": str(dish["name"]),
                    "term": term,
                    "index": match_index,
                    "length": len(normalized_term),
                }
            )

    return candidates


def _known_dish_name_set() -> set[str]:
    names = set()
    for dish in COMMON_RECIPE_CATALOG:
        for term in _dish_name_terms(dish):
            normalized = _normalize_for_match(term)
            if normalized:
                names.add(normalized)
    return names


def match_common_taiwanese_dish(ingredients: List[str], user_query: str) -> Dict[str, object]:
    text = _normalize_for_match(f"{user_query} {' '.join(ingredients)}")
    best_match = {"name": "", "score": 0, "matched_keywords": []}

    for dish in COMMON_RECIPE_CATALOG:
        dish_score = 0
        matched_keywords = []

        for keyword in _dish_terms(dish):
            normalized_keyword = _normalize_for_match(keyword)
            if len(normalized_keyword) < 2:
                continue
            if normalized_keyword and normalized_keyword in text:
                dish_score += 1
                matched_keywords.append(keyword)

        if dish_score > best_match["score"]:
            best_match = {
                "name": dish["name"],
                "score": dish_score,
                "matched_keywords": matched_keywords,
                "region": dish.get("region", ""),
                "category": dish.get("category", ""),
            }

    return best_match

def extract_requested_dish_name(user_query: str) -> str:
    if not user_query:
        return ""

    request_patterns = [
        r"(?:我要|我想要|想要|請給我|幫我做|幫我來|幫我弄|做一份|來份|來一份|做個|做個)\s*([^，。！？,\n]{2,20}?)(?:的)?(?:食譜|料理|做法|菜譜)?",
        r"(?:請做|請幫我做|幫我做)\s*([^，。！？,\n]{2,20}?)(?:的)?(?:食譜|料理|做法|菜譜)?",
    ]

    for pattern in request_patterns:
        match = re.search(pattern, user_query)
        if match:
            candidate_text = match.group(1).strip()
            compact_candidate = _normalize_for_match(candidate_text)
            if compact_candidate:
                for dish in COMMON_RECIPE_CATALOG:
                    for term in _dish_name_terms(dish):
                        normalized_term = _normalize_for_match(term)
                        if len(normalized_term) < 2:
                            continue
                        if normalized_term in compact_candidate:
                            return str(dish["name"])

    candidates = _find_requested_dish_candidates(user_query)
    if candidates:
        candidates.sort(key=lambda item: (-item["length"], item["index"]))
        return candidates[0]["name"]

    quoted_patterns = [r"「([^」]{2,20})」", r'"([^"]{2,20})"']
    for pattern in quoted_patterns:
        match = re.search(pattern, user_query)
        if match:
            dish_name = match.group(1).strip()
            if dish_name:
                return dish_name

    return ""

def query_ollama(prompt: str, system: str | None = None) -> str:
    try:
        import ollama
    except ImportError as exc:
        raise HTTPException(status_code=500, detail=f"Ollama client is not installed: {exc}")

    try:
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})

        response = ollama.chat(
            model=OLLAMA_MODEL,
            messages=messages,
            options={"temperature": 0.3},
        )
        content = response.get("message", {}).get("content", "")
        if not content:
            raise HTTPException(status_code=500, detail=f"Empty Ollama response: {json.dumps(response, ensure_ascii=False)}")
        return content
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error calling Ollama: {exc}")


def build_recipe_prompt(ingredients: List[str], user_query: str, requested_dish_name: str = "") -> str:
    ingredient_text = ", ".join(ingredients) if ingredients else "No detected ingredients"
    user_request = user_query.strip() or "請根據這些食材推薦一道適合台式家常菜的食譜，並幫我生成料理照片。"
    dish_lock_text = ""
    if requested_dish_name:
        dish_lock_text = (
            f"使用者已指定菜名：{requested_dish_name}。"
            f"請務必將料理名稱固定為『{requested_dish_name}』，不得改寫、不得翻譯、不得變成其他菜名。"
            f"第一行必須輸出：菜名：{requested_dish_name}。"
        )
    return (
        "請根據使用者提供的食材與提問，產生一份實用、好做、適合台式家常菜的建議食譜。"
        "請務必使用台灣繁體中文（zh-TW / 正體中文），不要夾雜英文、不要亂用翻譯腔、不要輸出 JSON。"
        "禁止使用簡體字；若遇到食材或步驟名稱，請優先使用台灣常見寫法。"
        "請只輸出食譜內容，並且至少包含以下區塊：料理名稱、食材清單、料理步驟、可替代食材、小技巧。"
        "如果食材不足，請主動補足合理的常見食材建議，讓菜可以真的做出來。\n\n"
        f"常見食譜比對結果：{requested_dish_name or '無'}。"
        f"{dish_lock_text}\n"
        f"Detected ingredients: {ingredient_text}\n"
        f"User prompt: {user_request}\n\nRecipe:"
    )


def build_image_prompt(recipe_text: str) -> str:
    return (
        "Convert the following recipe into one concise English Stable Diffusion food photography prompt. "
        "Use only clean image-description phrases. Do not add explanations, labels, quotation marks, or markdown. "
        "Focus on the plated finished dish, natural lighting, shallow depth of field, professional studio photography, and high detail.\n\n"
        f"Recipe details:\n{recipe_text}\n\nImage prompt:"
    )


def build_upload_prompt(ingredients: List[str], requested_dish_name: str = "") -> str:
    ingredient_text = ", ".join(ingredients) if ingredients else "No detected ingredients"
    dish_lock_text = ""
    if requested_dish_name:
        dish_lock_text = (
            f"使用者已指定菜名：{requested_dish_name}。"
            f"請務必將料理名稱固定為『{requested_dish_name}』，不得改寫、不得翻譯、不得變成其他菜名。"
            f"第一行必須輸出：菜名：{requested_dish_name}。"
        )
    return (
        "請根據使用者上傳的食材，產生一份適合台式家常菜的建議食譜。"
        "請務必使用台灣繁體中文（zh-TW / 正體中文），不要夾雜英文、不要亂用翻譯腔、不要輸出 JSON。"
        "禁止使用簡體字；若遇到食材或步驟名稱，請優先使用台灣常見寫法。"
        "請只輸出食譜內容，並且至少包含以下區塊：料理名稱、食材清單、料理步驟、替代食材、以及簡短的小技巧。\n\n"
        f"常見食譜比對結果：{requested_dish_name or '無'}。"
        f"{dish_lock_text}\n"
        f"Detected ingredients: {ingredient_text}\n\nRecipe:"
    )


def parse_ingredient_text(raw_text: str) -> List[str]:
    if not raw_text:
        return []

    parts = re.split(r"[\n,，、;/|]+", raw_text)
    ingredients = []
    for part in parts:
        cleaned = part.strip()
        if cleaned:
            ingredients.append(cleaned)
    return ingredients


def looks_like_single_ingredient_query(text: str) -> bool:
    compact = _normalize_for_match(text)
    if not compact:
        return False

    if compact in _known_dish_name_set():
        return False

    if compact in {"雞蛋", "蛋", "番茄", "牛肉", "雞肉", "豬肉", "魚", "蝦", "豆腐"}:
        return True

    if len(re.split(r"[\s，。！？、;；:：\-_/]+", text.strip())) == 1 and len(compact) <= 6:
        return True

    return False


def generate_stable_diffusion_image(prompt: str) -> Dict[str, str]:
    payload = {
        "prompt": prompt,
        "steps": 10,
        "cfg_scale": 6.5,
        "width": 512,
        "height": 512,
    }

    urls = [STABLE_DIFFUSION_API_URL]
    if STABLE_DIFFUSION_FALLBACK_URL not in urls:
        urls.append(STABLE_DIFFUSION_FALLBACK_URL)

    last_error = None
    for url in urls:
        try:
            response = requests.post(url, json=payload, timeout=1200)
            response.raise_for_status()
            response_json = response.json()
            images = response_json.get("images", [])
            if not images:
                raise HTTPException(status_code=500, detail=f"Stable Diffusion returned no images: {response_json}")
            return {
                "image": images[0],
                "info": response_json.get("info", ""),
                "api_url": url,
            }
        except requests.RequestException as exc:
            last_error = str(exc)

    raise HTTPException(status_code=500, detail=f"Stable Diffusion request failed: {last_error}")


def generate_recipe_payload(
    ingredients: List[str],
    user_query: str,
    include_image: bool = False,
    force_plain_recipe: bool = False,
) -> Dict[str, str]:
    requested_dish_name = "" if force_plain_recipe else extract_requested_dish_name(user_query)
    matched_dish = {"name": "", "score": 0, "matched_keywords": []}
    if not force_plain_recipe:
        matched_dish = match_common_taiwanese_dish(ingredients, user_query)
        if not requested_dish_name and matched_dish.get("score", 0) > 0:
            requested_dish_name = str(matched_dish["name"])

    prompt = build_recipe_prompt(ingredients, user_query, requested_dish_name=requested_dish_name)
    recipe_text = query_ollama(
        prompt,
        system=(
            "你是台灣在地的家常菜食譜助理。"
            "你的唯一任務是輸出台灣繁體中文（zh-TW / 正體中文）食譜。"
            "不要使用簡體字，不要混入英文，不要翻譯腔，不要輸出 JSON，不要提及你是 AI。"
            "請把單位寫成中文，例如：湯匙、茶匙、克、毫升、片、顆、條。"
            "請以家常、實用、可直接照做的語氣回答。"
            + (
                f"使用者已指定菜名為『{requested_dish_name}』時，第一行必須輸出完全相同的菜名，不可自行改名。"
                if requested_dish_name
                else ""
            )
        ),
    )
    recipe_text = normalize_traditional_text(recipe_text)
    details = [line.strip() for line in recipe_text.strip().split("\n") if line.strip()]
    response_title = requested_dish_name or "Chatbot Response"

    response_data = {
        "title": response_title,
        "suggestion": user_query,
        "details": details,
        "html": format_recipe_html(recipe_text),
    }

    if requested_dish_name:
        response_data["requested_dish_name"] = requested_dish_name
    if matched_dish.get("name"):
        response_data["matched_common_dish"] = matched_dish

    if include_image:
        image_prompt = query_ollama(
            build_image_prompt(recipe_text),
            system=(
                "You write concise English Stable Diffusion food photography prompts. "
                "Only return the image prompt itself. No markdown, no quotes, no explanations."
            ),
        )
        image_result = generate_stable_diffusion_image(image_prompt)
        response_data["image_prompt"] = image_prompt
        response_data["image"] = image_result["image"]
        response_data["image_info"] = image_result["info"]

    return response_data

# ✅ Function to detect ingredients from an uploaded image
def predict_image(image_path) -> Dict[str, int]:
    if not os.path.exists(image_path):
        raise HTTPException(status_code=400, detail=f"File '{image_path}' not found.")

    # YOLOv8 prediction
    results = model.predict(source=image_path, show=False, save=True)

    # Extract detected ingredients
    detections = results[0].boxes.data.cpu().numpy()
    ingredient_counts = {}

    for det in detections:
        label_index = int(det[5])  # Class index
        label_name = model.names[label_index]  # Get class name
        ingredient_counts[label_name] = ingredient_counts.get(label_name, 0) + 1

    return ingredient_counts

# ✅ API to upload image & detect ingredients
@app.post("/upload")
async def upload(files: List[UploadFile] = File(...)):
    if not files:
        raise HTTPException(status_code=400, detail="No files selected")
    if len(files) > 5:
        raise HTTPException(status_code=400, detail="Please upload at most 5 ingredient images")

    aggregated_ingredients: Dict[str, int] = {}
    uploaded_files = []

    for file in files:
        if not file.filename:
            continue

        filename = secure_filename(file.filename)
        file_id = str(uuid.uuid4())
        filepath = os.path.join(UPLOAD_FOLDER, f"{file_id}_{filename}")

        with open(filepath, "wb") as buffer:
            buffer.write(await file.read())

        ingredient_counts = predict_image(filepath)
        for ingredient, count in ingredient_counts.items():
            aggregated_ingredients[ingredient] = aggregated_ingredients.get(ingredient, 0) + count

        uploaded_files.append({"file_id": file_id, "filename": filename})

    if not uploaded_files:
        raise HTTPException(status_code=400, detail="No valid image files were uploaded")

    ingredients = sorted(aggregated_ingredients.keys())
    app.state.ingredients = ingredients
    app.state.current_dish = f"Recipe for ingredients: {', '.join(ingredients)}"

    response_data = {
        "files": uploaded_files,
        "ingredients": aggregated_ingredients,
    }

    return response_data

# ✅ API to generate a recipe based on detected ingredients
@app.post("/recipe")
async def generate_recipe(request: RecipeRequest):
    ingredients = request.ingredients
    if not ingredients:
        raise HTTPException(status_code=400, detail="No ingredients provided")

    try:
        app.state.current_dish = f"Recipe for ingredients: {', '.join(ingredients)}"
        recipe_text = query_ollama(build_upload_prompt(ingredients))

        return {
            "title": f"Recipe for Ingredients: {', '.join(ingredients)}",
            "subsections": [
                {"heading": "Ingredients", "items": ingredients},
                {"heading": "Instructions", "steps": [line.strip() for line in recipe_text.strip().split('\n') if line.strip()]},
            ],
            "html": format_recipe_html(recipe_text),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error generating recipe: {str(e)}")

# ✅ API to handle chatbot queries
@app.post("/chatbot")
async def chatbot_response(query: ChatbotQuery):
    user_query = query.query.strip()
    ingredient_text = query.ingredients_text.strip()
    text_ingredients = parse_ingredient_text(ingredient_text)
    requested_dish_name = extract_requested_dish_name(user_query)
    single_ingredient_query = query.input_mode != "text" and looks_like_single_ingredient_query(user_query)

    if not user_query and not ingredient_text and not app.state.ingredients:
        raise HTTPException(status_code=400, detail="Query or ingredients text not provided")

    try:
        if query.input_mode == "text" and text_ingredients:
            return generate_recipe_payload(text_ingredients, user_query, include_image=query.generate_image)

        if user_query and requested_dish_name and not text_ingredients:
            return generate_recipe_payload([requested_dish_name], user_query, include_image=query.generate_image)

        if single_ingredient_query and not app.state.ingredients:
            ingredient_list = parse_ingredient_text(user_query) or [user_query]
            return generate_recipe_payload(
                ingredient_list,
                user_query,
                include_image=query.generate_image,
                force_plain_recipe=True,
            )

        active_ingredients = app.state.ingredients or text_ingredients
        return generate_recipe_payload(active_ingredients, user_query, include_image=query.generate_image)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error generating response: {str(e)}")

# ✅ Run FastAPI App
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)