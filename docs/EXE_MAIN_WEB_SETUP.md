# EXE Web theo main — 02/12/2026

Baseline: `3711debdd289af19e9e08e1c26e985d203044c1f` (Phát). Local branch: `codex/exe-main-premium-account-quota`.

## Đã xác minh read-only

- Production `boardgame-exe-mobile-preview.vercel.app`: deployment `dpl_8JUuMe9cJMqxNgwPhA7XPnau3H94`, READY, source baseline trên.
- Hai biến frontend Supabase đã có ở Production; bundle chứa đúng `https://whafkpoyjevhicmsfwtr.supabase.co`. Không yêu cầu nhập lại.
- Public Auth settings HTTP 200, Google provider ENABLED. Chưa thực hiện đăng nhập Google thật hoặc kiểm chứng redirect allowlist.
- Database có `billing_pilot`; chưa có bảng trong `public`. Cloud Save/Pro/quota của main vì vậy chưa thể nghiệm thu runtime.
- `SEPAY_CONNECTION_UNVERIFIED`. Không dùng bằng chứng payOS để xác nhận SePay.

## Source đã hoàn thiện local

- Giữ Google PKCE, Cloud Save/conflict resolution và gameplay 1–5. Không merge backend PR #24; chỉ tái sử dụng phần preview canonical, signed guest identity và quota.
- Một giá 29.000đ/30 ngày (720 giờ); config giá/thời hạn khác không tạo gói khác. Checkout mặc định OFF.
- Chỉ Auth user đã được Supabase `/auth/v1/user` xác minh được mua/xem/restore đơn của chính mình. Mã đơn và license sao chép không cấp quyền cho B. Không nhận quyền Premium từ local/Cloud Save JSON.
- SePay settlement dùng một PostgreSQL RPC: transaction ID, cập nhật đơn và entitlement commit/rollback cùng nhau. Không dùng Upstash để thay thế atomic settlement; legacy Casso không cấp quyền qua luồng SePay này.
- Free What-if: hai preview/ngày theo ngày Việt Nam; Premium unlimited theo entitlement còn hiệu lực trên server. Guest không cần login, dùng cookie ký HttpOnly. Xóa cookie/tạo trình duyệt mới tạo guest khác; đây không phải giới hạn theo con người thực.
- Preview tái sử dụng từ PR #24 cho quyết định Chapter 1; không thay engine, lưu game hoặc tự bổ sung What-if cho engine Chương 2–5.
- Chương 4–5 cần cả entitlement server và tiến trình chương trước. Web client offline không phải DRM; việc phát hành server/API bí mật luôn kiểm tra owner/quota phía server.

## Đúng thứ tự còn lại — cần Owner duyệt Cloud writes

1. Review/apply vào **cùng project** hai SQL: `supabase/migrations/20261202_playboard_auth_and_pro.sql` rồi `supabase/proposals/main_premium_atomic.PROPOSED.sql`. File thứ hai là proposal, chưa áp dụng. Không sửa/drop `billing_pilot`, Auth users, đơn payOS hoặc dữ liệu đang có. Xác minh RLS và service-only RPC sau apply. Chưa dùng CLI để tạo migration chính thức hoặc apply Cloud.
2. Nhập riêng trong Vercel Environment: `SUPABASE_URL=https://whafkpoyjevhicmsfwtr.supabase.co`, `SUPABASE_SERVICE_ROLE_KEY` đúng project; `PRO_LICENSE_SECRET` và `PRO_GUEST_SECRET` ngẫu nhiên riêng (ít nhất 32 bytes); `PRO_PURCHASES_ENABLED=0`. Không đặt secrets với tiền tố VITE_. Hai biến frontend đã có giữ nguyên.
3. Supabase Auth URL Configuration: kiểm tra Site URL/Redirect allowlist có `https://boardgame-exe-mobile-preview.vercel.app/`. Giữ URL Billing cũ nếu còn dùng. Google Cloud OAuth authorized redirect URI phải là `https://whafkpoyjevhicmsfwtr.supabase.co/auth/v1/callback`. Provider đang bật, không cần nhập lại client credentials nếu cấu hình hiện tại đúng.
4. Owner duyệt publish source/PR và triển khai bản sửa này; chưa push/merge/deploy trong tác vụ local này. Sau đó dùng Google A/B thật nghiệm thu login, logout/relogin, Cloud Save/restore/owner isolation, quota và khóa chương. Không coi public Auth settings hoặc tests mock là OAuth E2E PASS.
5. Thanh toán làm sau: Owner kết nối MB trong SePay, xác minh tài khoản/gói phí; cấu hình webhook JSON, Có tiền vào, API Key, prefix PBPRO, URL `https://boardgame-exe-mobile-preview.vercel.app/api/pro/webhook`; đối chiếu chính xác gateway `MBBank` và tài khoản nhận. Chưa thực hiện các thao tác này, không dùng endpoint payOS/Render cũ. Chỉ sau E2E và approval riêng mới bật mua thật.

## QA local

24/24 focused tests PASS (bao gồm PostgreSQL 17 disposable, atomic rollback/concurrency, Auth A/B, quota, guest cookie, preview không đổi save, progression). Root/Mobile TypeScript và hai production builds PASS. API TypeScript PASS. Lint tất cả file source sửa PASS. Không chạy Playwright, không phát PostHog events, không đăng nhập/tạo user hoặc ghi Cloud.

Google/Cloud Save/SePay runtime E2E: NOT VERIFIED. Production giữ nguyên; Billing/payOS/V5/Android/APK không bị tác động.

Nguồn: [SePay webhook](https://docs.sepay.vn/tich-hop-webhooks.html), [Supabase database functions](https://supabase.com/docs/guides/database/functions).
