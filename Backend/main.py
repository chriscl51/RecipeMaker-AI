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
from pydantic import BaseModel
from typing import List, Dict
from dotenv import load_dotenv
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

def query_ollama(prompt: str) -> str:
    try:
        import ollama
    except ImportError as exc:
        raise HTTPException(status_code=500, detail=f"Ollama client is not installed: {exc}")

    try:
        response = ollama.chat(
            model=OLLAMA_MODEL,
            messages=[{"role": "user", "content": prompt}],
        )
        content = response.get("message", {}).get("content", "")
        if not content:
            raise HTTPException(status_code=500, detail=f"Empty Ollama response: {json.dumps(response, ensure_ascii=False)}")
        return content
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Error calling Ollama: {exc}")


def build_recipe_prompt(ingredients: List[str], user_query: str) -> str:
    ingredient_text = ", ".join(ingredients) if ingredients else "No detected ingredients"
    user_request = user_query.strip() or "請根據這些食材推薦一道適合台式家常菜的食譜，並幫我生成料理照片。"
    return (
        "你是一位專業廚師與食譜設計助理。請根據使用者提供的圖片辨識結果與提問，"
        "產生一份實用、好做、適合家用的建議食譜。請用繁體中文，內容要有："
        "料理名稱、所需材料、步驟、可替代食材與簡短小技巧。"
        "如果食材不足，請主動補足合理的常見食材建議。不要提到你是模型，也不要輸出 JSON。\n\n"
        f"Detected ingredients: {ingredient_text}\n"
        f"User prompt: {user_request}\n\nRecipe:"
    )


def build_image_prompt(recipe_text: str) -> str:
    return (
        "Create a realistic, appetizing food photography prompt for Stable Diffusion. "
        "Focus on the final plated dish, natural lighting, shallow depth of field, "
        "professional studio photography, high detail, and clean composition. Return only the image prompt text.\n\n"
        f"Recipe details:\n{recipe_text}\n\nImage prompt:"
    )


def build_upload_prompt(ingredients: List[str]) -> str:
    ingredient_text = ", ".join(ingredients) if ingredients else "No detected ingredients"
    return (
        "你是一位專業廚師與食譜設計助理。請根據使用者上傳的食材，"
        "產生一份適合台式家常菜的建議食譜。請用繁體中文，並用簡潔的段落列出："
        "料理名稱、所需材料、步驟、替代食材、以及簡短的小技巧。不要輸出 JSON。\n\n"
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


def generate_recipe_payload(ingredients: List[str], user_query: str, include_image: bool = False) -> Dict[str, str]:
    prompt = build_recipe_prompt(ingredients, user_query)
    recipe_text = query_ollama(prompt)
    details = [line.strip() for line in recipe_text.strip().split("\n") if line.strip()]

    response_data = {
        "title": "Chatbot Response",
        "suggestion": user_query,
        "details": details,
        "html": format_recipe_html(recipe_text),
    }

    if include_image:
        image_prompt = query_ollama(build_image_prompt(recipe_text))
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

    auto_result = generate_recipe_payload(
        ingredients,
        "請根據這些食材推薦一道適合台式家常菜的食譜，並幫我生成料理照片。",
        include_image=True,
    )
    response_data.update(auto_result)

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

    if not user_query and not ingredient_text and not app.state.ingredients:
        raise HTTPException(status_code=400, detail="Query or ingredients text not provided")

    try:
        if query.input_mode == "text" and text_ingredients:
            return generate_recipe_payload(text_ingredients, user_query, include_image=query.generate_image)

        active_ingredients = app.state.ingredients or text_ingredients
        return generate_recipe_payload(active_ingredients, user_query, include_image=query.generate_image)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Error generating response: {str(e)}")

# ✅ Run FastAPI App
if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)