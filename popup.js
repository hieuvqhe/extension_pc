// popup.js - Quản lý cấu hình API Key

// Thay đổi link khi chọn provider khác
document.getElementById('providerSelect').addEventListener('change', (e) => {
  const provider = e.target.value;
  const apiInfo = document.getElementById('apiInfo');
  
  if (provider === 'openai') {
    apiInfo.innerHTML = 'Lấy key tại: <a href="https://platform.openai.com/api-keys" target="_blank" class="api-link">OpenAI API Keys</a>';
  } else if (provider === 'gemini') {
    apiInfo.innerHTML = 'Lấy key tại: <a href="https://aistudio.google.com/app/apikey" target="_blank" class="api-link">Google AI Studio</a>';
  }
});

// Khi mở popup, tự động load cấu hình đã lưu
document.addEventListener('DOMContentLoaded', async () => {
  try {
    // Lấy settings từ chrome storage
    const result = await chrome.storage.sync.get(['apiProvider', 'apiKey']);
    
    // Điền vào form nếu đã có
    if (result.apiProvider) {
      document.getElementById('providerSelect').value = result.apiProvider;
      
      // Cập nhật link tương ứng
      const apiInfo = document.getElementById('apiInfo');
      if (result.apiProvider === 'gemini') {
        apiInfo.innerHTML = 'Lấy key tại: <a href="https://aistudio.google.com/app/apikey" target="_blank" class="api-link">Google AI Studio</a>';
      }
    }
    
    if (result.apiKey) {
      document.getElementById('apiKeyInput').value = result.apiKey;
    }
    
  } catch (error) {
    console.error('Lỗi khi load settings:', error);
    showStatus('Lỗi khi tải cấu hình!', 'error');
  }
});

// Xử lý nút LƯU
document.getElementById('saveBtn').addEventListener('click', async () => {
  let provider = document.getElementById('providerSelect').value;
  const apiKey = document.getElementById('apiKeyInput').value.trim();
  
  // Validate
  if (!apiKey) {
    showStatus('⚠️ Vui lòng nhập API Key!', 'error');
    return;
  }
  
  // Validate format (basic check)
  if (apiKey.length < 20) {
    showStatus('⚠️ API Key không hợp lệ (quá ngắn)!', 'error');
    return;
  }
  
  // TỰ ĐỘNG PHÁT HIỆN loại API key và điều chỉnh provider
  const detectedProvider = detectAPIKeyProvider(apiKey);
  
  if (detectedProvider && detectedProvider !== provider) {
    // Tự động chuyển provider đúng
    provider = detectedProvider;
    document.getElementById('providerSelect').value = provider;
    
    // Cập nhật link
    const apiInfo = document.getElementById('apiInfo');
    if (provider === 'gemini') {
      apiInfo.innerHTML = 'Lấy key tại: <a href="https://aistudio.google.com/app/apikey" target="_blank" class="api-link">Google AI Studio</a>';
    } else {
      apiInfo.innerHTML = 'Lấy key tại: <a href="https://platform.openai.com/api-keys" target="_blank" class="api-link">OpenAI API Keys</a>';
    }
    
    showStatus(`🔄 Đã tự động chuyển sang ${provider === 'openai' ? 'OpenAI' : 'Google Gemini'}`, 'success');
    await new Promise(resolve => setTimeout(resolve, 1500));
  }
  
  try {
    // Lưu vào chrome storage
    await chrome.storage.sync.set({
      apiProvider: provider,
      apiKey: apiKey
    });
    
    // Thông báo thành công
    showStatus('✓ Đã lưu cấu hình thành công!', 'success');
    
    // Cập nhật lại trạng thái nút (để bỏ disabled)
    await checkStatus();
    
    // Test connection với API (optional)
    testAPIConnection(provider, apiKey);
    
  } catch (error) {
    console.error('Lỗi khi lưu settings:', error);
    showStatus('✗ Lỗi khi lưu: ' + error.message, 'error');
  }
});

/**
 * Tự động phát hiện loại API key dựa vào format
 */
function detectAPIKeyProvider(apiKey) {
  // OpenAI: sk-... hoặc sk-proj-...
  if (apiKey.startsWith('sk-')) {
    return 'openai';
  }
  
  // Google Gemini: AIzaSy...
  if (apiKey.startsWith('AIzaSy')) {
    return 'gemini';
  }
  
  return null; // Không nhận diện được
}

/**
 * Hiển thị thông báo status
 */
function showStatus(message, type = 'success') {
  const statusDiv = document.getElementById('status');
  statusDiv.textContent = message;
  statusDiv.className = `status ${type}`;
  statusDiv.style.display = 'block';
  
  // Tự động ẩn sau 3 giây
  setTimeout(() => {
    statusDiv.style.display = 'none';
  }, 3000);
}

/**
 * Test kết nối API (optional)
 */
async function testAPIConnection(provider, apiKey) {
  try {
    let response;
    
    if (provider === 'openai') {
      // Test OpenAI API
      response = await fetch('https://api.openai.com/v1/models', {
        headers: {
          'Authorization': `Bearer ${apiKey}`
        }
      });
    } else if (provider === 'gemini') {
      // Test Gemini 2.5 Flash API
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`;
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          contents: [{
            parts: [{ text: "Hello" }]
          }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json'
          }
        })
      });
    }
    
    if (response && response.ok) {
      console.log('✓ API connection successful!');
      showStatus('✓ Đã lưu & xác thực API thành công!', 'success');
    } else if (response) {
      console.warn('⚠️ API key có thể không hợp lệ:', response.status);
      showStatus(`⚠️ API Key đã lưu nhưng có lỗi (${response.status})`, 'error');
    }
    
  } catch (error) {
    console.error('Test API failed:', error);
    // Không hiện lỗi test vì key vẫn đã được lưu
  }
}

// Cho phép Enter để lưu
document.getElementById('apiKeyInput').addEventListener('keypress', (e) => {
  if (e.key === 'Enter') {
    document.getElementById('saveBtn').click();
  }
});

/**
 * Xử lý nút "Phân tích tin nhắn"
 */
document.getElementById('analyzeBtn').addEventListener('click', async () => {
  try {
    // Kiểm tra đã có API key chưa
    const result = await chrome.storage.sync.get(['apiKey']);
    
    if (!result.apiKey) {
      showStatus('⚠️ Vui lòng nhập API Key trước!', 'error');
      return;
    }
    
    // Lấy tab đang active
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    // Kiểm tra có phải trang Pancake không
    if (!tab.url || !tab.url.includes('pancake.vn')) {
      showStatus('⚠️ Vui lòng mở trang Pancake.vn!', 'error');
      return;
    }
    
    // Đảm bảo content script đã được inject
    showStatus('🔄 Đang khởi tạo...', 'info');
    
    try {
      // Thử inject content script nếu chưa có (trường hợp tab mở trước khi cài extension)
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });
      console.log('[Popup] Đã inject content script');
    } catch (injectError) {
      // Content script đã tồn tại hoặc lỗi inject - không sao, tiếp tục
      console.log('[Popup] Content script đã sẵn sàng hoặc lỗi inject:', injectError.message);
    }
    
    // Đợi một chút để content script khởi tạo
    await new Promise(resolve => setTimeout(resolve, 300));
    
    // Gửi message đến content script để phân tích
    showStatus('🔄 Đang phân tích tin nhắn...', 'info');
    
    chrome.tabs.sendMessage(tab.id, { action: 'get_messages' }, (response) => {
      if (chrome.runtime.lastError) {
        console.error('[Popup] Lỗi khi gửi message:', chrome.runtime.lastError);
        showStatus('✗ Lỗi kết nối. Vui lòng tải lại trang Pancake!', 'error');
        return;
      }
      
      if (response && response.status === 'processing') {
        console.log('[Popup] ✓ Đã gửi yêu cầu phân tích');
        
        // Đóng popup sau khi gửi lệnh thành công (extension vẫn chạy ngầm)
        setTimeout(() => {
          window.close();
        }, 300);
      }
    });
    
  } catch (error) {
    console.error('Lỗi khi phân tích:', error);
    showStatus('✗ Lỗi: ' + error.message, 'error');
  }
});

/**
 * Kiểm tra trạng thái khi mở popup
 */
async function checkStatus() {
  const result = await chrome.storage.sync.get(['apiKey', 'apiProvider']);
  const analyzeBtn = document.getElementById('analyzeBtn');
  
  if (!result.apiKey) {
    analyzeBtn.disabled = true;
    analyzeBtn.textContent = '⚠️ Chưa có API Key';
  } else {
    analyzeBtn.disabled = false;
    analyzeBtn.textContent = '🤖 Phân tích tin nhắn & Điền form';
  }
}

// Gọi khi load popup
document.addEventListener('DOMContentLoaded', checkStatus);
