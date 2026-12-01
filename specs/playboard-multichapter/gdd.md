---
project: playboard-multichapter
document: gdd
status: draft
---

# PlayBoard — GDD campaign 5 chương

## Định vị

Game giáo dục tài chính bằng tiếng Việt, đưa người chơi từ quản lý vốn cá nhân đến vận hành, phòng thủ và mở rộng doanh nghiệp. Mỗi lượt chơi tự động sinh một kịch bản ngẫu nhiên ngầm mới; thị trường và doanh nghiệp trong game là hư cấu.

## Vòng lặp chính

Tab 1 (`Entrance`: bấm Play) → Tab 2 (`Map`: xem `Tổng quan` về trò chơi hoặc chạm Đảo Chương 1–5) → Tab 3 (Sổ tay luật chơi riêng của Chương đang chọn) → Màn chơi Chương (mang nguyên Tiền mặt/Nợ từ chương trước, mở Túi đồ xuyên suốt và Sổ tay luật bất kỳ lúc nào) → Chốt 4 kỳ / hoàn thành → Lưu 100% Tiền mặt & Nợ sang chương kế tiếp.

## Trụ cột luật chung

- Lưu tiền theo số nguyên VND; hiển thị có dấu chấm phân nhóm.
- RNG nội bộ xác định theo seed phục vụ engine/QA, **tuyệt đối ẩn khỏi người chơi**; hệ thống tự động random kịch bản ngầm mới mỗi khi bắt đầu hoặc chơi lại (không cho phép nhập/chọn/sao chép seed ở UI, không hiển thị % nhu cầu/chi phí thô để chống bắt bài), không chỉnh xác suất ngầm theo hiệu quả người chơi và không để lộ dữ liệu tương lai.
- Tình huống thị trường, mã tài sản và doanh nghiệp đều là dữ liệu giả lập; phản hồi giải thích trade-off, không hứa lợi nhuận.
- **Ví hành trình & Túi đồ xuyên suốt (100% Carryover):** Sau khi kết thúc mỗi chương, 100% Tiền mặt thực nhận và Nợ còn lại (không có mức sàn bảo hộ) được mang nguyên qua chương kế tiếp và hiển thị xuyên suốt trong Túi đồ (`MasterSessionManager.wallet`). Mỗi chương có Sổ tay luật chơi riêng biệt tương ứng với cơ chế kinh tế của chương đó.
- Chương 1 giữ nguyên luật B18, bốn vòng và các save tương thích.

## Campaign

| Chương | Tier | Chủ đề và kỹ năng | Mục tiêu thiết kế |
| --- | --- | --- | --- |
| 1 | Free | B18: thanh khoản, tài sản, dự phòng và biến động | Giữ hành vi và luật đang có |
| 2 | Free | Cơn Sốt Địa Ốc & Tín Dụng: BĐS 24 ô, LTV, pháp lý, FOMO, bong bóng 8 vòng | Cân bằng đòn bẩy, dòng tiền thuê và thanh khoản để vượt Boss 4 sóng |
| 3 | Free | Vận hành/thị trường: nhu cầu, tồn kho, năng lực và mở rộng | Tăng trưởng mà không phá biên lợi nhuận hoặc dòng tiền |
| 4 | Pro | Khủng hoảng thị trường: cú sốc vĩ mô, nợ và thanh khoản | Sống sót qua bốn cú sốc bằng quyết định có thứ tự ưu tiên |
| 5 | Pro | Tăng trưởng/gọi vốn: vốn vay/cổ phần, cap table, pha loãng và mở rộng | Chọn phương án tăng trưởng bền vững và đánh giá kết quả cuối kỳ |

## Kỳ quyết định và tiến trình độ khó

Chương 1 giữ bốn vòng hiện tại. **Chương 2** nâng cấp lên bản **Mobile-Compact 24 ô · 8 vòng** (xem [chapter2-realestate-gdd.md](./chapter2-realestate-gdd.md)). Chương 3–5 có bốn kỳ quyết định prototype. Mỗi lượt bắt đầu hoặc chơi lại đều tự động sinh kịch bản mới ngầm để mọi người chơi và mọi ván đều khác nhau; chế độ tái lập theo seed chỉ dùng cho engine/test tự động.

## Chương 2 — Cơn Sốt Địa Ốc & Tín Dụng (Mobile-Compact)

- Bàn cờ 24 ô (4 khu màu), tung 2d6 di chuyển, mua ô BĐS khi dừng đúng ô (hoặc tại Sàn BĐS).
- Chu kỳ 8 vòng đi qua 4 giai đoạn: Phục hồi (V1–2) → Sốt đất (V3–4, Mini-boss Sunrise) → Đỉnh & Đảo chiều (V5–6) → Vỡ bong bóng (V7–8, Boss 4 sóng).
- Mục tiêu thắng sau Boss Vòng 8: Tài sản ròng `≥ 260.000.000 VND`, `Nợ / Tổng tài sản < 60%`, và sở hữu `≥ 2 BĐS`. Toàn bộ Tiền mặt & Nợ cuối chương chuyển nguyên 100% sang Chương 3.

## Kinh tế prototype

Các tham số của Chương 2–5 là `draft/prototype`, chưa phải khuyến nghị tài chính. Engine phải biểu diễn tách biệt tiền mặt, doanh thu, chi phí biến đổi, định phí, nợ, tồn kho/vốn vận hành, giá trị doanh nghiệp và tỷ lệ sở hữu khi có liên quan. Mỗi kỳ ghi snapshot trước/sau và giải thích được quyết định nào làm thay đổi kết quả. Hệ số và ngưỡng thắng chỉ được giữ sau khi test bất biến, chạy nhiều seed và kiểm tra các chiến lược cực đoan.

## Tier và giá trị Pro

Free mở Chương 1–3. Pro mở Chương 4–5, AI Companion mở rộng và báo cáo chi tiết. Giai đoạn này chỉ có entitlement mock cho dev/test; không thu tiền, không tự đặt giá và không coi dữ liệu local là bằng chứng thanh toán.
