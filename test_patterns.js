// Test script for product name extraction patterns
const testMessage = "Chào Nhung! Bao da cao cấp dành cho Samsung Galaxy A02s Còn rất nhiều mẫu!";

console.log("Testing message:", testMessage);

// Updated patterns - ưu tiên brand names trước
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

for (let i = 0; i < patterns.length; i++) {
  const pattern = patterns[i];
  const match = testMessage.match(pattern);
  if (match) {
    const productName = match[1].trim();
    const cleanName = productName
      .replace(/\s+/g, ' ')
      .replace(/\.$/, '')
      .trim();

    if (cleanName.length >= 6 && cleanName.length <= 50) {
      console.log(`Pattern ${i+1} matched: "${cleanName}"`);
      break; // Stop at first valid match
    }
  }
}