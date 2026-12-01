---
project: playboard-multichapter
document: prd
status: draft
---

# PlayBoard — PRD Mobile Web nhiều chương

## Mục tiêu và nghiệm thu

- Có thư viện năm chương; Free dùng được Chương 1–3, Pro dùng được Chương 4–5.
- Chương 1 vẫn mở ván, lưu/khôi phục và kết thúc theo luật B18 hiện tại.
- Chương 2–5 có engine thuần TypeScript, màn chơi bốn kỳ, kết quả và báo cáo tài chính.
- Campaign lưu tier, trạng thái và checkpoint từng chương; seed nội bộ thuộc state engine nhưng không hiển thị hay cho người chơi chỉnh sửa ở UI; lỗi/JSON hỏng không làm mất save B18 hợp lệ.
- Bộ icon SVG đơn sắc thống nhất, có nhãn trợ năng khi icon truyền nghĩa.
- Chỉ coi release thành công khi Vercel chạy đúng commit trên URL Mobile Preview.

## Phạm vi

### P0

- Chapter registry và điều phối campaign.
- Chọn chương, giới thiệu/setup, gameplay/decision, tổng kết kỳ, kết quả/báo cáo, trạng thái đang lưu/lỗi/khóa.
- Entitlement Free/Pro và mock override chỉ ở dev/test.
- Bốn engine chương mới với seed determinism, log/snapshot, điều kiện kết thúc.
- Migration tương thích cho save Chương 1 và lưu campaign mới.
- Mobile-first UI, tiền VND, SVG monochrome icon set.

### P1

- Tự động random kịch bản ngầm mới mỗi khi bắt đầu hoặc chơi lại lượt mới (chống bắt bài); tuyệt đối không cho người chơi nhập, chọn hoặc sao chép seed ở UI.
- AI Companion mở rộng (offline deterministic trước kỳ quyết định và tổng kết chiến lược cuối chương) và báo cáo chi tiết (kèm biểu đồ dòng tiền) được chặn theo entitlement; thông báo rõ quyền lợi Pro khi chưa mở khóa.
- Thông tin campaign: chương đã hoàn tất, kỹ năng đã học, checkpoint gần nhất.

### Ngoài phạm vi hiện tại

- Cổng thanh toán, giá Pro, đồng bộ tài khoản/cloud và bảng xếp hạng online.
- Giá chứng khoán thật, dự báo thị trường thật hoặc lời khuyên đầu tư cá nhân.
- Thay luật, bố cục và save format của B18 ngoài migration cần thiết.

## Hành trình

Entrance → bản đồ hiện tại → thư viện campaign → giới thiệu chương → bắt đầu ván (tự random ngầm) → bốn kỳ gameplay → tổng kết/kết quả → checkpoint, chơi lượt mới (kịch bản ngầm mới) hoặc quay lại thư viện. Chương 4–5 từ Free mở paywall; dev/test có thể bật Pro mock; production không hiện nút bypass.

## Rủi ro và ràng buộc

- LocalStorage có thể bị chặn/đầy: gameplay tiếp tục trong phiên, thông báo save chưa bền vững.
- Chương mới và chapter selector không được làm nhầm các node/chặng 1.1–1.5 với chương campaign.
- Giá trị Pro lưu ở local chỉ là demo; billing thật sau này phải thay bằng entitlement được xác minh từ provider/backend.
- Vercel Mobile Preview phải trỏ đúng repo, root `mobile_app`, build output `dist`, và nhánh đã xác nhận. Không báo deploy thành công dựa trên HTTP 200 đơn thuần.
