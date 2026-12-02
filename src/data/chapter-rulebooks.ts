import type { ChapterId, SubscriptionTier } from './chapters.ts'

export interface ChapterRulebookPage {
  id: string
  title: string
  badge: string
  summary: string
  bullets: string[]
  tip: string
}

export interface ChapterRulebook {
  chapterId: ChapterId
  chapterNumber: number
  title: string
  subtitle: string
  tier: SubscriptionTier
  pages: readonly ChapterRulebookPage[]
}

export const CHAPTER_RULEBOOKS: readonly ChapterRulebook[] = [
  {
    chapterId: 'chapter-1',
    chapterNumber: 1,
    title: 'Cờ Tỷ Phú B18',
    subtitle: 'Quản lý vốn cá nhân qua bốn vòng',
    tier: 'free',
    pages: [
      {
        id: 'ch1-goal',
        title: 'Đích đến 90 Triệu',
        badge: 'MỤC TIÊU',
        summary: 'Khởi đầu với 50.000.000 VND qua đúng 4 vòng để đạt nguồn tiền về đích hợp lệ tối thiểu 90.000.000 VND.',
        bullets: [
          'Tiền về đích = Tiền mặt + Tiết kiệm rút được + Giá trị thanh lý cổ phiếu, trái phiếu & vàng sau phí − Nợ vay khẩn cấp.',
          'Quán kinh doanh chưa bán không tự cộng vào tiền về đích; cần cân nhắc thời điểm thu hồi vốn.',
          '100% Tiền mặt và Nợ còn lại khi kết thúc Chương 1 sẽ theo bạn sang Chương 2.',
        ],
        tip: 'Luôn chừa một phần tiền mặt làm đệm chi tiêu khi gặp sự kiện bất ngờ.',
      },
      {
        id: 'ch1-board',
        title: 'Bàn cờ cơ hội 18 ô',
        badge: 'BÀN CỜ',
        summary: 'Mỗi vòng đi qua các ô Tài chính, Cơ hội đầu tư, Khóa học nâng thu nhập và Sự kiện vĩ mô.',
        bullets: [
          'Qua ô Xuất phát nhận lương cơ bản và tổng kết các khoản đáo hạn, chi phí định kỳ.',
          'Ngân hàng cho gửi tiết kiệm các kỳ hạn 1, 2 hoặc 3 vòng; rút sớm mất phần lãi chưa nhận.',
          'Cổ phiếu, Trái phiếu, Vàng và Tiệm kinh doanh phản ứng khác nhau theo từng biến cố thị trường.',
        ],
        tip: 'Không bỏ toàn bộ tiền vào một tài sản kém thanh khoản ở vòng cuối.',
      },
      {
        id: 'ch1-turn',
        title: 'Quy trình một lượt chơi',
        badge: 'LUẬT CHƠI',
        summary: 'Gieo xúc xắc, xử lý ô dừng, và chủ động cân đối danh mục trước khi kết thúc lượt.',
        bullets: [
          'Thiếu tiền mặt khi gặp chi phí bắt buộc sẽ kích hoạt màn hình Nguồn thanh toán (bán tài sản, rút tiết kiệm hoặc vay nợ).',
          'Mỗi hành động mua/gửi tại ô cơ hội là một quyết định đơn lẻ rõ ràng.',
          'Theo dõi Túi đồ xuyên suốt bất kỳ lúc nào để xem danh mục, lịch sử giao dịch và khoản nợ.',
        ],
        tip: 'Vay nợ khẩn cấp giúp vượt qua thiếu hụt tạm thời nhưng làm giảm tiền ròng về đích.',
      },
      {
        id: 'ch1-risk',
        title: 'Quản trị rủi ro & Chuyển chương',
        badge: 'CHUYỂN CHƯƠNG',
        summary: 'Không có sàn bảo hộ khi chuyển chương: kết quả thực tế ở Chương 1 quyết định vốn khởi đầu Chương 2.',
        bullets: [
          'Hoàn thành hợp lệ Chương 1 để mở khóa Đảo Chương 2 trên bản đồ hành trình.',
          'Toàn bộ Tiền mặt thực nhận và Nợ còn lại được giữ nguyên 100% sang chương tiếp theo.',
          'Tâm thế chủ động: cân đối tăng trưởng và an toàn thanh khoản ngay từ vòng đầu.',
        ],
        tip: 'Về đích với dư tiền mặt cao và sạch nợ sẽ giúp khởi nghiệp ở Chương 2 thuận lợi hơn nhiều.',
      },
    ],
  },
  {
    chapterId: 'chapter-2',
    chapterNumber: 2,
    title: 'Khởi Nghiệp Quán Cà Phê',
    subtitle: 'Thiết lập đầu ván, ứng biến trực tiếp trên từng ô qua 6 Tháng F&B',
    tier: 'free',
    pages: [
      {
        id: 'ch2-carryover',
        title: 'Thiết Lập Đầu Ván & Chơi Trên Ô',
        badge: 'Khởi đầu',
        summary: 'Mang 100% Tiền mặt & Nợ từ Chương 1 để chọn Giá bán khởi điểm và Mô hình quán, sau đó chỉ tung xúc xắc & xử lý ngay tại ô dừng.',
        bullets: [
          'Bước đầu duy nhất: Chọn mức Giá bán khởi điểm (Rẻ / Chuẩn / Cao cấp) rồi chọn Mô hình (Xe mang đi 18M · Quán hẻm 38M · Mặt tiền 60M).',
          'Mỗi mô hình kèm sẵn lượng nguyên liệu thật (Bột phin, Sữa đặc, Sữa tươi, Matcha, Ly-Nắp) cho nửa đầu Tháng 1.',
          'Mỗi vòng 18 ô = 1 Tháng kinh doanh; dừng tại ô nào tính toán & bấm chọn hành động trực tiếp trên ô đó.',
        ],
        tip: 'Không cần mở bảng quản lý phức tạp: cứ tung xúc xắc và ứng biến theo từng ô giống hệt Chương 1.',
      },
      {
        id: 'ch2-inventory-bom',
        title: 'Ô Nguyên Liệu, Trend & Hao Hụt Sữa',
        badge: 'Trên ô',
        summary: 'Khách tới gọi món quán mới pha & trừ đúng 6 nguyên liệu vật lý. Hết nguyên liệu nào chỉ lỡ món dùng nguyên liệu đó.',
        bullets: [
          'Dừng ô Nguyên Liệu có sẵn nút "Nhập vừa đủ bán Tháng này" tự tính đúng kg/lít/lốc còn thiếu để không dư quá tay.',
          'Nếu thiếu Sữa tươi thì nhóm Pha Máy & Matcha tạm nghỉ, nhưng nhóm Pha Phin (dùng Sữa đặc) vẫn bán bình thường.',
          'Sữa tươi tồn cuối tháng hao hụt 35% (giảm còn 12% nếu mua Tủ mát ở ô Thiết Bị). Ô Trend cho nhận đơn văn phòng giao ngay.',
        ],
        tip: 'Canh nhập vừa đủ trước khi qua ô Xuất Phát để không mất điểm ★ vì thiếu ly phục vụ khách.',
      },
      {
        id: 'ch2-invest-finance',
        title: 'Ô Thiết Bị, Ngân Hàng & Túi Đồ',
        badge: 'Đầu tư',
        summary: 'Mọi nâng cấp thiết bị, ký Hợp đồng Xưởng rang hay gửi/rút Tiết kiệm, vay vốn đều xử lý gọn trên ô khi dừng lại.',
        bullets: [
          'Dừng ô Thiết Bị cho đầu tư trực tiếp Máy pha Espresso 1G (mở nhóm Pha Máy), Tủ mát bảo quản sữa, Tủ bánh ngọt hoặc Hợp đồng Xưởng rang (−18% giá hạt).',
          'Dừng ô Ngân Hàng cho gửi/rút Tiết kiệm (0,45%/tháng), mua Chứng chỉ quỹ (0,7%/tháng), vay/trả nợ SME (1%/tháng) hoặc tất toán nghĩa vụ hoãn.',
          'Nút Túi đồ ở góc dưới chỉ dùng để xem lại tồn kho, menu đang áp dụng, dự kiến P&L và Sổ ghi chép kế toán.',
        ],
        tip: 'Chừa sẵn một khoản tiền mặt khi qua các ô Sự Kiện hoặc Thuế Phí để không phải hoãn nộp chịu phụ phí.',
      },
      {
        id: 'ch2-finish',
        title: 'Chốt Tháng 1 Chạm & Chuẩn 120M',
        badge: 'Về đích',
        summary: 'Qua ô Xuất Phát xem hóa đơn Thu–Chi cuối tháng rồi bấm Sang Tháng mới; tài sản thiết bị & tồn kho tính vào Tài Sản Ròng.',
        bullets: [
          'Điều kiện thắng Tháng 6: Không phá sản + Tháng 6 Lãi ròng dương + Tiền mặt & Tiết kiệm ≥ 15M + Tài sản ròng ≥ 120M VND.',
          'Tài sản ròng = Tiền mặt + Tiết kiệm + CCQ + Vốn góp + Cọc xưởng + Tồn kho + Thiết bị (sau khấu hao) − Nợ − Nghĩa vụ.',
          'Đạt 3★ khi Tài sản ròng ≥ 145M, Đánh giá ≥ 4,3★ và sạch hoàn toàn nợ vay.',
        ],
        tip: 'Giữ đệm Tiền mặt + Tiết kiệm từ 15M trở lên vào Tháng 6 để chắc chắn đạt đủ cả 4 tiêu chí.',
      },
    ],
  },
  {
    chapterId: 'chapter-3',
    chapterNumber: 3,
    title: 'Sàn Chứng Khoán',
    subtitle: 'Chọn gói vốn đầu ván, giao dịch & quản trị rủi ro trực tiếp trên từng ô',
    tier: 'free',
    pages: [
      {
        id: 'ch3-board',
        title: 'Chiến Lược Khởi Đầu & Luật Ô',
        badge: 'Khởi đầu',
        summary: 'Mang 100% Thanh khoản & Nợ từ Chương 2 để chọn 1 trong 3 gói khởi đầu Quý 1, sau đó tung xúc xắc giao dịch ngay trên từng ô.',
        bullets: [
          'Đầu ván chọn: 100% Tiền mặt (tự đi từng ô), An Toàn (VN30ETF + POWERGRID + 2 chỉ Vàng) hoặc Cân Bằng (VN30ETF + VNB + Quỹ Trái Phiếu 15M).',
          'Mua/bán cổ phiếu theo lô 100 cp với 0% phí môi giới tại ô (chỉ trừ thuế bán 0,1%); Vàng SJC tính theo chỉ (9,2M+/chỉ, spread 1,5%).',
          'Cổ tức trả hàng quý khấu trừ 5% thuế TNCN tại nguồn; Tiết kiệm sinh lời 1,25%/quý và Quỹ Trái Phiếu 1,8%/quý.',
        ],
        tip: 'Gói An Toàn giúp bạn có sẵn đủ 3 nhóm tài sản ngay đầu Quý 1 để vừa chơi vừa học nhịp thị trường.',
      },
      {
        id: 'ch3-assets',
        title: 'Đọc 4 Chỉ Số Thật Ngay Trên Ô',
        badge: 'Trên ô',
        summary: 'Mỗi ô cổ phiếu, Báo cáo và Tin tức đều hiển thị sẵn P/E, ROE%, Nợ/Vốn (D/E) và Dòng tiền OCF để bạn tự cân nhắc trước khi bấm.',
        bullets: [
          'Nhóm nền tảng & cổ tức: VN30ETF (rổ 30 mã lớn), VNB (4,5%), FOODMART (4%), POWERGRID (6%), TECHNOVA và SOLARX (mở IPO từ Quý 2).',
          'Cẩn trọng với mã có P/E quá cao so với ROE hoặc hệ số nợ D/E cao đi kèm dòng tiền kinh doanh OCF âm.',
          'Dừng ô Báo Cáo hoặc Ủy Ban Giám Sát để lưu ghi chú phân tích, mua Vàng phòng thủ hoặc thoát nhanh vị thế rủi ro.',
        ],
        tip: 'Mục tiêu bắt buộc có ≥ 3 nhóm tài sản khác nhau nên hãy kết hợp cả Cổ phiếu/ETF và Vàng.',
      },
      {
        id: 'ch3-orders',
        title: 'Cắt Lỗ −12%, Margin & Túi Đồ',
        badge: 'Quản trị',
        summary: 'Bật lệnh bảo vệ vốn và giao dịch quỹ/Margin ngay trên ô Ngân Hàng & Cổ Phiếu; Túi đồ chỉ để tra cứu danh mục & định giá.',
        bullets: [
          'Khi dừng tại ô của mã bạn đang nắm giữ, bạn có thể bấm "Bật Cắt Lỗ tự động −12%" (0đ, tối đa 3 lệnh) để tự động bảo vệ vốn qua các quý.',
          'Dừng ô Ngân Hàng cho gửi/rút Tiết kiệm, mua Quỹ Trái Phiếu, trả nợ cũ hoặc vay/trả Margin (tối đa 40% giá trị cổ phiếu, lãi 3%/quý).',
          'Nếu tỷ lệ ký quỹ tụt xuống dưới 35%, hệ thống tự kích hoạt Call Margin bán giải chấp cổ phiếu theo lô.',
        ],
        tip: 'Mở Túi đồ để xem giá hòa vốn sau phí/thuế của từng mã đang cầm và bảng P/E–ROE–D/E–OCF của 9 tài sản.',
      },
      {
        id: 'ch3-win',
        title: 'Chốt Quý 1 Chạm & Mục Tiêu 165M',
        badge: 'Về đích',
        summary: 'Qua ô Xuất Phát hệ thống cập nhật giá quý mới, chia cổ tức & tính lãi rồi bấm 1 chạm Sang Quý mới.',
        bullets: [
          'Cuối Quý 6 cần đạt đồng thời 3 điều kiện: Tổng Tài sản ròng ≥ 165.000.000 VND + Nắm ≥ 3 nhóm tài sản + Không bị Call Margin.',
          'Đạt 3★ khi Tài sản ròng ≥ 190M, sạch hoàn toàn nợ/Margin và chưa từng dính Call Margin.',
          'Không cần điền nhật ký rườm rà giữa ván: tập trung tính toán các con số ngay trên mỗi ô dừng lại.',
        ],
        tip: 'Giữ cân bằng giữa cổ phiếu sinh lời, Vàng trú ẩn và Quỹ Trái Phiếu giúp tài sản đứng vững qua quý biến động mạnh.',
      },
    ],
  },
  {
    chapterId: 'chapter-4',
    chapterNumber: 4,
    title: 'Khủng hoảng thị trường',
    subtitle: 'Phòng thủ danh mục và thanh khoản',
    tier: 'pro',
    pages: [
      {
        id: 'ch4-shock',
        title: 'Sống sót qua 4 cú sốc vĩ mô',
        badge: 'KHỦNG HOẢNG · PRO',
        summary: 'Lạm phát, đảo chiều lãi suất và suy giảm sức mua đồng thời tấn công dòng tiền doanh nghiệp.',
        bullets: [
          'Kế thừa nguyên vẹn 100% Tiền mặt và Nợ còn lại từ Chương 3.',
          'Thị trường biến động hai chiều rất mạnh: sai thứ tự ưu tiên thanh khoản sẽ dẫn tới trễ nghĩa vụ nợ.',
          'Mục tiêu tối thượng là bảo toàn khả năng thanh toán thay vì chạy theo lợi nhuận bằng đòn bẩy.',
        ],
        tip: 'Trong khủng hoảng, tiền mặt có sẵn là lá chắn giá trị nhất.',
      },
      {
        id: 'ch4-options',
        title: 'Thanh khoản, Phòng vệ & Đòn bẩy',
        badge: 'QUYẾT ĐỊNH',
        summary: 'Ba phương án phòng thủ và phản công trước cú sốc thị trường.',
        bullets: [
          'Giữ thanh khoản: giảm mức tiếp xúc rủi ro, tốn chi phí tối thiểu để trả nghĩa vụ đúng hạn.',
          'Phòng vệ có chi phí: trả phí bảo hiểm để hãm bớt thiệt hại nếu cú sốc đảo chiều mạnh.',
          'Đặt cược hồi phục: vay thêm và nâng tiếp xúc thị trường — lãi lớn nếu hồi phục nhưng dễ vỡ nợ nếu xấu đi.',
        ],
        tip: 'Tránh dùng đòn bẩy khi đệm thanh khoản đang xuống thấp hoặc đã có nghĩa vụ trễ.',
      },
      {
        id: 'ch4-metrics',
        title: 'Theo dõi Đệm thanh khoản & Rủi ro',
        badge: 'CHỈ SỐ',
        summary: 'Ba cảnh báo đỏ quyết định doanh nghiệp có vượt qua suy thoái hay không.',
        bullets: [
          'Rủi ro danh mục (%) tăng vọt khi mức tiếp xúc lớn gặp cú sốc bất lợi.',
          'Đệm thanh khoản phản ánh phần tiền mặt dự phòng còn lại sau nghĩa vụ trong kỳ.',
          'Nghĩa vụ trễ hạn xuất hiện bất kỳ kỳ nào cũng sẽ tước điều kiện thắng của chương.',
        ],
        tip: 'Cố vấn AI Pro sẽ cảnh báo sớm ngay trên thẻ phương án nếu tỷ lệ rủi ro tiệm cận ngưỡng nguy hiểm.',
      },
      {
        id: 'ch4-win',
        title: 'Điều kiện vượt khủng hoảng',
        badge: 'CHIẾN THẮNG',
        summary: 'Giữ doanh nghiệp đứng vững và sạch nghĩa vụ trễ sau 4 kỳ sóng gió để bước vào vòng tăng trưởng.',
        bullets: [
          'Còn tối thiểu 10.000.000 VND tiền mặt và không vượt trần nợ cho phép.',
          'Rủi ro danh mục kết thúc dưới hoặc bằng 85% và không phát sinh nghĩa vụ trễ hạn (0 lần).',
          '100% Tiền mặt và Nợ cuối kỳ tiếp tục đi theo bạn sang Chương cuối.',
        ],
        tip: 'Không có nghĩa vụ trễ hạn quan trọng hơn mọi khoản lợi nhuận ngắn hạn.',
      },
    ],
  },
  {
    chapterId: 'chapter-5',
    chapterNumber: 5,
    title: 'Tăng trưởng & gọi vốn',
    subtitle: 'Mở rộng doanh nghiệp có kỷ luật',
    tier: 'pro',
    pages: [
      {
        id: 'ch5-scale',
        title: 'Bài toán vốn và quyền kiểm soát',
        badge: 'ĐÍCH CUỐI · PRO',
        summary: 'Chương cuối thử thách tư duy cấu trúc vốn: tăng giá trị doanh nghiệp mà vẫn giữ vững quyền làm chủ.',
        bullets: [
          'Mang 100% Tiền mặt và Nợ còn lại từ Chương 4 bước vào chặng mở rộng quy mô.',
          'Mỗi kỳ phải đánh đổi giữa tốc độ tăng trưởng, chi phí nợ vay và tỷ lệ pha loãng cổ phần.',
          'Cân đối cả dòng tiền hiện tại lẫn định giá doanh nghiệp sau 4 kỳ.',
        ],
        tip: 'Gọi vốn cổ phần giúp thêm tiền mặt ngay nhưng vĩnh viễn giảm tỷ lệ sở hữu.',
      },
      {
        id: 'ch5-capital',
        title: '3 Nguồn vốn Mở rộng',
        badge: 'QUYẾT ĐỊNH',
        summary: 'Chọn giữa Tăng trưởng hữu cơ, Vốn vay hoặc Gọi vốn cổ phần trong từng bối cảnh.',
        bullets: [
          'Tăng trưởng từ dòng tiền: không thêm nợ, không pha loãng, tốc độ mở rộng vừa phải.',
          'Dùng vốn vay: giữ nguyên 100% tỷ lệ sở hữu hiện có nhưng tăng nợ và áp lực dòng tiền.',
          'Gọi vốn cổ phần: tăng tiền mặt và giá trị doanh nghiệp mạnh nhất, đổi lại giảm 5% sở hữu mỗi lần gọi.',
        ],
        tip: 'Kết hợp linh hoạt các nguồn vốn theo từng kỳ thay vì phụ thuộc duy nhất một kênh.',
      },
      {
        id: 'ch5-captable',
        title: 'Giá trị doanh nghiệp & Sở hữu sáng lập',
        badge: 'CHỈ SỐ',
        summary: 'Theo dõi hai chỉ số chiến lược quyết định vị thế của bạn khi kết thúc hành trình PlayBoard.',
        bullets: [
          'Sở hữu nhà sáng lập bắt đầu từ 100% và giảm dần sau mỗi vòng gọi vốn cổ phần.',
          'Giá trị doanh nghiệp tăng theo phần mở rộng chiến lược và lãi/lỗ vận hành thực tế từng kỳ.',
          'Nợ cao vượt mức an toàn sẽ kéo nặng bảng cân đối vào cuối chương.',
        ],
        tip: 'Giữ sở hữu sáng lập không rơi xuống dưới mốc 65% để bảo vệ quyền kiểm soát.',
      },
      {
        id: 'ch5-win',
        title: 'Điều kiện hoàn thành Đích cuối',
        badge: 'CHIẾN THẮNG',
        summary: 'Chạm ngưỡng doanh nghiệp tăng trưởng bền vững cả về quy mô, lợi nhuận lẫn quyền làm chủ.',
        bullets: [
          'Lãi vận hành tích lũy không âm, tiền mặt từ 200.000.000 VND và nợ không vượt 180.000.000 VND.',
          'Tỷ lệ sở hữu nhà sáng lập tối thiểu 65% và Giá trị doanh nghiệp đạt từ 500.000.000 VND trở lên.',
          'Hoàn tất hành trình 5 Chương — bảng Túi đồ ghi nhận toàn bộ dấu ấn tài chính từ Chương 1 tới Chương 5.',
        ],
        tip: 'Xem lại Biểu đồ dòng tiền và Tổng kết chiến lược AI sau mỗi lượt để hoàn thiện tư duy phân bổ vốn.',
      },
    ],
  },
] as const

export function getChapterRulebook(chapterId: ChapterId): ChapterRulebook {
  return CHAPTER_RULEBOOKS.find(book => book.chapterId === chapterId) ?? CHAPTER_RULEBOOKS[0]
}
