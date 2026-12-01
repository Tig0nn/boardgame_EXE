---
project: playboard-multichapter
document: chapter2-realestate-gdd
status: implemented-phase1-mobile-compact
---

# Chương 2 – Cơn Sốt Địa Ốc & Tín Dụng (Mobile-Compact)

## 1. Cấu trúc tổng thể
- **Bàn cờ:** 24 ô (viền 7×7, 4 khu: Chợ Cũ, Dân Cư Mới, Thương Mại Trung Tâm, Công Nghiệp Ven Đô).
- **Thời lượng:** 8 vòng qua 4 giai đoạn chu kỳ bong bóng:
  - **V1–2 (Phục Hồi):** HPI `100 → 105`, Base `7,0% → 6,5%`, FOMO `25 → 35`.
  - **V3–4 (Sốt Đất):** HPI `120 → 142`, Base `5,5% → 5,0%`, FOMO `60 → 82`. **Mini-boss V4: Sunrise City.**
  - **V5–6 (Đỉnh & Đảo Chiều):** HPI `160 → 135`, Base `6,5% → 9,0%`, Thanh khoản `92% → 55%`.
  - **V7–8 (Vỡ Bong Bóng):** HPI `105 → 88`, Base `11,0% → 12,0%`, Thanh khoản `35% → 30%`. **Boss V8: Vỡ Bong Bóng 4 Sóng.**

## 2. Kế thừa & Điều kiện thắng
- **Mang sang từ Chương 1:** 100% Tiền mặt & Nợ còn lại từ Chương 1 (không có sàn tối thiểu). Điểm tín dụng khởi đầu `450–650`.
- **Luật mua tài sản:** Chuẩn Cờ Tỷ Phú — mua ô BĐS khi gieo 2d6 dừng đúng ô (hoặc giao dịch khi dừng tại Sàn Giao Dịch BĐS ô 12).
- **Điều kiện thắng đồng thời (cuối Vòng 8 sau Boss 4 Sóng):**
  - `M1`: Tài sản ròng `≥ 260.000.000 VND`.
  - `M2`: Tỷ lệ `Nợ / Tổng tài sản < 60%`.
  - `M3`: Sở hữu `≥ 2 BĐS`.
- **Mang sang Chương 3:** 100% Tiền mặt & Nợ còn lại cuối Chương 2.

## 3. Cơ chế đã triển khai (Đợt 1)
- 5 nhóm BĐS (Đất nền, Nhà phố, Căn hộ, Thương mại, Công nghiệp) với hệ số Beta tăng/giảm riêng.
- Phí giao dịch khứ hồi (~1,8% mua + ~3,8% bán + thuế lãi 12%), 5 cấp pháp lý, Thẩm định 8M và Quy hoạch treo (ô 4 Ven Sông).
- Hệ thống Tín dụng 300–850, gói ưu đãi Cô Lan 150M (5% cố định 3V), vay thế chấp theo LTV trần, lãi thả nổi, Gọi nợ (Margin Call ≥ 85%), Thanh khoản & Bán gấp (Fire Sale), Vay bóng tối Anh Hai Cầm (6%/vòng từ V6), và Tiết kiệm an toàn.
- 24 thẻ sự kiện (Tin tức / Cơ hội / Rủi ro / Quy hoạch), 5 cảnh NPC (Ông Sáu, Cô Lan, Tuấn Sốt, Chú Hùng), Mini-boss Sunrise V4, Boss 4 sóng V8 (gồm Phiên Săn Đáy −50%), Báo cáo dòng tiền cuối vòng và Cố vấn AI Pro (`analyzeRealEstateState`).
- **Đợt 2 dự kiến (chưa triển khai):** Đối thủ AI cạnh tranh trực tiếp trên bàn cờ (Lão Rùa, Cô Thỏ Liều, Cáo Già) và Chuỗi Dự Án Xây Dựng / Cải tạo / Bảo hiểm chuyên sâu.
