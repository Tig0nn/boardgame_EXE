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
- Luồng điều hướng chính gồm 3 Tab: Tab 1 (Màn hình chào PLAY) → Tab 2 (Bản đồ 5 Đảo = 5 Chương, thanh đáy chỉ giữ duy nhất 1 icon **Tổng quan** giới thiệu chi tiết trò chơi) → Tab 3 (Mở ngay Sổ tay luật chơi riêng của Chương được chọn trước khi vào ván, tôn trọng tùy chọn tự hiện luật).
- Mỗi chương (1–5) có bộ Sổ tay luật chơi riêng; **Túi đồ xuyên suốt** hiển thị liên tục vốn mang theo, số dư chốt từng chương và bài học từ Chương 1 đến Chương cuối.
- Sau khi hoàn thành một chương, 100% Tiền mặt còn lại và Nợ còn lại (không có sàn tối thiểu) tự động chuyển sang làm vốn/nợ đầu kỳ cho chương tiếp theo.
- Campaign lưu tier, ví carryover, trạng thái và checkpoint từng chương; seed nội bộ thuộc state engine nhưng không hiển thị hay cho người chơi chỉnh sửa ở UI; lỗi/JSON hỏng không làm mất save B18 hợp lệ.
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

Entrance → bản đồ 5 Đảo (1 icon Tổng quan duy nhất) → chạm Đảo Chương N → Sổ tay luật chơi riêng Chương N → vào chơi (nút Túi đồ xuyên suốt & nút Luật chơi `?`) → hoàn thành & lưu 100% Tiền mặt/Nợ sang Chương N+1 → quay lại Bản đồ. Chương 4–5 từ Free giữ trạng thái khóa; dev/test có thể bật Pro mock trong Tổng quan; production không hiện nút bypass.

## Rủi ro và ràng buộc

- LocalStorage có thể bị chặn/đầy: gameplay tiếp tục trong phiên, thông báo save chưa bền vững.
- Chương mới và chapter selector không được làm nhầm các node/chặng 1.1–1.5 với chương campaign.
- Giá trị Pro lưu ở local chỉ là demo; billing thật sau này phải thay bằng entitlement được xác minh từ provider/backend.
- Vercel Mobile Preview phải trỏ đúng repo, root `mobile_app`, build output `dist`, và nhánh đã xác nhận. Không báo deploy thành công dựa trên HTTP 200 đơn thuần.
