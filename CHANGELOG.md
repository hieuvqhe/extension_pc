# 📝 CHANGELOG - Pancake AI Order Filler

## ✨ v1.4.0 - Product Name Shortcuts (2024-12-XX)

### 🎯 New Features
- **Product Name Shortcuts**: Added abbreviated names for iPhone and Samsung models to improve UX and reduce input errors
  - iPhone models: `iPhone 12 Pro Max` → `12P-`, `iPhone 11 Pro` → `11PRO-`, etc.
  - Samsung models: `Samsung A34` → `SSA34-`, `Samsung S23 Ultra` → `S23U-`, etc.
  - Other brands: Keep full name + `-` (Vivo, Xiaomi, Oppo, etc.)

### 🔧 Technical Changes
- Added `convertProductNameToShortcut()` function in `content.js`
- Updated `addProductToOrder()` to use shortcuts for iPhone/Samsung
- Enhanced console logging for shortcut conversion debugging

### 🐛 Bug Fixes
- Improved product name handling for various model formats
- Better compatibility with different product naming conventions

---

## ✨ v1.4.1 - Enhanced Address Standardization (2024-12-XX)

### 🎯 New Features
- **Smart Address Standardization**: AI now intelligently infers and completes missing address components
  - Input: "trung tâm đăng kiểm km 2 / phường đa mai/ thànk phố bắc giang"
  - Output: "Km 2, đường Thân Nhân Trung, phường Đa Mai, thành phố Bắc Giang, tỉnh Bắc Giang"
  - Now processes ALL detected addresses (no minimum level requirement)
  - **Addresses use OLD administrative divisions** (pre-merger names)
  - **Product names extracted from FIRST 5 messages** instead of DOM

### 🔧 Technical Changes
- Updated AI prompt to include address inference and completion logic
- Removed address validation - let AI handle all address processing
- Changed shipping logic: "Bao da" instead of "ốp da" (no longer deducts 10k shipping fee)
- **Product name format**: Changed from "NAME - PATTERN" to "NAME-PATTERN" (no spaces around dash)
- **Product name priority**: First 5 messages > DOM > AI extract
- Added `extractProductNameFromFirstMessages()` function (removed - now handled by content.js)
- Enhanced address examples in prompt template

### 🐛 Bug Fixes
- Better handling of incomplete or abbreviated addresses
- More accurate address formatting for Vietnamese locations

---

## ✨ Bản cập nhật mới (Based on UI Screenshots)

### 🎯 Những gì đã hoàn thiện

#### 1. **Selectors chính xác theo UI thực tế**
Dựa trên 5 ảnh hướng dẫn, đã cập nhật:

```javascript
// ✅ Form tạo đơn
createOrderButton: 'button.ant-btn-primary'  // Nút "Tạo đơn" góc phải
orderSidebar: '.ant-drawer-content'          // Sidebar mở ra bên phải

// ✅ Thông tin khách hàng
customerNameInput: 'input[placeholder*="Họ tên"]'
customerPhoneInput: 'input[type="tel"]'
addressDropdown: '.ant-select-selector input'

// ✅ Sản phẩm
productSearchInput: 'input[placeholder*="tìm sản phẩm"]'
addProductButton: 'button[aria-label="plus"]'
quantityInput: 'input[type="number"]'
```

#### 2. **Prompt AI được tối ưu**
Cập nhật prompt để extract chính xác hơn:

**Trước:**
```
- Chỉ trích xuất: phone, address, product_note
- Không rõ format địa chỉ
```

**Sau:**
```javascript
{
  "customer_name": "Luyện Thân",           // ✨ MỚI: Tên khách
  "phone": "0964741805",                   // Giữ nguyên format VN
  "address": "Thường Phúc, Xã Tăng Tiến...", // 4 cấp rõ ràng
  "product_note": "SSA24 5G - Màu: Vàng - SL: 1"
}
```

#### 3. **Logic auto-fill theo đúng flow UI**

**Flow cũ:**
```
1. Tìm dropdown địa chỉ
2. Thêm sản phẩm
```

**Flow mới (theo ảnh):**
```javascript
1. Tìm & click nút "Tạo đơn"
   ↓
2. Đợi sidebar mở (1s)
   ↓
3. Điền thông tin khách (nếu Pancake chưa tự điền)
   - Tên: "Luyện Thân"
   - SĐT: "0964741805"
   ↓
4. Xử lý địa chỉ
   - Thử chọn từ dropdown (địa chỉ Facebook)
   - Nếu không đủ info → điền thủ công
   ↓
5. Chuyển tab "Sản phẩm"
   ↓
6. Tìm kiếm sản phẩm: "SSA24 5G THẦN ĐỘ"
   ↓
7. Chọn kết quả đầu tiên
   ↓
8. Điền số lượng: 1
   ↓
9. Thông báo hoàn tất
```

#### 4. **Xử lý số điện thoại chuẩn VN**

**Trước:**
```javascript
phone.replace(/^0/, '+84')  // Convert sang +84
→ 0964741805 thành +84964741805
```

**Sau:**
```javascript
// Giữ nguyên format 10-11 số
→ 0964741805 (không đổi)
```

#### 5. **Validate địa chỉ nghiêm ngặt**

```javascript
// Phải có đủ 4 cấp, ngăn cách bởi dấu phẩy
✅ ĐÚNG: "Thường Phúc, Xã Tăng Tiến, Thị xã Việt Yên, Bắc Giang"
❌ SAI: "Bắc Giang" → AI trả về null
```

#### 6. **Thông báo user-friendly hơn**

**Trước:**
```
✓ Đã gửi tin nhắn đến AI thành công
```

**Sau:**
```
🔄 Đang đọc tin nhắn...          (bắt đầu)
🤖 Đang phân tích bằng AI...     (gọi API)
✅ AI đã phân tích xong!          (thành công)
📝 Đang điền form...              (auto-fill)
✅ Đã điền 4 trường! Kiểm tra...  (hoàn tất)
```

### 📊 So sánh Before/After

| Feature | Trước | Sau |
|---------|-------|-----|
| **Tên khách** | ❌ Không extract | ✅ Extract từ chat |
| **SĐT format** | +84xxxxxxxxx | 0xxxxxxxxx (VN) |
| **Địa chỉ validate** | Lỏng lẻo | Nghiêm ngặt (4 cấp) |
| **Auto-fill flow** | Không rõ ràng | Theo đúng UI |
| **Thông báo** | Ít | Chi tiết từng bước |
| **Selectors** | Generic | Chính xác theo Pancake |

### 🎨 UI/UX Improvements

1. **Highlight input sau khi điền**
   ```javascript
   input.style.backgroundColor = '#d4edda';  // Xanh nhạt
   input.style.border = '2px solid #28a745'; // Viền xanh
   ```

2. **Notification với icon**
   ```
   ✅ Thành công
   ⚠️ Cảnh báo
   ❌ Lỗi
   ℹ️ Thông tin
   ```

3. **Cooldown timer**
   ```
   ⏱️ Vui lòng đợi 3s trước khi phân tích lại
   ```

### 🐛 Bug Fixes

1. ✅ Fix: Không tìm thấy nút "Tạo đơn"
   - Thêm fallback tìm button bằng text
   
2. ✅ Fix: Địa chỉ bị lỗi khi thiếu thông tin
   - Validate 4 cấp, return null nếu không đủ

3. ✅ Fix: Sản phẩm không thêm được
   - Click nút + trước khi tìm kiếm

4. ✅ Fix: Rate limit spam
   - Cooldown 5s giữa các lần gọi AI

### 📚 Documentation

1. ✅ [README.md](README.md) - Hướng dẫn đầy đủ
2. ✅ [MCP_DEVTOOLS_GUIDE.md](docs/MCP_DEVTOOLS_GUIDE.md) - Inspect UI
3. ✅ Code comments chi tiết

### 🔧 Technical Details

#### AI Prompt Structure
```
1. Giới thiệu vai trò
2. Nhiệm vụ cụ thể (4 fields)
3. Quy tắc trích xuất (chi tiết từng field)
4. Ví dụ input/output
5. Format output (JSON thuần)
```

#### Content Script Flow
```javascript
class PancakeChatReader {
  init()              // Khởi tạo
  ↓
  findChatContainer() // Tìm #message-col-list
  ↓
  getMessages()       // Lấy 30 tin nhắn cuối
  ↓
  processMessages()   // Gửi lên background.js
  ↓
  fillOrderForm()     // Auto-fill kết quả
}
```

#### Background Script Flow
```javascript
handleAnalyzeMessages()
  ↓
  preparePrompt()    // Format tin nhắn
  ↓
  callOpenAI/Gemini() // Gọi API
  ↓
  cleanOrderData()    // Validate & chuẩn hóa
  ↓
  return JSON         // Gửi về content.js
```

### 🎯 Use Cases đã test

#### Case 1: Đơn hàng chuẩn ✅
```
Input:
[Shop]: #SSA24 5G THẦN ĐỘ
[Khách]: Em lấy vàng
         Em Luyện Thân
         0964741805
         Thường phúc, Xã Tăng Tiến, Việt Yên, Bắc Giang

Output:
✅ customer_name: "Luyện Thân"
✅ phone: "0964741805"
✅ address: "Thường Phúc, Xã Tăng Tiến, Thị Xã Việt Yên, Bắc Giang"
✅ product_note: "SSA24 5G THẦN ĐỘ-Màu: Vàng - SL: 1"
```

#### Case 2: Địa chỉ thiếu ⚠️
```
Input:
[Khách]: Ship về Hà Nội nhé

Output:
⚠️ address: null (chỉ 1 cấp)
→ User cần nhập thủ công
```

#### Case 3: Nhiều sản phẩm ℹ️
```
Input:
[Khách]: Em lấy 2 cái màu đỏ, 1 cái màu xanh

Output:
ℹ️ product_note: "SSA24 5G THẦN ĐỘ-Màu: đỏ, xanh - SL: 3"
→ Cần verify thủ công
```

### 🚀 Next Steps

- [ ] Test với nhiều loại chat khác nhau
- [ ] Tối ưu prompt để giảm cost
- [ ] Thêm option tùy chỉnh số tin nhắn (default 30)
- [ ] Support nhiều sản phẩm trong 1 đơn
- [ ] Dashboard thống kê

### 🙏 Credits

Dựa trên 5 ảnh hướng dẫn UI Pancake:
1. Chat container với nút "Tạo đơn"
2. Form khách hàng (tên, SĐT, địa chỉ)
3. Tab sản phẩm (tìm kiếm, số lượng)
4. Ô tìm kiếm sản phẩm chi tiết
5. Sản phẩm đã thêm (SSA24 5G THẦN ĐỘ)

---

**Version**: 2.0.0  
**Updated**: December 28, 2025  
**Status**: ✅ Production Ready
