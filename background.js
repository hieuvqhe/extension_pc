/**
 * AI Order Filler cho Pancake - Background Service Worker
 * 
 * Chức năng chính:
 * 1. Lắng nghe message từ content.js
 * 2. Gọi API OpenAI/Gemini để phân tích tin nhắn
 * 3. Trích xuất thông tin đơn hàng từ AI
 * 4. Gửi kết quả về content.js để tự động điền form
 */

// Cấu hình API endpoints
const API_CONFIG = {
  openai: {
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'gpt-4o-mini', // Model rẻ và nhanh
    defaultModel: 'gpt-3.5-turbo'
  },
  gemini: {
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    model: 'gemini-2.5-flash' // Gemini 2.5 Flash - model mới nhất
  }
};

// Template prompt chuẩn cho AI (được tối ưu dựa trên UI Pancake thực tế)
const PROMPT_TEMPLATE = `Bạn là trợ lý AI chuyên trích xuất thông tin đơn hàng từ chat Pancake.

🎯 NHIỆM VỤ:
Phân tích hội thoại giữa Shop và Khách hàng, trích xuất chính xác:
1. Địa chỉ giao hàng (chi tiết, đầy đủ)
2. Mẫu/Con giáp khách chọn (nếu có)
3. Đơn giá từ tin nhắn chốt đơn

⚠️ LƯU Ý QUAN TRỌNG:
- Pancake đã tự động điền tên khách hàng và số điện thoại → BẠN KHÔNG cần extract
- Tên sản phẩm: SẼ ĐƯỢC LẤY TỪ 5 TIN NHẮN ĐẦU → BẠN KHÔNG cần extract productName

📋 QUY TẮC TRÍCH XUẤT:

**1. ĐỊA CHỈ:**
- QUAN TRỌNG: Phải CHUẨN HÓA thành địa chỉ CŨ (TRƯỚC SÁP NHẬP hành chính)
- Đầy đủ 4-5 cấp: Số nhà/Đường, Xã/Phường/Thị trấn, Huyện/Quận/Thành phố, Tỉnh/Thành phố
- SƯY LUẬN và BỔ SUNG thông tin địa chỉ còn thiếu dựa trên kiến thức địa lý Việt Nam CŨ
- Viết HOA đầu mỗi từ, chuẩn hóa địa danh theo tên CŨ
- Có thể tham khảo ở trang https://sapnhap.bando.com.vn/
- Luôn xử lý BẤT KỲ địa chỉ nào được detect, không bỏ qua địa chỉ "mơ hồ"
- VD Input: "trung tâm đăng kiểm km 2 / phường đa mai/ thànk phố bắc giang"
- VD Output: "Km 2, đường Thân Nhân Trung, phường Đa Mai, thành phố Bắc Giang, tỉnh Bắc Giang"
- VD Input: "ấp 9/4 xã hưng lộc thống nhất đồng nai"
- VD Output: "Ấp 9/4, Xã Hưng Lộc, Huyện Thống Nhất, Đồng Nai"
- Chỉ đặt address = null nếu KHÔNG CÓ BẤT KỲ thông tin địa chỉ nào

**2. MẪU/CON GIÁP (NHIỀU SẢN PHẨM):**
- Khách có thể đặt NHIỀU MẪU cùng lúc: "1 cái 500, 1 cái tuổi thìn"
- PHẢI trích xuất TẤT CẢ các mẫu thành ARRAY
- Mỗi mẫu CHUYỂN ĐỔI sang HÁN VIỆT (nếu là con giáp):
  + Tý = chuột
  + Sửu = trâu
  + Dần = hổ/cọp
  + Mão = mèo/thỏ
  + Thìn = rồng
  + Tỵ = rắn
  + Ngọ = ngựa
  + Mùi = dê
  + Thân = khỉ
  + Dậu = gà
  + Tuất = chó/cẩu
  + Hợi = lợn/heo
- VD: "1 cái 500, 1 cái con dê" → ["500", "MÙI"]
- VD: "ốp lưng con khỉ" → ["THÂN"]
- VD: "2 cái tuổi thìn và 1 cái màu đen" → ["THÌN", "ĐEN"]
- Nếu không phải con giáp (VD: "500", "màu đỏ") → giữ nguyên văn
- Nếu không tìm thấy → patterns = []

**3. ĐỚN GIÁ:**
- Tìm trong tin nhắn CHỐT ĐƠN của shop (thường chứa "shop chốt", "tổng", "đơn")
- VD: "Shop chốt đơn của a/c 1 ốp lưng tổng 99k" → 99000
- VD: "Tổng cộng: 140k" → 140000
- VD: "2 ốp 160k" → 160000
- Chuyển k/K thành 000: 99k = 99000
- Nếu không tìm thấy → price = null

⚠️ TRÁNH SAI LẦM:
- KHÔNG lấy địa chỉ Facebook/Instagram
- KHÔNG lấy câu hỏi "có màu gì", "ship được không"
- CHỈ lấy khi khách CHỐT ĐƠN rõ ràng (có địa chỉ chi tiết)
- Bao da: Sản phẩm loại này KHÔNG trừ phí ship 10k

📦 TÊN SẢN PHẨM TỪ UI:
{{PRODUCT_NAME}}

📦 TÊN SẢN PHẨM TỪ CONTENT.JS:
{{PRODUCT_NAME_FROM_CONTENT}}

📩 ĐOẠN HỘI THOẠI:
{{MESSAGES}}

✅ OUTPUT YÊU CẦU:
Trả về JSON thuần túy (KHÔNG có \`\`\`json, KHÔNG giải thích):

{
  "address": "Địa chỉ đầy đủ 4-5 cấp hoặc null",
  "patterns": ["ARRAY các mẫu/con giáp HÁN VIỆT"],
  "price": "Số tiền (VD: 99000) hoặc null"
}

VD Output:
{
  "address": "Km 2, đường Thân Nhân Trung, phường Đa Mai, thành phố Bắc Giang, tỉnh Bắc Giang",
  "patterns": ["MÙI"],
  "price": "99000"
}`;


/**
 * Lắng nghe message từ content script
 */
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('[Background] Nhận được message:', request.action);

  if (request.action === 'analyze_messages') {
    // Xử lý phân tích tin nhắn bằng AI
    handleAnalyzeMessages(request.data, sender.tab.id)
      .then(result => {
        sendResponse({ success: true, orderData: result });
      })
      .catch(error => {
        console.error('[Background] Lỗi khi phân tích:', error);
        sendResponse({ success: false, error: error.message });
      });
    
    // Return true để giữ message channel mở (async response)
    return true;
  }

  if (request.action === 'save_settings') {
    // Lưu cài đặt API key
    chrome.storage.sync.set({
      apiProvider: request.data.provider,
      apiKey: request.data.apiKey,
      autoFill: request.data.autoFill || true
    }, () => {
      console.log('[Background] Đã lưu cài đặt');
      sendResponse({ success: true });
    });
    return true;
  }

  if (request.action === 'get_settings') {
    // Lấy cài đặt
    chrome.storage.sync.get(['apiProvider', 'apiKey', 'autoFill'], (result) => {
      sendResponse({ success: true, settings: result });
    });
    return true;
  }
});

/**
 * Xử lý phân tích tin nhắn bằng AI
 */
async function handleAnalyzeMessages(data, tabId) {
  console.log('[Background] Bắt đầu phân tích tin nhắn...');
  
  // Lấy cài đặt API
  const settings = await getSettings();
  
  if (!settings.apiKey) {
    throw new Error('Chưa cấu hình API Key. Vui lòng mở popup để cài đặt.');
  }

  // BƯớc 1: Nếu có ảnh trong tin nhắn cuối, đọc ảnh bằng AI Vision trước
  // Tạm thời vô hiệu hóa phân tích ảnh bằng AI theo yêu cầu
  let productCodeFromImage = null;
  // if (data.recentImages && data.recentImages.length > 0) {
  //   console.log(`[Background] 🖼️ Tìm thấy ${data.recentImages.length} ảnh, đang đọc bằng AI Vision...`);
  //   try {
  //     productCodeFromImage = await analyzeImagesForProductCode(settings, data.recentImages);
  //     if (productCodeFromImage) {
  //       console.log('[Background] ✅ AI Vision đã đọc được mã sản phẩm từ ảnh:', productCodeFromImage);
  //     }
  //   } catch (error) {
  //     console.warn('[Background] ⚠️ Lỗi khi đọc ảnh:', error.message);
  //     // Không throw error, tiếp tục phân tích tin nhắn
  //   }
  // }

  // BƯớc 2: Chuẩn bị prompt
  const prompt = preparePrompt(data, productCodeFromImage);
  console.log('[Background] Prompt đã chuẩn bị:', prompt.substring(0, 200) + '...');

  // BƯớc 3: Gọi AI API để phân tích tin nhắn
  let aiResult;
  if (settings.apiProvider === 'gemini') {
    aiResult = await callGeminiAPI(settings.apiKey, prompt);
  } else {
    // Mặc định dùng OpenAI
    aiResult = await callOpenAIAPI(settings.apiKey, prompt);
  }

  console.log('[Background] Kết quả từ AI:', aiResult);

  // BƯớc 4: Validate và làm sạch dữ liệu, ghép product_note
  const cleanedData = cleanOrderData(aiResult, data.productNameFromDOM, productCodeFromImage, data.messages);
  
  return cleanedData;
}

/**
 * Chuẩn bị prompt từ dữ liệu tin nhắn
 */
function preparePrompt(data, productCodeFromImage = null) {
  // Format tin nhắn
  const messagesText = data.formattedText || data.messages.map(msg => {
    const prefix = msg.sender === 'customer' ? '[Khách]' : '[Shop]';
    let text = `${prefix}: ${msg.text}`;
    if (msg.phone) text += ` [SĐT: ${msg.phone}]`;
    return text;
  }).join('\n');

  // Tên sản phẩm từ content.js (đã được xử lý ưu tiên 5 tin nhắn đầu)
  const productNameFromContent = data.productNameFromDOM || 'Không xác định';

  // Thêm thông tin mã sản phẩm từ ảnh (nếu có)
  const imageInfo = productCodeFromImage 
    ? `\n\n🖼️ MÃ SẢN PHẨM TỪ ẢNH (AI Vision đã đọc):\n${productCodeFromImage}\n(Chú ý: Nếu tin nhắn không chứa thông tin sản phẩm rõ ràng, hãy dùng mã này làm productName)`
    : '';

  console.log('[Background] 📝 Tin nhắn gửi cho AI:', messagesText);
  console.log('[Background] 📦 Tên sản phẩm từ content.js:', productNameFromContent);
  if (productCodeFromImage) {
    console.log('[Background] 🖼️ Mã sản phẩm từ ảnh:', productCodeFromImage);
  }

  // Thay thế placeholder trong template
  return PROMPT_TEMPLATE
    .replace('{{MESSAGES}}', messagesText + imageInfo)
    .replace('{{PRODUCT_NAME_FROM_CONTENT}}', productNameFromContent);
}

/**
 * Phân tích ảnh để lấy mã sản phẩm (AI Vision)
 * @param {object} settings - API settings
 * @param {Array} images - Danh sách ảnh với URL
 * @returns {string|null} - Mã sản phẩm hoặc null
 */
async function analyzeImagesForProductCode(settings, images) {
  if (!images || images.length === 0) return null;
  
  // Chỉ lấy tối đa 3 ảnh cuối cùng để tiết kiệm API cost
  const recentImages = images.slice(-3);
  
  console.log(`[Background] 🖼️ Đang phân tích ${recentImages.length} ảnh...`);
  
  // Prompt cho AI Vision
  const visionPrompt = `Bạn là trợ lý trích xuất mã sản phẩm từ ảnh.

🎯 NHIỆM VỤ:
Phân tích ảnh và tìm MÃ/TÊN SẢN PHẨM (thường nằm ở góc trái dưới cùng hoặc tiêu đề).

📋 QUY TẮC:
1. Tìm text IN HOA hoặc nổi bật nhất (VD: "IPHONE 15 PLUS", "SAMSUNG A54")
2. Bỏ qua các text như: "Giá", "Màu", "Size", "Số lượng"
3. Nếu có nhiều sản phẩm → lấy tất cả và ngăn cách bằng dấu phẩy
4. Nếu không tìm thấy → trả về "KHÔNG TÌM THẤY"

✅ OUTPUT: Chỉ trả về MÃ SẢN PHẨM (hoặc "KHÔNG TÌM THẤY"), KHÔNG giải thích.

VD Output:
IPHONE 15 PLUS
SAMSUNG GALAXY A54 5G
KHÔNG TÌM THẤY`;

  try {
    let result;
    
    // if (settings.apiProvider === 'gemini') {
    //   // Gemini Vision API
    //   result = await callGeminiVisionAPI(settings.apiKey, visionPrompt, recentImages);
    // } else {
    //   // OpenAI Vision API (GPT-4o)
    //   result = await callOpenAIVisionAPI(settings.apiKey, visionPrompt, recentImages);
    // }
    
    // Làm sạch kết quả
    const cleanResult = result.trim().toUpperCase();
    
    if (cleanResult === 'KHÔNG TÌM THẤY' || cleanResult.length < 3) {
      return null;
    }
    
    return cleanResult;
    
  } catch (error) {
    console.error('[Background] Lỗi khi phân tích ảnh:', error);
    return null;
  }
}

/**
 * Gọi OpenAI Vision API (GPT-4o)
 */
async function callOpenAIVisionAPI(apiKey, prompt, images) {
  console.log('[Background] Đang gọi OpenAI Vision (GPT-4o)...');
  
  // Chuẩn bị content với ảnh
  const content = [
    {
      type: 'text',
      text: prompt
    }
  ];
  
  // Thêm các ảnh vào content
  images.forEach(img => {
    content.push({
      type: 'image_url',
      image_url: {
        url: img.url,
        detail: 'high' // Độ phân giải cao để đọc text rõ hơn
      }
    });
  });
  
  const response = await fetch(API_CONFIG.openai.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: 'gpt-4o', // GPT-4o hỗ trợ vision
      messages: [
        {
          role: 'user',
          content: content
        }
      ],
      max_tokens: 300,
      temperature: 0.1
    })
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(`OpenAI Vision API Error: ${error.error?.message || response.statusText}`);
  }
  
  const result = await response.json();
  console.log('[Background] OpenAI Vision response:', result);
  
  return result.choices[0].message.content;
}

/**
 * Gọi Gemini Vision API
 */
async function callGeminiVisionAPI(apiKey, prompt, images) {
  console.log('[Background] Đang gọi Gemini Vision API...');
  
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-exp:generateContent?key=${apiKey}`;
  
  // Chuẩn bị parts với text và ảnh
  const parts = [
    {
      text: prompt
    }
  ];
  
  // Thêm ảnh vào parts (cần convert URL thành base64 hoặc dùng inline data)
  // Gemini hỗ trợ cả URL và base64
  for (const img of images) {
    try {
      // Fetch ảnh và convert sang base64
      const imgResponse = await fetch(img.url);
      const blob = await imgResponse.blob();
      const base64 = await blobToBase64(blob);
      
      // Lấy mime type
      const mimeType = blob.type || 'image/jpeg';
      
      parts.push({
        inline_data: {
          mime_type: mimeType,
          data: base64.split(',')[1] // Bỏ prefix "data:image/jpeg;base64,"
        }
      });
    } catch (error) {
      console.warn('[Background] Không thể load ảnh:', img.url, error);
    }
  }
  
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      contents: [
        {
          parts: parts
        }
      ],
      generationConfig: {
        temperature: 0.1,
        maxOutputTokens: 300
      }
    })
  });
  
  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Gemini Vision API Error: ${error.error?.message || response.statusText}`);
  }
  
  const result = await response.json();
  console.log('[Background] Gemini Vision response:', result);
  
  return result.candidates[0].content.parts[0].text;
}

/**
 * Helper: Convert Blob to Base64
 */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * Gọi OpenAI API
 */
async function callOpenAIAPI(apiKey, prompt) {
  console.log('[Background] Đang gọi OpenAI API...');

  const response = await fetch(API_CONFIG.openai.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: API_CONFIG.openai.model,
      messages: [
        {
          role: 'system',
          content: 'Bạn là một trợ lý trích xuất dữ liệu đơn hàng. Chỉ trả về JSON thuần túy, không thêm markdown hay giải thích.'
        },
        {
          role: 'user',
          content: prompt
        }
      ],
      temperature: 0.3, // Giảm nhiệt độ để output ổn định hơn
      response_format: { type: 'json_object' } // Bắt buộc trả về JSON
    })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`OpenAI API Error: ${error.error?.message || response.statusText}`);
  }

  const result = await response.json();
  console.log('[Background] OpenAI response:', result);

  // Parse JSON từ response
  const content = result.choices[0].message.content;
  return JSON.parse(content);
}

/**
 * Gọi Google Gemini API
 */
async function callGeminiAPI(apiKey, prompt) {
  console.log('[Background] Đang gọi Gemini 2.0 Flash API...');

  const url = `${API_CONFIG.gemini.endpoint}?key=${apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              text: prompt
            }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1, // Giảm xuống 0.1 để trích xuất dữ liệu chính xác hơn
        responseMimeType: 'application/json' // Tính năng mới của Gemini 2.0: Bắt buộc trả JSON
      }
    })
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(`Gemini API Error: ${error.error?.message || response.statusText}`);
  }

  const result = await response.json();
  console.log('[Background] Gemini 2.0 response:', result);

  // Parse JSON từ response
  const content = result.candidates[0].content.parts[0].text;
  
  // Với responseMimeType: 'application/json', Gemini 2.0 trả về JSON thuần túy (không cần clean markdown)
  return JSON.parse(content);
}

/**
 * Làm sạch và validate dữ liệu đơn hàng
 */
function cleanOrderData(data, productNameFromDOM, productCodeFromImage = null, messages = []) {
  // Chuẩn hóa địa chỉ (đã được AI format chuẩn)
  // Không validate địa chỉ nữa - để AI xử lý tất cả

  // Ghép product_note từ productNameFromDOM + patterns (NHIỀU)
  // Format: "IPHONE 15 PLUS-500, THÌN" để content.js parse thành array
  
  // productNameFromDOM giờ đã là kết quả từ 5 tin nhắn đầu (content.js đã xử lý)
  // Ưu tiên: Content.js tìm được > AI extract > Ảnh
  const finalProductName = productNameFromDOM || data.productName || productCodeFromImage;
  
  if (finalProductName && data.patterns && data.patterns.length > 0) {
    // Nối các pattern bằng dấu phẩy
    const patternString = data.patterns.join(', '); // "500, THÌN"
    data.product_note = `${finalProductName}--${patternString}`;
    console.log('[Background] ✅ Product note (nhiều mẫu):', data.product_note);
  } else if (finalProductName && data.pattern) {
    // Backward compatibility: nếu AI trả về pattern (string) thay vì patterns (array)
    data.product_note = `${finalProductName}--${data.pattern}`;
    console.log('[Background] ✅ Product note (1 mẫu):', data.product_note);
  } else if (finalProductName) {
    // Chỉ có tên sản phẩm, không có pattern
    data.product_note = finalProductName;
  } else {
    console.warn('[Background] ⚠️ Không có tên sản phẩm, nhưng vẫn giữ giá để điền!');
    data.product_note = null; // Vẫn để null để content.js biết không có sản phẩm
  }
  
  // Lưu lại productNameFromDOM để content.js sử dụng (ưu tiên AI extract nếu DOM không có)
  data.productNameFromDOM = finalProductName;

  // Chuẩn hóa price (đảm bảo là số)
  if (data.price) {
    // Chuyển về string rồi parse
    const priceStr = String(data.price).replace(/[^\d]/g, '');
    let price = priceStr ? parseInt(priceStr) : null;
    
    // Tự động trừ phí ship 10k nếu KHÔNG phải Bao da
    // Kiểm tra trong tin nhắn có chứa "Bao da" không
    if (price && messages && messages.length > 0) {
      const hasBaoDa = messages.some(msg => 
        msg.sender === 'shop' && msg.text && msg.text.toLowerCase().includes('bao da')
      );
      
      if (!hasBaoDa) {
        // Không phải Bao da → trừ 10k phí ship
        price -= 10000;
        console.log('[Background] 📦 Không phải Bao da, đã trừ 10k phí ship:', price);
      } else {
        console.log('[Background] 📦 Là Bao da, giữ nguyên giá:', price);
      }
    }
    
    data.price = price;
  }

  // Loại bỏ các field không cần thiết
  delete data.pattern; // Đã ghép vào product_note rồi

  // Loại bỏ các field null/empty
  Object.keys(data).forEach(key => {
    if (data[key] === null || data[key] === 'null' || data[key] === '') {
      delete data[key];
    }
  });

  return data;
}

/**
 * Badge notification
 */
function updateBadge(text, color = '#4CAF50') {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
  
  // Tự động xóa badge sau 3s
  setTimeout(() => {
    chrome.action.setBadgeText({ text: '' });
  }, 3000);
}

/**
 * Lấy cài đặt từ storage
 */
async function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(['apiProvider', 'apiKey', 'autoFill'], (result) => {
      resolve({
        apiProvider: result.apiProvider || 'openai',
        apiKey: result.apiKey || '',
        autoFill: result.autoFill !== false // Mặc định true
      });
    });
  });
}

// Log khi service worker được khởi tạo
console.log('[Background] AI Order Filler service worker đã được khởi tạo');

// Lắng nghe khi extension được cài đặt/cập nhật
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === 'install') {
    console.log('[Background] Extension được cài đặt lần đầu');
    // Mở trang setup
    chrome.tabs.create({
      url: chrome.runtime.getURL('popup.html')
    });
  } else if (details.reason === 'update') {
    console.log('[Background] Extension được cập nhật');
  }
});
