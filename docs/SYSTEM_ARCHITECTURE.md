# PlayBoard — Kiến trúc hệ thống

## Trạng thái sản phẩm

PlayBoard hiện có Chương 1 (Cờ Tỷ Phú B18) làm gameplay hoạt động. Chương 2–4 đang thiết kế lại và chưa có gameplay. Màn chọn chương dùng nhãn “Sắp ra mắt” cho các chương chưa triển khai; chỉ GDD mới do Phát cung cấp mới là căn cứ xây dựng gameplay.

## Phân lớp

```mermaid
flowchart TD
  UI[React web UI] --> MSM[MasterSessionManager]
  MSM --> Registry[src/data/chapters.ts]
  MSM --> Entitlements[src/game/entitlements.ts]
  MSM --> Chapter1[src/game/chapter1/]
  MSM --> Storage[Checkpoint storage adapter]
```

- `src/data/chapters.ts` là registry dữ liệu cho danh sách chương và metadata hiển thị.
- `MasterSessionManager` là nguồn chân lý cho chương đang chọn, trạng thái khóa/khả dụng, tiến độ, checkpoint và tier.
- Mỗi chương có module logic thuần TypeScript trong `src/game/chapterN/`; module engine không import DOM hay UI.
- UI React hiển thị registry và trạng thái do session manager cung cấp. Entitlement kiểm tra quyền chương và tính năng; tier được lưu trong checkpoint.
- Chương chưa có gameplay chỉ cung cấp trạng thái placeholder và không thể khởi chạy engine.

## Chương 1

Chương 1 tiếp tục dùng game engine B18 hiện có. Khung đa chương bao quanh luồng hiện tại; thay đổi màn hình chọn chương không được thay đổi luật chơi, trạng thái khởi tạo hay hành vi trong ván.

## Entitlement và thanh toán

Các tier ban đầu là Free và Pro. Free có quyền truy cập Chương 1; quyền Pro cho chương nâng cao và tính năng mở rộng được kiểm tra qua lớp entitlement. Giá và danh sách quyền lợi cụ thể chờ Phát xác nhận. Adapter mock chỉ mô phỏng nâng tier cục bộ và không thực hiện thu tiền. Chưa tích hợp Stripe, RevenueCat hoặc Google Play Billing.

## Lưu trữ và tương thích

`MasterSessionManager` lưu trạng thái phiên và checkpoint qua adapter storage. Khi bổ sung schema mới, phải tiếp tục đọc được save Chương 1 hiện có; dữ liệu cũ được khởi tạo với Chương 1 và tier Free nếu chưa có trường tương ứng.

## Kiểm thử hồi quy

Giữ nguyên các bài kiểm thử engine hiện hữu. Bổ sung test cho registry, entitlement, chuyển trạng thái chương, checkpoint, tier và khả năng khôi phục save cũ. Trước mỗi commit phải chạy các cổng trong `AGENTS.md` cùng `npm run lint`.
