/**
 * AI Order Filler cho Pancake - Content Script
 * 
 * Chức năng chính:
 * 1. Tự động phát hiện vùng chat container
 * 2. Trích xuất N tin nhắn cuối cùng (mặc định 20-30)
 * 3. Phân biệt tin nhắn từ khách hàng vs shop
 * 4. Gửi dữ liệu về background.js để phân tích bằng AI
 */

// Kiểm tra xem script đã được load chưa để tránh inject nhiều lần
if (typeof window.pancakeAILoaded === 'undefined') {
  window.pancakeAILoaded = true;
  console.log('[Pancake AI] Đang khởi tạo content script...');

class PancakeChatReader {
  constructor() {
    this.maxMessages = 30; // Số tin nhắn tối đa cần lấy
    this.chatContainer = null;
    this.observer = null;
    this.lastProcessedTime = 0;
    this.debounceDelay = 1000; // 1 giây
    this.isProcessing = false; // Flag để tránh gọi API nhiều lần
    this.lastAICallTime = 0; // Timestamp lần gọi AI cuối
    this.aiCallCooldown = 5000; // 5 giây cooldown giữa các lần gọi AI
    
    // Selector chính xác cho Pancake
    this.selectors = {
      // Container chứa toàn bộ chat
      chatContainer: '#message-col-list',
      messageList: '.message-list, .virtual-scroll',
      
      // Từng tin nhắn
      messageElement: '.inbox-message-ele',
      
      // Phân biệt người gửi
      customerMessage: '.media-current-customer',
      shopMessage: '.media-current-user',
      
      // Nội dung text
      messageText: '.message-text-ele',
      clientMessage: '.client-message',
      pageMessage: '.page-message',
      
      // Số điện thoại (đã được Pancake detect sẵn)
      phoneTag: '.phone-tag',
      
      // Media (ảnh, file)
      mediaElement: '.message-media, .media-body img, [class*="image"]',
      
      // Form tạo đơn (theo ảnh hướng dẫn)
      createOrderButton: 'button:has-text("Tạo đơn"), button[aria-label*="Tạo"]',
      orderSidebar: '.ant-drawer-content, [class*="order-sidebar"]',
      customerNameInput: 'input[placeholder*="Họ tên"], input[placeholder*="Tên khách"]',
      customerPhoneInput: 'input[placeholder*="Số điện thoại"], input[type="tel"]',
      addressDropdown: 'div[role="combobox"] input, .ant-select-selector input',
      addressInput: 'input[placeholder*="Địa chỉ"]',
      productSearchInput: 'input[placeholder*="Tìm kiếm sản phẩm"], input[placeholder*="tên sản phẩm"]',
      productComboButton: 'button:has-text("Combo"), .ant-btn-primary',
      addProductButton: 'button[aria-label="plus"], button:has-text("+")',
      quantityInput: 'input[placeholder*="SL"], input[type="number"]',
      priceInput: 'input[placeholder*="Đơn giá"], input[placeholder*="Giá"]',
      submitOrderButton: 'button:has-text("Tạo đơn"):not([disabled])'
    }

    // Khởi tạo
    this.init();
  }

  /**
   * Khởi tạo chat reader
   */
  init() {
    console.log('[Pancake AI] Content script đã được tải');
    
    // Đợi DOM load xong
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.start());
    } else {
      this.start();
    }
  }

  /**
   * Bắt đầu quá trình theo dõi
   */
  start() {
    // Tìm chat container
    this.findChatContainer();
    
    if (this.chatContainer) {
      console.log('[Pancake AI] Đã tìm thấy chat container');
      
      // KHÔNG tự động theo dõi và phân tích - chỉ chạy khi user bấm nút
      // this.observeChat();
      // setTimeout(() => this.processMessages(), 500);
    } else {
      console.log('[Pancake AI] Chưa tìm thấy chat container, thử lại sau 2s...');
      setTimeout(() => this.start(), 2000);
    }

    // Lắng nghe message từ popup hoặc background
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'get_messages') {
        this.processMessages();
        sendResponse({ status: 'processing' });
      } else if (request.action === 'fill_order') {
        this.fillOrderForm(request.data);
        sendResponse({ status: 'filled' });
      }
      return true;
    });
  }

  /**
   * Tìm chat container chính xác cho Pancake
   */
  findChatContainer() {
    // Tìm container chính
    const container = document.querySelector(this.selectors.chatContainer);
    
    if (container) {
      this.chatContainer = container;
      console.log('[Pancake AI] ✓ Đã tìm thấy chat container #message-col-list');
      
      // Kiểm tra số lượng tin nhắn
      const messageCount = container.querySelectorAll(this.selectors.messageElement).length;
      console.log(`[Pancake AI] ✓ Phát hiện ${messageCount} tin nhắn trong container`);
    } else {
      console.warn('[Pancake AI] ✗ Không tìm thấy #message-col-list');
    }
  }

  /**
   * Theo dõi sự thay đổi trong chat container
   */
  observeChat() {
    if (!this.chatContainer) return;

    // Tạo MutationObserver để theo dõi tin nhắn mới
    this.observer = new MutationObserver((mutations) => {
      const now = Date.now();
      
      // Debounce: chỉ xử lý sau 1s kể từ lần thay đổi cuối
      if (now - this.lastProcessedTime > this.debounceDelay) {
        this.lastProcessedTime = now;
        
        // Kiểm tra xem có tin nhắn mới không
        const hasNewMessage = mutations.some(mutation => 
          mutation.addedNodes.length > 0
        );

        if (hasNewMessage) {
          console.log('[Pancake AI] Phát hiện tin nhắn mới');
          setTimeout(() => this.processMessages(), 500);
        }
      }
    });

    // Cấu hình observer
    const config = {
      childList: true,
      subtree: true,
      attributes: false
    };

    this.observer.observe(this.chatContainer, config);
    console.log('[Pancake AI] Đang theo dõi chat container...');
  }

  /**
   * Lấy tất cả tin nhắn từ chat container (Pancake specific)
   */
  getMessages() {
    if (!this.chatContainer) return [];

    // Lấy tất cả tin nhắn với selector chính xác
    const messageElements = this.chatContainer.querySelectorAll(this.selectors.messageElement);
    
    if (messageElements.length === 0) {
      console.warn('[Pancake AI] Không tìm thấy tin nhắn nào với selector .inbox-message-ele');
      return [];
    }

    // Chỉ lấy N tin nhắn cuối
    const messages = Array.from(messageElements).slice(-this.maxMessages);
    console.log(`[Pancake AI] Đã lấy ${messages.length}/${messageElements.length} tin nhắn cuối`);
    
    return messages;
  }

  /**
   * Xác định tin nhắn từ khách hay shop (Pancake specific)
   */
  detectMessageSender(messageElement) {
    // Kiểm tra class chính xác của Pancake
    if (messageElement.classList.contains('media-current-customer')) {
      return 'customer';
    } else if (messageElement.classList.contains('media-current-user')) {
      return 'shop';
    }
    
    // Fallback: kiểm tra trong children
    if (messageElement.querySelector(`.${this.selectors.customerMessage.slice(1)}`)) {
      return 'customer';
    } else if (messageElement.querySelector(`.${this.selectors.shopMessage.slice(1)}`)) {
      return 'shop';
    }
    
    // Default
    console.warn('[Pancake AI] Không xác định được sender, mặc định là customer');
    return 'customer';
  }

  /**
   * Trích xuất text từ message element (Pancake specific)
   */
  extractMessageText(messageElement) {
    // Thử nhiều cách lấy text
    const selectors = [
      '.message-text-ele .client-message',
      '.message-text-ele .page-message',
      '.message-text-ele',
      '.inbox-message-ele p',
      '.inbox-message-ele div[class*="message"]'
    ];
    
    for (const selector of selectors) {
      const element = messageElement.querySelector(selector);
      if (element && element.textContent.trim()) {
        let text = element.textContent.trim();
        
        // Lọc bỏ CSS/HTML không cần thiết
        if (text.includes('PhotoSwipe') || text.includes('.pswp') || text.length > 500) {
          continue; // Bỏ qua tin nhắn chứa CSS/HTML
        }
        
        return text;
      }
    }
    
    // Fallback: lấy toàn bộ textContent (có filter)
    const allText = messageElement.textContent.trim();
    if (allText.length > 0 && allText.length < 500 && !allText.includes('.pswp')) {
      return allText;
    }
    
    return '';
  }

  /**
   * Trích xuất tên sản phẩm - Ưu tiên 5 tin nhắn đầu, fallback DOM
   */
  extractProductNameFromDOM() {
    // Thử 1: Ưu tiên lấy từ 5 tin nhắn shop đầu tiên
    console.log('[Pancake AI] 🔍 Tìm tên sản phẩm từ 5 tin nhắn đầu...');
    const productFromMessages = this.extractProductNameFromMessages();
    if (productFromMessages) {
      console.log('[Pancake AI] ✓ Tìm thấy tên sản phẩm từ tin nhắn đầu:', productFromMessages);
      return productFromMessages;
    }
    
    // Thử 2: Fallback - Tìm div.content-note trong div.content-wrapper
    console.log('[Pancake AI] ℹ️ Không tìm thấy trong tin nhắn, thử tìm .content-note...');
    const contentNote = document.querySelector('.content-wrapper .content-note, div.content-note');
    
    if (contentNote) {
      const text = contentNote.textContent.trim();
      console.log('[Pancake AI] Nội dung .content-note:', text);
      
      // Tìm pattern #TÊN SẢN PHẨM hoặc chữ IN HOA liên tiếp
      // VD: "#IPHONE 12 PRO MAX" hoặc "IPHONE 12 PRO MAX"
      const patterns = [
        /#([A-Z0-9\s]+)/,  // Với dấu #
        /([A-Z][A-Z0-9\s]{5,})/  // Chữ IN HOA (tối thiểu 6 ký tự)
      ];
      
      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match) {
          const productName = match[1].trim();
          // Lọc bỏ các từ thừa
          const cleanName = productName.replace(/\s+/g, ' ').trim();
          console.log('[Pancake AI] ✓ Tìm thấy tên sản phẩm từ DOM:', cleanName);
          return cleanName;
        }
      }
    }
    
    console.log('[Pancake AI] ⚠️ Không tìm thấy tên sản phẩm');
    return null;
  }

  /**
   * Trích xuất tên sản phẩm từ 5 tin nhắn shop đầu tiên
   * Format thường gặp: "Mẫu Ốp lưng Dành cho #IPHONE 15 PLUS"
   */
  extractProductNameFromMessages() {
    if (!this.chatContainer) return null;
    
    // Lấy tất cả tin nhắn
    const messageElements = this.chatContainer.querySelectorAll(this.selectors.messageElement);
    
    // Lọc 5 tin nhắn shop đầu tiên
    let shopMessageCount = 0;
    for (const msgEl of messageElements) {
      const isShop = msgEl.classList.contains('media-current-user');
      if (!isShop) continue;
      
      shopMessageCount++;
      if (shopMessageCount > 5) break; // Chỉ lấy 5 tin đầu
      
      const text = this.extractMessageText(msgEl);
      if (!text) continue;
      
      // Tìm pattern #TÊN SẢN PHẨM hoặc tên có chữ hoa/thường
      // Ưu tiên brand names trước, sau đó generic patterns
      const patterns = [
        /#([A-Z0-9\s]+)/,  // 1. VD: "#IPHONE 15 PLUS"
        /(Samsung Galaxy [A-Z0-9\s]+)/i,  // 2. Samsung Galaxy models - ưu tiên cao
        /(iPhone\s+[0-9]+[A-Za-z0-9\s]*)/i,  // 3. iPhone models - ưu tiên cao
        /(OPPO\s+[A-Z0-9\s]+)/i,  // 4. OPPO models
        /(Xiaomi\s+[A-Z0-9\s]+)/i,  // 5. Xiaomi models
        /(Vivo\s+[A-Z0-9\s]+)/i,  // 6. Vivo models
        /(Realme\s+[A-Z0-9\s]+)/i,  // 7. Realme models
        /cho\s+([A-Z][A-Za-z0-9\s]{3,})/i,  // 8. VD: "Dành cho Samsung Galaxy A24 4G"
        /([A-Z][A-Z0-9\s]{8,})/,  // 9. Chữ IN HOA dài (8+ ký tự) - generic brand names
        /([A-Z][A-Za-z0-9\s]{15,})/  // 10. Tên có chữ hoa/thường dài (15+ ký tự) - tránh match nhầm
      ];
      
      for (const pattern of patterns) {
        const match = text.match(pattern);
        if (match) {
          const productName = match[1].trim();
          // Lọc bỏ từ thừa và chuẩn hóa
          const cleanName = productName
            .replace(/\s+/g, ' ')
            .replace(/\.$/, '') // Bỏ dấu chấm cuối
            .trim();
          
          // Kiểm tra độ dài hợp lý (6-50 ký tự)
          if (cleanName.length >= 6 && cleanName.length <= 50) {
            return cleanName;
          }
        }
      }
    }
    
    return null;
  }

  /**
   * Trích xuất số điện thoại từ message (Pancake đã detect sẵn)
   */
  extractPhoneNumber(messageElement) {
    const phoneTag = messageElement.querySelector(this.selectors.phoneTag);
    return phoneTag ? phoneTag.textContent.trim() : null;
  }

  /**
   * Trích xuất media/ảnh từ message
   */
  extractMedia(messageElement) {
    const mediaElements = messageElement.querySelectorAll(this.selectors.mediaElement);
    const mediaUrls = [];

    mediaElements.forEach(media => {
      if (media.tagName === 'IMG') {
        mediaUrls.push({
          type: 'image',
          url: media.src,
          alt: media.alt || ''
        });
      } else if (media.tagName === 'VIDEO') {
        mediaUrls.push({
          type: 'video',
          url: media.src
        });
      }
    });

    return mediaUrls.length > 0 ? mediaUrls : null;
  }

  /**
   * Xử lý và gửi tin nhắn về background (với data đầy đủ từ Pancake)
   */
  processMessages() {
    // Kiểm tra rate limit
    const now = Date.now();
    if (this.isProcessing) {
      console.log('[Pancake AI] ⏳ Đang xử lý, vui lòng đợi...');
      return;
    }
    
    if (now - this.lastAICallTime < this.aiCallCooldown) {
      const waitTime = Math.ceil((this.aiCallCooldown - (now - this.lastAICallTime)) / 1000);
      console.log(`[Pancake AI] ⏱️ Vui lòng đợi ${waitTime}s trước khi phân tích lại`);
      this.showNotification(`⏱️ Vui lòng đợi ${waitTime}s trước khi phân tích lại`, 'warning');
      return;
    }
    
    const messageElements = this.getMessages();
    
    if (messageElements.length === 0) {
      console.log('[Pancake AI] Không tìm thấy tin nhắn nào');
      this.showNotification('⚠️ Không tìm thấy tin nhắn nào', 'warning');
      return;
    }
    
    // Đánh dấu đang xử lý
    this.isProcessing = true;
    this.lastAICallTime = now;
    this.showNotification('🔄 Đang đọc tin nhắn...', 'info');

    console.log(`[Pancake AI] 📨 Đã tìm thấy ${messageElements.length} tin nhắn`);

    // Thu thập tất cả số điện thoại từ tin nhắn khách
    const detectedPhones = new Set();
    
    // Trích xuất thông tin đầy đủ từ mỗi message
    const messages = messageElements.map((el, index) => {
      const sender = this.detectMessageSender(el);
      const text = this.extractMessageText(el);
      const phone = this.extractPhoneNumber(el);
      const media = this.extractMedia(el);
      
      // Thu thập số điện thoại từ khách hàng
      if (sender === 'customer' && phone) {
        detectedPhones.add(phone);
      }

      return {
        index,
        sender,
        text,
        phone,
        media,
        timestamp: Date.now() - (messageElements.length - index) * 1000 // Ước tính timestamp
      };
    }).filter(msg => msg.text.length > 0 || msg.phone || msg.media); // Lọc bỏ tin nhắn trống

    // Ưu tiên tin nhắn từ khách hàng (để lấy địa chỉ tự gõ)
    const customerMessages = messages.filter(msg => msg.sender === 'customer');
    const shopMessages = messages.filter(msg => msg.sender === 'shop');

    console.log(`[Pancake AI] 👤 ${customerMessages.length} tin từ khách | 🏪 ${shopMessages.length} tin từ shop`);
    
    if (detectedPhones.size > 0) {
      console.log(`[Pancake AI] 📞 Phát hiện ${detectedPhones.size} số điện thoại:`, Array.from(detectedPhones));
    }

    // Format thành text để gửi cho AI
    const formattedText = messages.map(msg => {
      const prefix = msg.sender === 'customer' ? '[Khách]' : '[Shop]';
      let text = `${prefix}: ${msg.text}`;
      
      if (msg.phone) {
        text += ` [SĐT: ${msg.phone}]`;
      }
      
      // Không thêm media vào formattedText để tránh nhiễu
      
      return text;
    }).filter(line => {
      // Lọc bỏ dòng trống và CSS/HTML
      return line.length > 10 && !line.includes('.pswp') && !line.includes('PhotoSwipe');
    }).join('\n');

    console.log('[Pancake AI] 📝 Nội dung tin nhắn:\n', formattedText);

    // Lấy tên sản phẩm từ DOM (.content-note)
    const productNameFromDOM = this.extractProductNameFromDOM();
    if (productNameFromDOM) {
      console.log('[Pancake AI] 📦 Tên sản phẩm từ 5 tin nhắn đầu:', productNameFromDOM);
    }

    // Hiển thị progress
    this.showNotification('🤖 Đang phân tích bằng AI...', 'info');

    // Gửi về background script để xử lý bằng AI
    chrome.runtime.sendMessage({
      action: 'analyze_messages',
      data: {
        messages,
        customerMessages, // Tin nhắn ưu tiên từ khách
        formattedText,
        detectedPhones: Array.from(detectedPhones), // Số điện thoại đã detect
        productNameFromDOM, // Tên sản phẩm từ .content-note
        url: window.location.href,
        timestamp: Date.now()
      }
    }, response => {
      this.isProcessing = false; // Reset flag
      
      if (response?.success) {
        console.log('[Pancake AI] ✓ Đã gửi tin nhắn đến AI thành công');
        
        // Nếu AI trả về thông tin đơn hàng, tự động điền
        if (response.orderData) {
          this.showNotification('✅ AI đã phân tích xong! Đang điền form...', 'success');
          this.fillOrderForm(response.orderData);
        } else {
          this.showNotification('⚠️ AI không tìm thấy thông tin đơn hàng', 'warning');
        }
      } else {
        console.warn('[Pancake AI] ✗ Lỗi khi gửi tin nhắn:', response?.error);
        this.showNotification('❌ Lỗi: ' + (response?.error || 'Không có phản hồi'), 'error');
      }
    });

    // Đánh dấu là đã xử lý
    this.lastProcessedTime = Date.now();
  }

  /**
   * Tự động điền form đơn hàng (Pancake specific)
   */
  async fillOrderForm(orderData) {
    console.log('[Pancake AI] 🚀 Bắt đầu điền form với dữ liệu:', orderData);

    try {
      let filledCount = 0;

      // Bước 1: Tìm và click nút "Tạo đơn" để mở sidebar
      const createOrderBtn = await this.findAndClickCreateOrderButton();
      if (!createOrderBtn) {
        this.showNotification('⚠️ Vui lòng click "Tạo đơn" thủ công trước', 'warning');
        return;
      }
      await this.sleep(1000); // Đợi sidebar mở

      // LƯU Ý: Pancake đã tự động điền tên khách hàng và SĐT, không cần xử lý

      // Bước 2: Xử lý địa chỉ
      if (orderData.address) {
        console.log('[Pancake AI] 🏠 Có địa chỉ để điền:', orderData.address);
        await this.fillAddress(orderData.address);
        filledCount++;
      } else {
        console.log('[Pancake AI] 🏠 Không có địa chỉ để điền');
      }

      // Bước 3: Thêm sản phẩm
      if (orderData.product_note) {
        await this.addProductToOrder(orderData);
        filledCount++;
      }

      // Thông báo kết quả
      if (filledCount > 0) {
        this.showNotification(`✅ Đã điền ${filledCount} trường! Kiểm tra và nhấn "Tạo đơn"`, 'success');
      } else {
        this.showNotification('⚠️ Không có thông tin để điền', 'warning');
      }

    } catch (error) {
      console.error('[Pancake AI] Lỗi khi điền form:', error);
      this.showNotification('❌ Lỗi: ' + error.message, 'error');
    }
  }

  /**
   * Tìm và click nút "Tạo đơn"
   */
  async findAndClickCreateOrderButton() {
    // Thử nhiều cách tìm nút
    const selectors = [
      'button:contains("Tạo đơn")',
      'button[class*="primary"]:contains("Tạo")',
      '.ant-btn-primary:contains("Tạo đơn")',
      'button[aria-label*="Tạo"]'
    ];
    
    // Fallback: Tìm tất cả button có text "Tạo đơn"
    const allButtons = document.querySelectorAll('button');
    for (const btn of allButtons) {
      if (btn.textContent.includes('Tạo đơn')) {
        btn.click();
        console.log('[Pancake AI] ✓ Đã click nút "Tạo đơn"');
        return btn;
      }
    }
    
    console.log('[Pancake AI] ✗ Không tìm thấy nút "Tạo đơn"');
    return null;
  }

  /**
   * Điền địa chỉ (ưu tiên dropdown, fallback input thủ công)
   */
  async fillAddress(address) {
    console.log('[Pancake AI] 🏠 Đang xử lý địa chỉ:', address);
    
    // Thử 1: Chọn từ dropdown địa chỉ có sẵn
    const addressDropdown = document.querySelector(this.selectors.addressDropdown);
    console.log('[Pancake AI] 🏠 Tìm dropdown địa chỉ:', addressDropdown ? '✓ Tìm thấy' : '✗ Không tìm thấy');
    
    if (addressDropdown) {
      addressDropdown.click();
      await this.sleep(500);
      
      const firstOption = document.querySelector('.ant-select-item-option');
      console.log('[Pancake AI] 🏠 Tìm option đầu tiên:', firstOption ? '✓ Tìm thấy' : '✗ Không tìm thấy');
      
      if (firstOption) {
        firstOption.click();
        console.log('[Pancake AI] ✓ Đã chọn địa chỉ từ dropdown');
        await this.sleep(500);
        
        // Kiểm tra xem địa chỉ có đủ thông tin không
        const hasError = document.querySelector('.ant-form-item-has-error');
        if (!hasError) {
          console.log('[Pancake AI] ✓ Địa chỉ Pancake đầy đủ');
          return; // Không cần điền thủ công
        }
      }
    }
    
    // Thử 2: Điền thủ công vào input
    const addressInput = document.querySelector(this.selectors.addressInput);
    console.log('[Pancake AI] 🏠 Tìm input địa chỉ:', addressInput ? '✓ Tìm thấy' : '✗ Không tìm thấy');
    
    if (addressInput) {
      await this.fillInput(addressInput, address);
      console.log('[Pancake AI] ✓ Đã điền địa chỉ thủ công:', address);
    } else {
      console.log('[Pancake AI] ⚠️ Không tìm thấy ô nhập địa chỉ');
    }
  }

  /**
   * Trích xuất tên tỉnh/thành phố từ địa chỉ
   */
  extractProvince(address) {
    // Danh sách tỉnh/thành phố phổ biến
    const provinces = [
      'Hà Nội', 'Hồ Chí Minh', 'Thành phố Hồ Chí Minh', 'Sài Gòn',
      'Đà Nẵng', 'Hải Phòng', 'Cần Thơ', 'Biên Hòa', 'Nha Trang',
      'Huế', 'Vũng Tàu', 'Buôn Ma Thuột', 'Quy Nhơn', 'Thái Nguyên',
      'Vinh', 'Nam Định', 'Hạ Long', 'Bắc Ninh', 'Bắc Giang'
    ];

    // Chuẩn hóa địa chỉ
    const normalizedAddress = address.toUpperCase();

    // Tìm tỉnh/thành trong địa chỉ
    for (const province of provinces) {
      const normalizedProvince = province.toUpperCase();
      if (normalizedAddress.includes(normalizedProvince)) {
        return province;
      }
    }

    // Thử tìm bằng pattern
    const patterns = [
      /tỉnh\s+([^,]+)/i,
      /thành phố\s+([^,]+)/i,
      /tp\.?\s*([^,]+)/i,
      /([^,]+)$/  // Lấy phần cuối cùng
    ];

    for (const pattern of patterns) {
      const match = address.match(pattern);
      if (match && match[1]) {
        return match[1].trim();
      }
    }

    return null;
  }

  /**
   * Điền dropdown với search & select
   */
  async fillDropdown(inputElement, value) {
    // Focus vào input
    inputElement.focus();
    
    // Điền giá trị
    await this.fillInput(inputElement, value);
    
    // Chờ dropdown xuất hiện
    await this.sleep(500);
    
    // Giả lập phím xuống để highlight item đầu tiên
    inputElement.dispatchEvent(new KeyboardEvent('keydown', { 
      key: 'ArrowDown', 
      keyCode: 40, 
      bubbles: true 
    }));
    
    await this.sleep(200);
    
    // Giả lập Enter để chọn
    inputElement.dispatchEvent(new KeyboardEvent('keydown', { 
      key: 'Enter', 
      keyCode: 13, 
      bubbles: true 
    }));
    
    await this.sleep(300);
  }

  /**
   * Thêm sản phẩm vào đơn hàng
   */
  async addProductToOrder(orderData) {
    try {
      // Trích xuất thông tin sản phẩm
      const productInfo = this.extractProductInfo(orderData.product_note);
      console.log('[Pancake AI] 📦 Thông tin sản phẩm:', productInfo);
      console.log('[Pancake AI] 💰 Đơn giá:', orderData.price);
      
      // Bước 1: Tìm và click nút "+" để tạo form sản phẩm mới
      // Tìm button chứa span.ant-btn-icon
      let foundButton = null;
      const allButtons = document.querySelectorAll('button');
      for (const btn of allButtons) {
        // Tìm button có span.ant-btn-icon (icon plus)
        const iconSpan = btn.querySelector('span.ant-btn-icon');
        if (iconSpan) {
          foundButton = btn;
          break;
        }
        // Fallback: button có text "+" hoặc class anticon-plus
        if (btn.textContent.trim() === '+' || 
            btn.querySelector('.anticon-plus')) {
          foundButton = btn;
          break;
        }
      }
      
      // Lấy tên máy từ DOM (ví dụ: "IPHONE 15 PLUS")
      const baseName = orderData.productNameFromDOM || productInfo.name.split('-')[0].trim();
      
      // Convert tên sản phẩm thành viết tắt
      const shortcutName = this.convertProductNameToShortcut(baseName);
      console.log('[Pancake AI] 📝 Tên gốc:', baseName, '→ Viết tắt:', shortcutName);
      
      // Lấy danh sách pattern (ví dụ: ["500", "THÌN"])
      const patterns = productInfo.patterns || [productInfo.pattern].filter(p => p);
      
      // Nếu không có pattern nào, tạo 1 sản phẩm với tên "baseName-"
      if (patterns.length === 0) {
        patterns.push(''); // Thêm pattern rỗng để tạo 1 sản phẩm
        console.log('[Pancake AI] ℹ️ Không có pattern, sẽ tạo 1 sản phẩm với tên:', baseName);
      }
      
      console.log('[Pancake AI] 📋 Sẽ tạo', patterns.length, 'sản phẩm với base name:', shortcutName);
      
      // Loop qua từng pattern để tạo sản phẩm
      for (let i = 0; i < patterns.length; i++) {
        const pattern = patterns[i];
        const isLastProduct = (i === patterns.length - 1);
        
        // Tên sản phẩm = Tên máy + Pattern
        // VD: "11P--500" hoặc "11P--THÌN"
        // Nếu pattern rỗng: "11P-"
        const fullProductName = pattern ? `${shortcutName}-${pattern}` : `${shortcutName}`;
        
        // Giá: sản phẩm đầu = 0, sản phẩm cuối = tổng giá
        const productPrice = isLastProduct ? orderData.price : 0;
        
        console.log(`[Pancake AI] 📦 Tạo sản phẩm ${i + 1}/${patterns.length}: ${fullProductName} - ${productPrice}đ`);
        
        // Click nút "+" để tạo form mới
        if (foundButton) {
          foundButton.click();
          console.log('[Pancake AI] ✓ Đã click nút "+"');
          await this.sleep(500); // Đợi form xuất hiện
        } else if (i === 0) {
          // Chỉ warning lần đầu
          console.warn('[Pancake AI] ⚠️ Không tìm thấy nút "+", thử điền trực tiếp...');
        }
        
        // Tìm ô nhập tên sản phẩm (oneTimeProductInput)
        let productNameInput = document.querySelector('input[id^="oneTimeProductInput"]');
        
        // Fallback: Tìm input có placeholder "Tên sản phẩm"
        if (!productNameInput) {
          productNameInput = document.querySelector(
            'input[placeholder="Tên sản phẩm"], ' +
            'input[placeholder*="tên sản phẩm"]'
          );
        }
        
        if (!productNameInput) {
          console.warn('[Pancake AI] ✗ Không tìm thấy ô nhập tên sản phẩm');
          this.showNotification('⚠️ Lỗi: Không tìm thấy ô nhập tên sản phẩm', 'error');
          continue; // Bỏ qua sản phẩm này
        }
        
        // Điền tên sản phẩm
        await this.fillInput(productNameInput, fullProductName);
        console.log('[Pancake AI] ✓ Đã điền tên:', fullProductName);
        await this.sleep(300);
        
        // Điền đơn giá
        const productRow = productNameInput.closest('.ant-row.table-product');
        
        if (productRow) {
          const allNumberInputs = productRow.querySelectorAll('.ant-input-number-input');
          let priceInput = null;
          
          // Tìm input có value="0" và có thể bị disabled
          for (const input of allNumberInputs) {
            const isDisabled = input.hasAttribute('disabled') || 
                             input.closest('.ant-input-number-disabled');
            
            if (input.value === '0' && isDisabled) {
              priceInput = input;
              break;
            }
          }
          
          // Fallback: lấy input number cuối cùng
          if (!priceInput && allNumberInputs.length >= 2) {
            priceInput = allNumberInputs[allNumberInputs.length - 1];
          }
          
          if (priceInput) {
            // Bỏ disabled
            const numberWrapper = priceInput.closest('.ant-input-number');
            if (numberWrapper) {
              numberWrapper.classList.remove('ant-input-number-disabled');
            }
            priceInput.removeAttribute('disabled');
            priceInput.readOnly = false;
            
            await this.fillInput(priceInput, productPrice.toString());
            console.log('[Pancake AI] ✓ Đã điền giá:', productPrice);
          }
        }
        
        await this.sleep(500); // Đợi trước khi tạo sản phẩm tiếp theo
      }
      
      // Hiển thị thông báo tổng kết
      this.showNotification(
        `✅ Đã tạo ${patterns.length} sản phẩm - Tổng: ${orderData.price.toLocaleString()}đ`,
        'success'
      );

    } catch (error) {
      console.error('[Pancake AI] Lỗi khi thêm sản phẩm:', error);
      this.showNotification('⚠️ Lỗi: ' + error.message, 'error');
    }
  }

  /**
   * Convert tên sản phẩm thành viết tắt theo quy tắc
   */
  convertProductNameToShortcut(productName) {
    if (!productName) return productName;
    
    const name = productName.toUpperCase().trim();
    
    // Nhóm iPhone
    if (name.includes('IPHONE') || name.includes('IP')) {
      // 11 Pro max, 12 Pro max, ... → 11P-, 12P-
      if (name.includes('PRO MAX')) {
        const match = name.match(/(\d+)\s*PRO\s*MAX/);
        if (match) return `${match[1]}P-`;
      }
      
      // 12PLUS, 13PLUS, ... → 12PLUS, 13PLUS
      if (name.includes('PLUS')) {
        const match = name.match(/(\d+)\s*PLUS/);
        if (match) return `${match[1]}PLUS`;
      }
      
      // 11 Pro, 12 Pro, ... → 11PRO-, 12PRO-
      if (name.includes('PRO') && !name.includes('MAX')) {
        const match = name.match(/(\d+)\s*PRO/);
        if (match) return `${match[1]}PRO-`;
      }
      
      // 6 Plus, 7 Plus, 8 Plus → 6P-, 7P-, 8P-
      if (name.match(/\b(6|7|8)\s*PLUS\b/)) {
        const match = name.match(/\b(6|7|8)\s*PLUS\b/);
        if (match) return `${match[1]}P-`;
      }
      
      // Xs max → XSM-
      if (name.includes('XS MAX')) return 'XSM-';
      
      // XR → XR-
      if (name.includes('XR')) return 'XR-';
      
      // IpX / Xs → XS-
      if (name.includes('X ') || name.includes('XS')) return 'XS-';
      
      // Các model khác giữ nguyên với IP
      const ipMatch = name.match(/IP(HONE)?\s*(\w+)/);
      if (ipMatch) return `IP${ipMatch[2]}-`;
    }
    
    // Nhóm Samsung
    if (name.includes('SAMSUNG') || name.includes('SS')) {
      // Samsung A12 → SSA12-
      const aMatch = name.match(/A(\d+)/);
      if (aMatch) return `SSA${aMatch[1]}-`;
      
      // Samsung A34 → SSA34-
      // (đã cover ở trên)
      
      // Samsung Note 10 → SSNOTE10-
      const noteMatch = name.match(/NOTE\s*(\d+)/);
      if (noteMatch) return `SSNOTE${noteMatch[1]}-`;
      
      // S23 Ultra → S23U-
      const ultraMatch = name.match(/S(\d+)\s*ULTRA/);
      if (ultraMatch) return `S${ultraMatch[1]}U-`;
      
      // Các model S khác
      const sMatch = name.match(/S(\d+)/);
      if (sMatch) return `S${sMatch[1]}-`;
      
      // Galaxy models
      if (name.includes('GALAXY')) {
        const galaxyMatch = name.match(/GALAXY\s*(\w+\d*)/);
        if (galaxyMatch) return `SS${galaxyMatch[1]}-`;
      }
    }
    
    // Các loại khác (Vivo, XiaoMi, Oppo,...) → copy từ content (giữ nguyên)
    // Nhưng vẫn thêm dấu - ở cuối
    return productName.trim() + '-';
  }

  /**
   * Trích xuất thông tin sản phẩm từ product_note
   * Format mới: "IPHONE 12 PRO MAX--MÙI" hoặc "IPHONE 12 PRO MAX--500, THÌN"
   */
  extractProductInfo(productNote) {
    let name = '';
    let pattern = '';
    let patterns = []; // Danh sách nhiều pattern
    let quantity = 1;
    
    if (!productNote) return { name: '', pattern: '', patterns: [], quantity: 1 };
    
    // Format 1: "Tên SP--Pattern1, Pattern2" (nhiều pattern)
    // VD: "IPHONE 15 PLUS--500, THÌN"
    
    // Format 2: "Tên SP--Pattern" (1 pattern)
    // VD: "IPHONE 12 PRO MAX--MÙI"
    
    const parts = productNote.split('-').map(p => p.trim());
    
    if (parts.length >= 3 && parts[1] === '') {
      // Trường hợp có "--" (parts[1] là empty string)
      name = parts[0]; // "IPHONE 15 PLUS"
      
      // Phần sau "--" có thể có nhiều pattern cách nhau bởi dấu phẩy
      const patternPart = parts.slice(2).join('-').trim(); // "500, THÌN"
      
      // Tách theo dấu phẩy
      patterns = patternPart.split(',').map(p => p.trim()).filter(p => p);
      
      // Backward compatibility: nếu chỉ có 1 pattern
      pattern = patterns[0] || '';
    } else if (parts.length >= 2) {
      // Trường hợp cũ với "-" (backward compatibility)
      name = parts[0]; // "IPHONE 15 PLUS"
      
      // Phần sau dấu - có thể có nhiều pattern cách nhau bởi dấu phẩy
      const patternPart = parts.slice(1).join('-').trim(); // "500, THÌN"
      
      // Tách theo dấu phẩy
      patterns = patternPart.split(',').map(p => p.trim()).filter(p => p);
      
      // Backward compatibility: nếu chỉ có 1 pattern
      pattern = patterns[0] || '';
    } else {
      name = productNote.trim();
    }
    
    return { name, pattern, patterns, quantity };
  }
  
  /**
   * Lấy tin nhắn đầu tiên từ shop
   */
  getFirstShopMessage() {
    if (!this.chatContainer) return null;
    
    const messages = this.chatContainer.querySelectorAll('.inbox-message-ele');
    for (const msg of messages) {
      const isShop = msg.classList.contains('media-current-user');
      if (isShop) {
        const text = this.extractMessageText(msg);
        if (text && text.length > 10) {
          return text;
        }
      }
    }
    return null;
  }

  /**
   * Highlight nút "Tạo đơn" (không còn sử dụng - đã loại bỏ selector lỗi)
   */
  highlightCreateOrderButton() {
    // Đã loại bỏ do selector :has() và :contains() không hợp lệ trong querySelector
    // Người dùng sẽ tự nhấn nút "Tạo đơn" sau khi kiểm tra thông tin
    console.log('[Pancake AI] ℹ️ Người dùng vui lòng kiểm tra thông tin và tự nhấn "Tạo đơn"');
  }

  /**
   * Sleep helper
   */
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Điền giá trị vào input (trigger events để form nhận biết)
   */
  async fillInput(input, value) {
    // Clear existing value
    input.value = '';
    
    // Set new value
    input.value = value;
    
    // Trigger events để các framework như React/Vue/Angular nhận biết
    const events = [
      new Event('focus', { bubbles: true }),
      new Event('input', { bubbles: true }),
      new Event('change', { bubbles: true }),
      new Event('blur', { bubbles: true }),
      new InputEvent('input', { bubbles: true, data: value })
    ];

    for (const event of events) {
      input.dispatchEvent(event);
      await this.sleep(50); // Delay nhỏ giữa các event
    }

    // Highlight input với animation
    input.style.transition = 'all 0.3s ease';
    input.style.backgroundColor = '#d4edda';
    input.style.border = '2px solid #28a745';
    input.style.transform = 'scale(1.02)';
    
    // Reset sau 1 giây
    setTimeout(() => {
      input.style.backgroundColor = '';
      input.style.border = '';
      input.style.transform = '';
    }, 1000);
  }

  /**
   * Hiển thị thông báo
   */
  showNotification(message, type = 'success') {
    // Xóa notification cũ nếu có
    const oldNotification = document.querySelector('.pancake-ai-notification');
    if (oldNotification) {
      oldNotification.remove();
    }

    // Tạo notification element
    const notification = document.createElement('div');
    notification.className = 'pancake-ai-notification';
    
    // Màu sắc theo type
    const colors = {
      success: { bg: '#28a745', icon: '✓' },
      error: { bg: '#dc3545', icon: '✗' },
      warning: { bg: '#ffc107', icon: '⚠️' },
      info: { bg: '#17a2b8', icon: 'ℹ️' }
    };
    
    const color = colors[type] || colors.success;
    
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      padding: 15px 20px;
      background: ${color.bg};
      color: white;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      z-index: 99999;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
      font-size: 14px;
      max-width: 350px;
      display: flex;
      align-items: center;
      gap: 10px;
      animation: slideIn 0.3s ease-out;
    `;
    
    notification.innerHTML = `
      <span style="font-size: 20px;">${color.icon}</span>
      <span>${message}</span>
    `;

    // Thêm animation
    const style = document.createElement('style');
    style.textContent = `
      @keyframes slideIn {
        from {
          transform: translateX(100%);
          opacity: 0;
        }
        to {
          transform: translateX(0);
          opacity: 1;
        }
      }
    `;
    document.head.appendChild(style);

    // Thêm vào DOM
    document.body.appendChild(notification);

    // Tự động xóa sau 3 giây
    setTimeout(() => {
      notification.style.animation = 'slideIn 0.3s ease-out reverse';
      setTimeout(() => notification.remove(), 300);
    }, 3000);
  }
}

// Khởi tạo chat reader khi script được load
const chatReader = new PancakeChatReader();

console.log('[Pancake AI] ✓ Content script đã được khởi tạo thành công');

} else {
  console.log('[Pancake AI] ⚠️ Content script đã được load trước đó, bỏ qua khởi tạo lại');
}

// Export để có thể test
if (typeof module !== 'undefined' && module.exports) {
  module.exports = PancakeChatReader;
}
