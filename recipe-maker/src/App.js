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
import RefreshIcon from "@mui/icons-material/Refresh";
import BotLogo from "./chef-avatar.png";
import Logo from "./2.png";
import FallbackDish from "./fallback_dish.png";
import "./App.css";
import UploadIcon from "@mui/icons-material/Upload";
import { marked } from "marked";

function App() {
  const [uploadedImage, setUploadedImage] = useState(null);
  const [uploadedImagePreviews, setUploadedImagePreviews] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [modifiedIngredients, setModifiedIngredients] = useState([]);
  const [uploadedImageCount, setUploadedImageCount] = useState(0);
  const [chatHistory, setChatHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [userQuery, setUserQuery] = useState("");
  const [customDishName, setCustomDishName] = useState("");
  const [generatedImage, setGeneratedImage] = useState(null);
  const [generatedImagePrompt, setGeneratedImagePrompt] = useState("");
  const imageInputRef = useRef(null);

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
      setGeneratedImage(null);
      setGeneratedImagePrompt("");
      if (data.html) {
        addChatMessage(false, `<h4>自動食譜：</h4>${data.html}`);
      } else {
        addChatMessage(
          false,
          `<h4>辨識到的食材：</h4><ul>${detectedIngredients
            .map((ing) => `<li>${ing}</li>`)
            .join("")}</ul>`
        );
      }
      if (data.image) {
        setGeneratedImage(`data:image/png;base64,${data.image}`);
        setGeneratedImagePrompt(data.image_prompt || "");
        addChatMessage(false, "已根據上傳的食材生成餐點圖。");
      }
    } catch (err) {
      setUploadedImageCount(0);
      setUploadedImagePreviews([]);
      setUploadedImage(null);
      addChatMessage(false, "上傳圖片失敗，請重試。");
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
    if (modifiedIngredients.length === 0 || modifiedIngredients.every(i => i.trim() === "")) {
      addChatMessage(false, "未偵測到或輸入食材，請先手動新增至少一項食材再生成食譜。");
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
        throw new Error("伺服器回傳格式不正確。");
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
    
      addChatMessage(false, `<h4>生成食譜：</h4>${formattedContent}`);
    } catch (err) {
      console.error("Error generating recipe:", err.message);
      addChatMessage(false, "生成食譜失敗，請重試。");
    } finally {
      setLoading(false);
    }
  };
    
  const handleDirectChatSubmit = async () => {
    const trimmedQuery = userQuery.trim();
    if (!trimmedQuery) return;

    addChatMessage(true, trimmedQuery);
    setLoading(true);
    setUserQuery(""); // Clear immediately

    const condensedHistory = chatHistory.slice(-6).map(msg => ({
      role: msg.isUser ? "user" : "assistant",
      content: msg.content.replace(/<[^>]*>?/gm, '')
    }));

    try {
      const response = await fetch("http://127.0.0.1:8000/chatbot", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query: trimmedQuery,
          ingredients_text: modifiedIngredients.join(", "),
          input_mode: "chat",
          history: condensedHistory
        }),
      });

      if (!response.ok) {
        throw new Error("伺服器錯誤");
      }

      const data = await response.json();
      if (data.html) {
        addChatMessage(false, data.html); // Conversation reply can just be plain or html
      } else if (data.details) {
        addChatMessage(false, data.details.join("<br/>"));
      } else if (data.message) {
        addChatMessage(false, data.message);
      }
    } catch (err) {
      addChatMessage(false, `錯誤：${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleGenerateImageFromChat = async () => {
    const trimmedCustomName = customDishName.trim();
    if (!trimmedCustomName && chatHistory.length === 0) {
      addChatMessage(false, "請先輸入想生成的菜名，或開始與小廚師討論食譜再進行生成。");
      return;
    }

    setLoading(true);
    try {
      let response;
      if (trimmedCustomName) {
        response = await fetch("http://127.0.0.1:8000/generate_image_from_dish", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dish_name: trimmedCustomName }),
        });
      } else {
        const condensedHistory = chatHistory.slice(-6).map(msg => ({
          role: msg.isUser ? "user" : "assistant",
          content: msg.content.replace(/<[^>]*>?/gm, '')
        }));
        response = await fetch("http://127.0.0.1:8000/generate_image_from_history", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ history: condensedHistory }),
        });
      }

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.detail || "伺服器錯誤");
      }

      const data = await response.json();
      if (data.image) {
        setGeneratedImage(`data:image/png;base64,${data.image}`);
        setGeneratedImagePrompt(data.image_prompt || "");
        addChatMessage(false, `已經根據「${data.dish_name}」為您生成餐點圖。`);
      }
    } catch (err) {
      setGeneratedImage(FallbackDish);
      setGeneratedImagePrompt("（AI 繪圖伺服器離線，已載入模擬餐點圖）");
      addChatMessage(false, `⚠️ 餐點圖生成伺服器暫時離線。小廚師已為您載入推薦料理的示意圖！`);
    } finally {
      setLoading(false);
    }
  };

  const handleClearImage = () => {
    setGeneratedImage(null);
    setGeneratedImagePrompt("");
    setCustomDishName("");
  };

  // Remove any <img> tags that may come from Ollama hallucinations or stale blob URLs
  const sanitizeBotHtml = (html) => {
    return html
      .replace(/<img[^>]*>/gi, '')           // strip bare <img> tags
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ''); // strip markdown ![alt](url)
  };

  const addChatMessage = (isUser, content) => {
    const isCode = content.startsWith("<code>");
    const safeContent = (!isUser && !isCode) ? sanitizeBotHtml(content) : content;

    setChatHistory((prev) => [
      ...prev,
      {
        isUser,
        content: safeContent,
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
              拖曳圖片至此處上傳！
            </Typography>
          </Paper>
        </Box>
      )}

      <Box className="main-container workspace-grid">
        {/* 左側欄位1：上傳面板 */}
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

          {ingredients.length > 0 ? (
            <Typography className="upload-ingredients">
              已辨識食材：{ingredients.join("、")}
            </Typography>
          ) : uploadedImageCount > 0 ? (
            <Typography className="upload-ingredients" style={{ color: '#f59e0b' }}>
              無法自動辨識食材，請在下方手動新增。
            </Typography>
          ) : null}

          <Typography className="panel-description">
            選擇圖片後會自動上傳，成功後這裡會顯示預覽。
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
                <Typography variant="body2">上傳後顯示預覽</Typography>
              </Box>
            )}
          </Box>
        </Box>

        {/* 左側欄位2：食材面板 */}
        <Box className="workspace-panel ingredient-panel">
          <Box className="panel-header">
            <Box className="panel-icon secondary">
              <EditNoteIcon />
            </Box>
            <Box>
              <Typography variant="h6" className="panel-title">
                確認與新增食材
              </Typography>
              <Typography className="panel-subtitle">
                若 YOLO 辨識失敗或遺漏可手動編輯
              </Typography>
            </Box>
          </Box>
          
          <Box className="ingredient-editor">
            <Box className="ingredient-items">
              {modifiedIngredients.map((ingredient, index) => (
                <Box key={index} className="ingredient-item">
                  <TextField
                    value={ingredient}
                    onChange={(e) => handleIngredientChange(e, index)}
                    fullWidth
                    variant="outlined"
                    size="small"
                    placeholder={`食材 ${index + 1}`}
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
              {modifiedIngredients.length === 0 && (
                <Typography variant="body2" sx={{ color: '#94a3b8', mt: 1, mb: 1 }}>
                  目前無食材，請點擊新增加入。
                </Typography>
              )}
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
                className="generate-button panel-primary-button"
                onClick={handleGenerateRecipe}
                disableElevation
              >
                生成食譜
              </Button>
            </Box>
          </Box>
        </Box>

        {/* 中央欄位：聊天記錄 */}
        <Box className="workspace-panel chat-panel">
          <Box className="panel-header">
            <Avatar src={BotLogo} className="panel-avatar" />
            <Box>
              <Typography variant="h6" className="panel-title">
                和小廚師一起討論食譜吧！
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
                <Typography variant="body2" color="#94a3b8">小廚師正在思考中...</Typography>
              </Box>
            )}
          </Box>

          {/* 聊天輸入框 */}
          <Box className="chat-input-container" sx={{ display: 'flex', gap: '0.5rem', mt: 1 }}>
            <TextField
              fullWidth
              size="small"
              variant="outlined"
              placeholder="在此輸入問題，讓小廚師與 Ollama 互動回答..."
              value={userQuery}
              onChange={(e) => {
                setUserQuery(e.target.value);
              }}
              onKeyPress={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleDirectChatSubmit();
                }
              }}
              InputProps={{
                sx: { 
                  color: "white", 
                  backgroundColor: "#334155", 
                  borderRadius: "0.75rem", 
                  "&::placeholder": { color: "rgba(255, 255, 255, 0.5)" } 
                }
              }}
            />
            <IconButton 
              color="primary" 
              onClick={() => handleDirectChatSubmit()}
              disabled={loading || !userQuery.trim()}
              sx={{ 
                backgroundColor: "#3b82f6", 
                color: "white", 
                "&:hover": { backgroundColor: "#2563eb" }, 
                "&.Mui-disabled": { backgroundColor: "rgba(59, 130, 246, 0.5)", color: "rgba(255, 255, 255, 0.5)" },
                borderRadius: "0.75rem" 
              }}
            >
              <SendIcon />
            </IconButton>
          </Box>
        </Box>

        {/* 右側欄位：圖片生成結果 */}
        <Box className="workspace-panel image-panel">
          <Box className="panel-header">
            <Box className="panel-icon generate">
              <AutoAwesomeIcon />
            </Box>
            <Box>
              <Typography variant="h6" className="panel-title">
                餐點圖預覽
              </Typography>
              <Typography className="panel-subtitle">
                上傳或輸入後即可生成
              </Typography>
            </Box>
          </Box>

          <Box className="image-preview-panel">
            {generatedImage ? (
              <Box sx={{ width: "100%", textAlign: "center" }}>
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
                <Typography variant="body1" className="placeholder-text" color="#cbd5e1">
                  先完成上傳或輸入<br />再生成餐點圖
                </Typography>
              </Box>
            )}
          </Box>

          <TextField
            fullWidth
            size="small"
            variant="outlined"
            placeholder="輸入自訂菜名（如：牛肉麵）"
            value={customDishName}
            onChange={(e) => setCustomDishName(e.target.value)}
            InputProps={{
              sx: { 
                color: "white", 
                backgroundColor: "#334155", 
                borderRadius: "0.75rem",
                "&::placeholder": { color: "rgba(255, 255, 255, 0.5)" } 
              }
            }}
            sx={{ mb: 1 }}
          />

          <Box sx={{ display: "flex", gap: 1.5, mt: 1.25, width: "100%" }}>
            <Button
              variant="contained"
              onClick={handleGenerateImageFromChat}
              className="upload-button generate-action-button panel-button"
              startIcon={<AutoAwesomeIcon />}
              disableElevation
              disabled={loading}
              sx={{ flex: 1, mt: 0, width: "auto" }}
            >
              生成餐點圖
            </Button>
            <Button
              variant="outlined"
              onClick={handleClearImage}
              className="upload-button panel-outline-button panel-button"
              startIcon={<RefreshIcon />}
              disableElevation
              disabled={loading}
              sx={{ 
                flex: 1, 
                mt: 0,
                width: "auto",
                borderColor: "#ef4444 !important",
                color: "#fca5a5 !important",
                "&:hover": {
                  backgroundColor: "rgba(239, 68, 68, 0.08) !important",
                  borderColor: "#f87171 !important"
                }
              }}
            >
              清除圖片
            </Button>
          </Box>
        </Box>
      </Box>
    </div>
  );
}

export default App;