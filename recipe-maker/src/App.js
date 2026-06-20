import React, { useRef, useState } from "react";
import {
  Box,
  Typography,
  Avatar,
  Button,
  TextField,
  IconButton,
  Paper,
} from "@mui/material";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { dark } from "react-syntax-highlighter/dist/esm/styles/prism";
import AddPhotoAlternateIcon from "@mui/icons-material/AddPhotoAlternate";
import SendIcon from "@mui/icons-material/Send";
import DeleteIcon from "@mui/icons-material/Delete";
import AddIcon from "@mui/icons-material/Add";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import UploadFileIcon from "@mui/icons-material/UploadFile";
import EditNoteIcon from "@mui/icons-material/EditNote";
import BotLogo from "./chef-avatar.png";
import Logo from "./2.png";
import "./App.css";
import UploadIcon from "@mui/icons-material/Upload";
import { marked } from "marked";

function App() {
  const [uploadedImage, setUploadedImage] = useState(null);
  const [uploadedImagePreviews, setUploadedImagePreviews] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [modifiedIngredients, setModifiedIngredients] = useState([]);
  const [ingredientText, setIngredientText] = useState("");
  const [uploadedImageCount, setUploadedImageCount] = useState(0);
  const [chatHistory, setChatHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [userQuery, setUserQuery] = useState("");
  const [inputMode, setInputMode] = useState("image");
  const [generatedImage, setGeneratedImage] = useState(null);
  const [generatedImagePrompt, setGeneratedImagePrompt] = useState("");
  const imageInputRef = useRef(null);
  const textInputRef = useRef(null);

  const handleDragOver = (e) => {
    e.preventDefault();
    setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files || []).slice(0, 5);
    processImages(files);
  };

  const handleFileChange = (e) => {
    const files = Array.from(e.target.files || []).slice(0, 5);
    processImages(files);
  };

  const openImagePicker = () => {
    imageInputRef.current?.click();
  };

  const processImages = (files) => {
    if (!files.length) {
      return;
    }

    const previewUrls = files.map((file) => URL.createObjectURL(file));
    setUploadedImage(previewUrls[0]);
    setUploadedImagePreviews(previewUrls);
    uploadImages(files);
  };

  const uploadImages = async (files) => {
    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));

    setLoading(true);
    try {
      const response = await fetch("http://127.0.0.1:8000/upload", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      const detectedIngredients = data.ingredients
        ? Object.keys(data.ingredients)
        : [];

      setUploadedImageCount(files.length);
      setIngredients(detectedIngredients);
      setModifiedIngredients(detectedIngredients);
      setIngredientText("");
      setInputMode("image");
      setGeneratedImage(null);
      setGeneratedImagePrompt("");
      if (data.html) {
        addChatMessage(false, `<h4>Auto Recipe:</h4>${data.html}`);
      } else {
        addChatMessage(
          false,
          `<h4>Detected Ingredients:</h4><ul>${detectedIngredients
            .map((ing) => `<li>${ing}</li>`)
            .join("")}</ul>`
        );
      }
      if (data.image) {
        setGeneratedImage(`data:image/png;base64,${data.image}`);
        setGeneratedImagePrompt(data.image_prompt || "");
        addChatMessage(false, "Generated a recipe image based on the uploaded ingredients.");
      }
    } catch (err) {
      setUploadedImageCount(0);
      setUploadedImagePreviews([]);
      setUploadedImage(null);
      addChatMessage(false, "Error uploading the image. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleAddIngredient = () => {
    setModifiedIngredients([...modifiedIngredients, ""]);
  };

  const handleRemoveIngredient = (index) => {
    const updatedIngredients = modifiedIngredients.filter((_, i) => i !== index);
    setModifiedIngredients(updatedIngredients);
  };

  const handleIngredientChange = (e, index) => {
    const updatedIngredients = [...modifiedIngredients];
    updatedIngredients[index] = e.target.value;
    setModifiedIngredients(updatedIngredients);
  };

  const handleGenerateRecipe = async () => {
    if (modifiedIngredients.length === 0) {
      addChatMessage(false, "No ingredients detected. Please upload an image first.");
      return;
    }
  
    setLoading(true);
    try {
      const response = await fetch("http://127.0.0.1:8000/recipe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ingredients: modifiedIngredients }),
      });
  
      const data = await response.json();
      console.log("Recipe response data:", data); // Debugging log
  
      if (!data || !data.subsections || !Array.isArray(data.subsections)) {
        throw new Error("Invalid response format from the server.");
      }
  
      const formattedContent = data.subsections
        .map((section) => {
          const contentList = Array.isArray(section.items)
            ? `<ul>${section.items.map((item) => `<li>${item}</li>`).join("")}</ul>`
            : Array.isArray(section.steps)
            ? section.steps.map((step) => marked(step)).join("")
            : "";
  
          return `<h5>${section.heading}</h5>${contentList}`;
        })
        .join("");
  
      addChatMessage(false, `<h4>Generated Recipe:</h4>${formattedContent}`);
    } catch (err) {
      console.error("Error generating recipe:", err.message);
      addChatMessage(false, "Error generating the recipe. Please try again.");
    } finally {
      setLoading(false);
    }
  };
  
  const handleChatQuerySubmit = async (generateImage = false) => {
    const trimmedIngredientText = ingredientText.trim();
    const trimmedUserQuery = userQuery.trim();
    const hasImageIngredients = ingredients.length > 0;
    const defaultQuery = "請根據這些食材推薦一道適合台式家常菜的食譜，並幫我生成料理照片。";
    const effectiveMode = inputMode === "text" ? "text" : "image";
    const requestQuery = trimmedUserQuery || defaultQuery;

    if (effectiveMode === "text" && !trimmedIngredientText) {
      addChatMessage(false, "請先輸入食材文字，例如：番茄、雞蛋、洋蔥。");
      return;
    }

    if (effectiveMode !== "text" && !trimmedUserQuery && !hasImageIngredients) {
      addChatMessage(false, "請先輸入問題或上傳圖片，再送出查詢。");
      return;
    }

    addChatMessage(true, effectiveMode === "text" ? trimmedIngredientText : requestQuery);
    setLoading(true);
    
    try {
      const response = await fetch("http://127.0.0.1:8000/chatbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: requestQuery,
          ingredients_text: effectiveMode === "text" ? trimmedIngredientText : "",
          input_mode: effectiveMode,
          generate_image: generateImage,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(
          `Server error: ${response.status} - ${errorData.detail || "Unknown error"}`
        );
      }

      const data = await response.json();
      if (data.html) {
        addChatMessage(false, `<h4>Response:</h4>${data.html}`);
      } else {
        addChatMessage(false, `<h4>Response:</h4>${data.details.join("<br/>")}`);
      }
      if (data.image) {
        setGeneratedImage(`data:image/png;base64,${data.image}`);
        setGeneratedImagePrompt(data.image_prompt || "");
        addChatMessage(false, "Generated a recipe image based on the suggested dish.");
      }
      if (effectiveMode !== "text") {
        setUserQuery("");
      }
    } catch (err) {
      addChatMessage(false, `Error: ${err.message}. Please try again.`);
      console.error("Error during chat query:", err);
    } finally {
      setLoading(false);
    }
  };

  const addChatMessage = (isUser, content) => {
    const isCode = content.startsWith("<code>");

    setChatHistory((prev) => [
      ...prev,
      {
        isUser,
        content,
        isHtml: !isCode,
        isCode,
      },
    ]);
  };

  return (
    <div 
      className="App" 
      onDragOver={handleDragOver} 
      onDragLeave={handleDragLeave} 
      onDrop={handleDrop}
    >
      <Box className="chat-header">
        <Avatar src={Logo} sx={{ width: 40, height: 40 }} />
        <Typography variant="h6" className="chat-title">
          Recipe Maker AI
        </Typography>
      </Box>

      {dragging && (
        <Box className="drag-overlay">
          <Paper 
            elevation={3} 
            sx={{ 
              padding: 4, 
              backgroundColor: 'rgba(30, 41, 59, 0.9)', 
              borderRadius: 2,
              border: '2px dashed #3b82f6'
            }}
          >
            <UploadIcon sx={{ fontSize: 60, color: '#3b82f6', mb: 2 }} />
            <Typography variant="h5" sx={{ color: 'white' }}>
              Drop your image here!
            </Typography>
          </Paper>
        </Box>
      )}

      <Box className="main-container workspace-grid">
        <Box className="workspace-panel upload-panel">
          <Box className="panel-header">
            <Box className="panel-icon">
              <UploadFileIcon />
            </Box>
            <Box>
              <Typography variant="h6" className="panel-title">
                上傳食材圖片
              </Typography>
              <Typography className="panel-subtitle">
                一次可上傳最多 5 張圖片
              </Typography>
            </Box>
          </Box>

          <Typography className="upload-status" variant="subtitle1">
            {uploadedImageCount > 0 ? `已上傳 ${uploadedImageCount} 張圖片` : "尚未上傳圖片"}
          </Typography>

          {ingredients.length > 0 && (
            <Typography className="upload-ingredients">
              已辨識食材：{ingredients.join("、")}
            </Typography>
          )}

          <Typography className="panel-description">
            選擇圖片後會自動上傳，成功後這裡會顯示張數與所有縮圖預覽。
          </Typography>

          <Button
            variant="contained"
            onClick={openImagePicker}
            className="upload-button panel-button"
            startIcon={<AddPhotoAlternateIcon />}
            disableElevation
          >
            選擇圖片
          </Button>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleFileChange}
            hidden
          />

          <Box className="upload-preview">
            {uploadedImagePreviews.length > 0 ? (
              <Box className="upload-preview-grid">
                {uploadedImagePreviews.map((previewUrl, index) => (
                  <Box key={previewUrl} className="upload-preview-item">
                    <img
                      src={previewUrl}
                      alt={`Uploaded ingredient ${index + 1}`}
                      className="upload-preview-thumb"
                    />
                    <Typography variant="caption" className="upload-preview-label">
                      第 {index + 1} 張
                    </Typography>
                  </Box>
                ))}
              </Box>
            ) : (
              <Box className="panel-empty-state">
                <Typography variant="body2">上傳後會在這裡顯示第一張圖片預覽</Typography>
              </Box>
            )}
          </Box>

          {ingredients.length > 0 && (
            <Box className="ingredient-editor">
              <Typography variant="subtitle2" className="ingredient-editor-title">
                辨識到的食材
              </Typography>
              <Box className="ingredient-items">
                {modifiedIngredients.map((ingredient, index) => (
                  <Box key={index} className="ingredient-item">
                    <TextField
                      value={ingredient}
                      onChange={(e) => handleIngredientChange(e, index)}
                      fullWidth
                      variant="outlined"
                      label={`食材 ${index + 1}`}
                      margin="dense"
                      InputProps={{
                        sx: { color: "white" },
                      }}
                    />
                    <IconButton
                      onClick={() => handleRemoveIngredient(index)}
                      size="small"
                      className="ingredient-delete-button"
                    >
                      <DeleteIcon />
                    </IconButton>
                  </Box>
                ))}
              </Box>
              <Box className="panel-actions">
                <Button
                  variant="outlined"
                  startIcon={<AddIcon />}
                  onClick={handleAddIngredient}
                  className="panel-outline-button"
                >
                  新增食材
                </Button>
                <Button
                  variant="contained"
                  className="generate-button"
                  onClick={handleGenerateRecipe}
                  disableElevation
                >
                  生成食譜
                </Button>
              </Box>
            </Box>
          )}
        </Box>

        <Box className="workspace-panel text-panel">
          <Box className="panel-header">
            <Box className="panel-icon secondary">
              <EditNoteIcon />
            </Box>
            <Box>
              <Typography variant="h6" className="panel-title">
                輸入文字
              </Typography>
              <Typography className="panel-subtitle">
                可以切換食材清單或一般提問
              </Typography>
            </Box>
          </Box>

          <Box className="mode-toggle">
            <Button
              variant={inputMode === "text" ? "contained" : "outlined"}
              onClick={() => setInputMode("text")}
              className={`mode-toggle-button ${inputMode === "text" ? "active" : ""}`}
              disableElevation
            >
              食材文字
            </Button>
            <Button
              variant={inputMode === "image" ? "contained" : "outlined"}
              onClick={() => setInputMode("image")}
              className={`mode-toggle-button ${inputMode === "image" ? "active" : ""}`}
              disableElevation
            >
              一般提問
            </Button>
          </Box>

          {inputMode === "text" ? (
            <TextField
              fullWidth
              multiline
              minRows={7}
              variant="outlined"
              placeholder="請輸入食材，例如：番茄、雞蛋、洋蔥、豆腐"
              value={ingredientText}
              onChange={(e) => {
                setIngredientText(e.target.value);
                setInputMode("text");
              }}
              inputRef={textInputRef}
              className="panel-input"
              InputProps={{
                sx: {
                  color: "white",
                  "&::placeholder": {
                    color: "rgba(255, 255, 255, 0.7)",
                  },
                },
              }}
            />
          ) : (
            <TextField
              fullWidth
              multiline
              minRows={7}
              variant="outlined"
              placeholder="Ask about recipes, cooking tips, or ingredients..."
              value={userQuery}
              onChange={(e) => setUserQuery(e.target.value)}
              className="panel-input"
              InputProps={{
                sx: {
                  color: "white",
                  "&::placeholder": {
                    color: "rgba(255, 255, 255, 0.7)",
                  },
                },
              }}
            />
          )}

          <Box className="panel-actions">
            <Button
              variant="contained"
              onClick={() => handleChatQuerySubmit(false)}
              className="panel-primary-button"
              disableElevation
              startIcon={<SendIcon />}
            >
              送出
            </Button>
            <Button
              variant="contained"
              onClick={() => handleChatQuerySubmit(true)}
              className="panel-secondary-button"
              disableElevation
              startIcon={<AutoAwesomeIcon />}
            >
              生成餐點圖
            </Button>
          </Box>
        </Box>

        <Box className="workspace-panel chat-panel">
          <Box className="panel-header">
            <Avatar src={BotLogo} className="panel-avatar" />
            <Box>
              <Typography variant="h6" className="panel-title">
                聊天紀錄
              </Typography>
              <Typography className="panel-subtitle">
                {chatHistory.length > 0 ? `已累積 ${chatHistory.length} 則對話` : "小廚師會在這裡保留對話內容"}
              </Typography>
            </Box>
          </Box>

          <Box className="chat-stream">
            {chatHistory.map((msg, index) => (
              <Box key={index} className={`chat-bubble ${msg.isUser ? "user" : "bot"}`}>
                {!msg.isUser && <Avatar src={BotLogo} className="bot-avatar" />}
                <Box className="chat-content">
                  {msg.isCode ? (
                    <SyntaxHighlighter language="javascript" style={dark}>
                      {msg.content}
                    </SyntaxHighlighter>
                  ) : msg.isHtml ? (
                    <div dangerouslySetInnerHTML={{ __html: msg.content }} />
                  ) : (
                    <Typography>{msg.content}</Typography>
                  )}
                </Box>
              </Box>
            ))}
            {loading && (
              <Box className="loading-spinner-container">
                <img src={BotLogo} alt="Logo" className="logo" />
                <div className="dot"></div>
                <div className="dot"></div>
                <div className="dot"></div>
              </Box>
            )}
          </Box>
        </Box>

        <Box className="workspace-panel image-panel">
          <Box className="panel-header">
            <Box className="panel-icon generate">
              <AutoAwesomeIcon />
            </Box>
            <Box>
              <Typography variant="h6" className="panel-title">
                餐點圖
              </Typography>
              <Typography className="panel-subtitle">
                上傳圖片或輸入文字後即可生成
              </Typography>
            </Box>
          </Box>

          <Box className="image-preview-panel">
            {generatedImage ? (
              <Box sx={{ width: "100%" }}>
                <img src={generatedImage} alt="Generated dish" className="uploaded-image" />
                {generatedImagePrompt && (
                  <Typography variant="caption" sx={{ display: "block", mt: 1, color: "#cbd5e1" }}>
                    {generatedImagePrompt}
                  </Typography>
                )}
              </Box>
            ) : uploadedImage ? (
              <img src={uploadedImage} alt="Uploaded" className="uploaded-image" />
            ) : (
              <Box className="image-placeholder generate-placeholder">
                <AutoAwesomeIcon sx={{ fontSize: 60, color: "#f59e0b", mb: 2 }} />
                <Typography variant="h6" className="placeholder-text">
                  先完成上傳或輸入，再生成餐點圖
                </Typography>
                <Typography
                  variant="body2"
                  sx={{ color: "#cbd5e1", maxWidth: 260, mb: 2, lineHeight: 1.6 }}
                >
                  這裡只保留生成動作，不再提供第二個上傳入口。
                </Typography>
              </Box>
            )}
          </Box>

          <Button
            variant="contained"
            onClick={() => handleChatQuerySubmit(true)}
            className="upload-button generate-action-button panel-button"
            startIcon={<AutoAwesomeIcon />}
            disableElevation
            disabled={loading || (!ingredientText.trim() && ingredients.length === 0 && !userQuery.trim())}
          >
            生成餐點圖
          </Button>
        </Box>
      </Box>
    </div>
  );
}

export default App;