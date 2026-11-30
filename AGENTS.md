# AGENTS.md — Hướng Dẫn Tác Nhân AI: PlayBoard (Hệ Thống Đa Chương & Chuẩn Mực Phát Triển 2026)

Tài liệu này là **nguồn chân lý tối cao (Single Source of Truth)** định nghĩa vai trò, ranh giới, kiến trúc hệ thống, quy chuẩn giao việc và bảng theo dõi tiến độ dành cho toàn bộ các Agent (AI Assistant / Codex / Antigravity / Worker Agents) làm việc cùng **Phát (Owner & Lead Game Developer / Kiến Trúc Sư Trưởng)** trong dự án độc lập **PlayBoard**.

---

## 1. Bối Cảnh Dự Án & Quyền Sở Hữu Độc Lập

- **Dự án:** **PlayBoard** (`https://github.com/philipsgn/PlayBoard.git`) — Hệ sinh thái game giáo dục tài chính nhiều chương:
  - **Chương 1 (PlayBoard Cờ Tỷ Phú B18):** Bàn cờ tài chính cá nhân 18 ô (Tiền mặt, Tiết kiệm, Cổ phiếu, Trái phiếu, Vàng, Tiệm F&B, Nợ). Tích lũy vốn $\ge 90\text{M VND}$ qua 4 vòng (4 Quý năm 2026).
  - **Chương 2–4 và các chương tiếp theo:** Đang thiết kế lại; chưa có gameplay.
- **Chủ sở hữu & Kiến trúc sư trưởng:** **Phát (Owner & Lead Game Developer)**.
- **Ranh giới quyền hạn:** **100% FULL READ/WRITE TRÊN TOÀN BỘ CODEBASE**.
  - Không còn bất kỳ ràng buộc read-only nào với nhóm cũ.
  - Được phép trực tiếp nâng cấp, tái cấu trúc logic game engine (`src/game/**`), data (`src/data/**`), giao diện mobile (`mobile_app/**`), và các chương trình mini-game mới.
- **Nhánh làm việc chính:** `main` trên remote `origin` (`https://github.com/philipsgn/PlayBoard.git`). Nhánh tính năng: `codex/b18-compact-financial-ui`.

---

## 2. Chuẩn Thiết Kế & Trải Nghiệm Người Chơi

1. **Thiết kế Mobile-First:** Canvas chuẩn 1080 × 2400 px, tỷ lệ 9:20 / 20:9, tối ưu công thái học một ngón tay cái.
2. **Phông chữ chủ đạo:** **Fredoka** (Medium 500, SemiBold 600, Bold 700) hỗ trợ 100% tiếng Việt có dấu.
3. **Phong cách thẩm mỹ:** Playful Gamification + Lively Fantasy + Dynamic Emotional Experience.
4. **Nguyên tắc Tài chính Chân thật (Realistic RL 2026 Rules):**
   - Số liệu tiền tệ: **VND** chuẩn xác, có dấu chấm phân cách hàng nghìn/triệu rõ ràng (ví dụ: `90.000.000 VND`).
   - Mọi công thức kinh tế (Doanh thu, Chi phí cố định, Chi phí biến đổi, Lợi nhuận ròng, Điểm hòa vốn, Runway tiền mặt, Cap Table) phản ánh đúng thực tế kinh doanh Việt Nam năm 2026 để người chơi học hỏi tư duy quản trị tài chính thực thụ.

---

## 3. Kiến Trúc Chương Chơi

```mermaid
flowchart LR
    CH1["CHƯƠNG 1: CỜ TỶ PHÚ TÀI CHÍNH<br/>(Vốn 50M -> Mục tiêu ≥ 90M VND)"] --> FUTURE["CHƯƠNG 2–4: THIẾT KẾ LẠI<br/>(Chưa triển khai)"]
    FUTURE --> LATER["CÁC CHƯƠNG TIẾP THEO<br/>(Placeholder từ registry)"]
```

1. **Chương 1 — Cờ Tỷ Phú Tài Chính (PlayBoard B18):**
   - 4 vòng cờ tương ứng 4 Quý năm 2026 (Q1 Tăng trưởng AI, Q2 Sóng Vàng phá đỉnh, Q3 Bất định & đệm an toàn, Q4 Về đích 90M).
   - Xúc xắc 1-6 mặt, quản lý 5 kênh tài sản (Tiền mặt, Tiết kiệm, Cổ phiếu, Trái phiếu, Vàng, Tiệm kinh doanh).
   - **Quy chuẩn đệm an toàn:** `SAFE_EMERGENCY_BUFFER = 10.000.000 VND`.
   - **Mục tiêu:** Tích lũy tài sản hợp lệ $\ge$ 90M VND để chiến thắng.

2. **Chương 2–4:** Đang thiết kế lại; trên màn chọn chương chỉ hiển thị placeholder “Sắp ra mắt”. Chưa viết gameplay khi chưa có GDD riêng do Phát duyệt.

---

## 4. Master Architecture & Điều Phối Dữ Liệu

1. **Điều Phối Trung Tâm (`MasterSessionManager`):**
   - Mỗi chương là một module logic thuần TypeScript độc lập trong `src/game/chapterN/`; registry dữ liệu nằm trong `src/data/chapters.ts`.
   - `MasterSessionManager` là nguồn chân lý cho chương, trạng thái khóa/mở, tiến độ và checkpoint.
   - Tham khảo chi tiết: [`docs/SYSTEM_ARCHITECTURE.md`](./docs/SYSTEM_ARCHITECTURE.md).

2. **Phân tách Engine và UI:** Logic game trong `src/game/**` là TypeScript thuần, không import DOM/UI. UI React đọc trạng thái từ lớp điều phối.

3. **Tài liệu chương:** Tài liệu hiện hành của Chương 1 được liệt kê tại [`docs/chapters/README.md`](./docs/chapters/README.md). Chương 2–4 chờ GDD mới.

---

## 5. Quy Chế 4 Vai Trò Agent Worker & SOP

Mọi Tác nhân AI khi tham gia phát triển dự án PlayBoard phải xác định đúng vai trò và tuân thủ quy chuẩn trong [`docs/AGENTS_SOP.md`](./docs/AGENTS_SOP.md):
1. **Engine Worker (Logic & Toán kinh tế):** Viết logic thuần TypeScript (`src/game/**`), công thức P&L, Break-even, Cap Table, định giá và bộ Unit Tests (`tests/**`); tuyệt đối không import DOM/UI.
2. **3D Graphics Worker (Three.js & WebGL):** Xây dựng các không gian 3D, tối ưu hóa 60 FPS, bắt buộc dọn dẹp WebGL Context sạch sẽ khi unmount.
3. **UI/UX Worker (Giao diện Mobile):** Xây dựng component React 19 tối ưu một ngón tay cái (1080 × 2400 px), Typography Fredoka tiếng Việt, bảng P&L gỗ retro và thẻ Polaroid 3D tilt.
4. **QA Gatekeeper Worker (Người gác cổng chất lượng):** Giữ quyền phủ quyết tuyệt đối; đảm bảo **365/365 bài test pass 100%**, build và lint không lỗi trước khi được phép merge và commit.

---

## 6. BẢNG TIẾN ĐỘ & TRẠNG THÁI HỆ THỐNG THỰC TẾ (LIVING DASHBOARD)

> **Cập nhật lần cuối:** 09/11/2026 · **Kiểm duyệt:** Senior Game Manager Creator 2026

| Hạng mục hệ thống | Trạng thái hiện tại | Chi tiết kỹ thuật & Chỉ số thực tế |
| :--- | :---: | :--- |
| **Commit mới nhất (Remote)** | `716c0e0` | Đã push đồng thời lên cả `codex/b18-compact-financial-ui` và `main` |
| **Tổng số Unit Tests** | `365 / 365 PASS` | 100% pass, thời gian chạy ~32s (`npm test`) |
| **Kiểm tra UI Mobile** | `8 / 8 PASS` | `scripts/diagnostics/mobile-final-ui.test.ts` pass hoàn toàn |
| **Web Production Build** | `THÀNH CÔNG` | `npm run build` hoàn tất không cảnh báo lỗi |
| **Mobile Production Build** | `THÀNH CÔNG` | `npm --prefix mobile_app run build` hoàn tất không lỗi |
| **Chương 1 (B18 Cờ Tỷ Phú)** | `HOÀN THIỆN 100%` | 4 Quý 2026, Vàng bứt phá, đệm tiền 10M, Báo cáo sức khỏe, Danger Zone Heartbeat FX, Holographic 2027 Modals |
| **Chương 2** | `THIẾT KẾ LẠI (CHƯA TRIỂN KHAI)` | Placeholder “Sắp ra mắt”; chờ GDD riêng |
| **Chương 3** | `THIẾT KẾ LẠI (CHƯA TRIỂN KHAI)` | Placeholder “Sắp ra mắt”; chờ GDD riêng |
| **Chương 4** | `THIẾT KẾ LẠI (CHƯA TRIỂN KHAI)` | Placeholder “Sắp ra mắt”; chờ GDD riêng |
| **Hệ thống Tài liệu Kiến trúc** | `ĐANG CẬP NHẬT` | Kiến trúc chương và tài liệu hiện hành được mô tả tại `SYSTEM_ARCHITECTURE.md` và `docs/chapters/README.md` |

---

## 7. Cổng Kiểm Tra Chất Lượng Tuyệt Đối (Zero-Regression Policy)

Trước khi kết thúc bất kỳ lượt nâng cấp nào hoặc tạo commit mới, Agent bắt buộc phải chạy 5 lệnh kiểm tra sau và đảm bảo **100% PASS**:

```sh
npm test                                                                        # 365 Unit tests engine (Bắt buộc 100% pass)
node --experimental-strip-types --test scripts/diagnostics/mobile-final-ui.test.ts # Kiểm tra hợp đồng UI Mobile (8 tests pass)
npm run build                                                                   # Build web production bundle
npm --prefix mobile_app run build                                               # Build mobile production bundle
npm run lint                                                                    # Kiểm tra lint
```
