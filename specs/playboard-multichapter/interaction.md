---
project: playboard-multichapter
document: interaction
status: draft
---

# PlayBoard — tương tác campaign 5 chương

## Điều hướng

- **Tab 1 (`Entrance`)**: Bấm Play để mở **Tab 2 (`Map`)**.
- **Tab 2 (`Map`)**: Thanh đáy chỉ hiển thị **1 icon duy nhất: Tổng quan** (mở modal giải thích chi tiết về PlayBoard, 5 Chương và quy tắc xuyên suốt). 5 hòn đảo trên Map nối trực tiếp với 5 Chương trong registry (`available`, `completed`, `coming-soon`, `locked`).
- **Tab 3 (Sổ tay luật chơi Chương N)**: Bấm vào đảo đã mở sẽ mở ngay Sổ tay luật chơi riêng của chương đó (tôn trọng Cài đặt tự hiện), bấm Bắt đầu để vào ván.
- Trong ván chơi của mọi chương đều có nút **Túi đồ xuyên suốt** (xem Tiền mặt/Nợ mang từ chương trước & tiến trình 5 chương) và nút **Luật chơi (`?`)** của đúng chương đó. Kết quả cuối chương ghi nhận 100% Tiền mặt & Nợ mang sang chương kế tiếp.

## Màn hình dùng chung

| Screen | Hành động chính | Trạng thái/biên |
| --- | --- | --- |
| Campaign library | Chọn/tiếp tục chương, mở Pro | Loading, save lỗi, lock, Pro, hoàn thành |
| Chapter intro/setup | Xem mục tiêu/rủi ro, bắt đầu/khôi phục | Tự động random kịch bản ngầm mới; không hiển thị hay cho nhập seed |
| Chapter run | Chọn quyết định kỳ, xem cash/P&L/risk | Không cho dispatch action trùng hoặc sai phase; ẩn seed và thông số % ẩn |
| Round report | Đọc thay đổi và tiếp tục | Dữ liệu thiếu hiển thị “chưa đủ”, không tự bịa |
| Chapter result | Xem thắng/thua, báo cáo, chơi lượt mới | Kết quả cuối không cộng hai lần khi reload; chơi lượt mới sinh kịch bản ngầm khác |
| Pro paywall | Xem quyền lợi và quay lại | Production không có nút kích hoạt mock |

## Engine hợp đồng tương tác

Mỗi engine nhận cấu hình seed và difficulty profile, tạo serializable state; xử lý action có kiểm tra phase; trả state mới, log/snapshot, progress và kết quả. UI không tự tính tiền hoặc xác suất. `MasterSessionManager` xác nhận chapter access trước khi engine được tạo và lưu checkpoint sau action/kỳ.

## Bảo toàn save

Khi campaign store chưa đánh dấu migration, đọc save B18 cũ, validate bằng bộ khôi phục hiện có và chép nguyên save vào checkpoint Chương 1. Chỉ đánh dấu migration sau khi checkpoint ghi thành công. Save lỗi hoặc storage không dùng được không được ghi đè save hợp lệ; cho người chơi tiếp tục trong phiên và báo trạng thái.

## Khả năng tiếp cận

Icon có tên trợ năng khi đứng độc lập; icon trang trí bị ẩn khỏi accessibility tree. Trạng thái khóa/progress phải có chữ, không chỉ dựa vào màu. Nút có vùng chạm mobile và focus-visible.
