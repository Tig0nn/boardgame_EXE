---
project: playboard-multichapter
document: interaction
status: draft
---

# PlayBoard — tương tác campaign 5 chương

## Điều hướng

- Từ Entrance, người chơi vào bản đồ Chương 1 như hiện tại; một CTA riêng mở thư viện campaign.
- Thư viện đọc registry: thẻ chương hiện trạng thái `available`, `in-progress`, `completed`, `coming-soon` hoặc `locked` và badge Free/Pro.
- Chọn chương khả dụng mở intro/setup. Chọn chương Pro khi Free mở paywall; nút đóng/quay lại luôn trả về vị trí trước đó.
- Trong ván, các panel giao dịch và sổ tay không reset state. Kết quả có đường về thư viện, chơi lại hoặc tiếp tục chương.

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
