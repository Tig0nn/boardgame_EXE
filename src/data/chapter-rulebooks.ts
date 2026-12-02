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
    subtitle: 'Quản lý 6 nguyên liệu thật, định giá menu & đa kênh F&B',
    tier: 'free',
    pages: [
      {
        id: 'ch2-carryover',
        title: 'Vốn từ Chương 1 & Mô Hình Thực Tế',
        badge: 'Khởi đầu',
        summary: 'Bạn mang nguyên 100% Tiền mặt & Nợ từ Chương 1 để khai trương quán cà phê thật và vận hành qua 6 Tháng.',
        bullets: [
          'Đầu Tháng 1, chọn 1 trong 3 mô hình sát thực tế 2026: Xe Cà Phê Mang Đi (18M · định phí 11M), Quán Hẻm Ấm Cúng (38M · định phí 20M) hoặc Quán Mặt Tiền Phố (60M · định phí 34M).',
          'Mỗi mô hình kèm sẵn lượng nguyên liệu thật (kg Bột phin, hộp Sữa đặc, lít Sữa tươi, gói Matcha, lốc Ly-Nắp) cho 15–18 ngày đầu.',
          'Mỗi 1 Vòng 18 ô = 1 Tháng kinh doanh với hóa đơn P&L chuẩn kế toán (khấu trừ nguyên liệu đúng theo ly đã pha & bán).',
        ],
        tip: 'Mô hình nhỏ dễ xoay vòng thanh khoản; Quán mặt tiền cần nhập đủ sữa/hạt trước khi vào Tháng 4–5 cao điểm.',
      },
      {
        id: 'ch2-inventory-bom',
        title: 'Kho 6 Nguyên Liệu & Định Giá Menu',
        badge: 'Kho & Menu',
        summary: 'Khách tới gọi món quán mới pha: tiêu hao đúng Bột phin, Hạt Espresso, Sữa tươi, Sữa đặc, Matcha và Ly-Nắp.',
        bullets: [
          'Nếu hết Sữa tươi, nhóm Pha Máy & Matcha tạm hết hàng nhưng nhóm Pha Phin (dùng Sữa đặc) vẫn bán bình thường.',
          'Sữa tươi dư cuối tháng hao hụt 35% (còn 12% nếu mua Tủ mát công nghiệp). Hãy dùng nút Nhập Đủ Thông Minh để tránh dư sữa!',
          'Chỉnh giá 3 mức Rẻ / Chuẩn / Cao cấp cho Pha Phin (22k–35k), Pha Máy (34k–52k, cần Máy pha) và Matcha & Trend (38k–58k).',
        ],
        tip: 'Hợp đồng Xưởng Rang (cọc 15M hoàn lại) giúp giảm ngay 18% giá Bột phin & Hạt Espresso mọi tháng sau.',
      },
      {
        id: 'ch2-invest-finance',
        title: 'Đầu Tư Thiết Bị, Đa Kênh & Quỹ SME',
        badge: 'Đầu tư',
        summary: 'Cân đối tiền mặt giữa mua Thiết bị (khấu hao 10%/tháng), mở Đa kênh (GrabFood 22%, Túi rang, Quầy sáng) và Kênh dự phòng.',
        bullets: [
          'Máy pha Espresso 1G/2G mở khóa dòng Pha Máy; Máy xay chuyên nghiệp giảm 8% lượng cà phê pha; Tủ bánh ngọt bán kèm lãi 17k/bánh.',
          'App giao đồ ăn tăng +24% đơn nhưng thu 22% hoa hồng (có thể Bật/Tắt linh hoạt theo giá menu).',
          'Quỹ Tiết Kiệm sinh lãi 0,45%/tháng, Chứng chỉ quỹ 0,7%/tháng, Góp vốn Xưởng rang (20M) chia cổ tức + giảm thêm 5% giá hạt; vay SME lãi 1%/tháng.',
        ],
        tip: 'Đầu tư Máy pha và Tủ bánh từ Tháng 1–2 giúp kịp thu hồi vốn và hưởng lãi kép doanh thu tới Tháng 6.',
      },
      {
        id: 'ch2-finish',
        title: 'Chuẩn Tài Sản Ròng & Sang Chương 3',
        badge: 'Về đích',
        summary: 'Mọi tài sản thiết bị (sau khấu hao), tồn kho, cọc xưởng rang và quỹ đầu tư được tính vào Tài Sản Ròng và chuyển sang Chương 3.',
        bullets: [
          'Điều kiện thắng Tháng 6: Không phá sản + Tháng 6 Lãi ròng dương + Tiền mặt & Tiết kiệm ≥ 15M + Tài sản ròng ≥ 120M VND.',
          'Tài sản ròng = Tiền mặt + Tiết kiệm + CCQ + Vốn góp + Cọc xưởng + Tồn kho + Thiết bị còn lại − Nợ − Nghĩa vụ.',
          'Đạt 3★ khi Tài sản ròng ≥ 145M, Đánh giá ≥ 4,3★ và hoàn toàn sạch nợ ngân hàng.',
        ],
        tip: 'Đừng dồn hết tiền mặt vào máy móc vào phút chót: luôn chừa ≥ 15M tiền mặt/tiết kiệm làm đệm thanh khoản!',
      },
    ],
  },
  {
    chapterId: 'chapter-3',
    chapterNumber: 3,
    title: 'Sàn Chứng Khoán',
    subtitle: 'Giao dịch chuẩn HOSE, đọc P/E–ROE–D/E–OCF, Margin & Nhật ký Quý',
    tier: 'free',
    pages: [
      {
        id: 'ch3-board',
        title: 'Luật Sàn VN 2026 & Đơn Vị Giao Dịch',
        badge: 'Luật sàn',
        summary: 'Mang 100% Thanh khoản & Nợ từ Chương 2 lên sàn giao dịch 6 Quý (1,5 năm) với phí, thuế và quy chuẩn thực tế.',
        bullets: [
          'Cổ phiếu & VN30ETF giao dịch theo lô chẵn 100 đơn vị; phí môi giới 0,15% khi đặt trên Bảng Điện (0% phí khi dừng đúng ô trên bàn cờ) và luôn thu thuế bán 0,1%.',
          'Vàng nhẫn/SJC tính theo đơn vị "chỉ" (9,2M+/chỉ), chênh lệch giá mua–bán (spread) 1,5% khi bán lại.',
          'Cổ tức tiền mặt trả theo quý bị khấu trừ thuế TNCN 5% tại nguồn; Tiết kiệm 1,25%/quý và Quỹ Trái Phiếu 1,8%/quý.',
        ],
        tip: 'Mỗi lệnh Bán đều hiển thị sẵn "Giá hòa vốn sau thuế & phí" để bạn biết chính xác mốc lãi thực trước khi bấm bán.',
      },
      {
        id: 'ch3-assets',
        title: '9 Tài Sản & Cách Soi 4 Chỉ Số Cơ Bản',
        badge: 'Chỉ số thật',
        summary: 'Không có gợi ý sẵn: hãy tự đọc 4 chỉ số P/E, ROE%, Nợ/Vốn (D/E) và Dòng tiền (OCF) để phân biệt mã khỏe và mã rủi ro.',
        bullets: [
          'Nhóm an toàn & cổ tức: VN30ETF (rổ 30 mã lớn), VNB (4,5%), FOODMART (4%), POWERGRID (6%) có OCF dương và ROE ổn định.',
          'Tự soi bẫy tăng trưởng ảo: Mã có P/E vọt cao nhưng ROE thấp, hoặc D/E cao kèm Dòng tiền kinh doanh OCF âm rất dễ tổn thương khi siết tín dụng.',
          'Từ Quý 2 mở bán IPO SOLARX giá ưu đãi 20k/cp; kết hợp thêm Vàng chỉ SJC và Quỹ Trái Phiếu để cân bằng danh mục.',
        ],
        tip: 'Đa dạng ít nhất 3 nhóm tài sản khác nhau (ví dụ: ETF/Cổ tức + Tăng trưởng + Vàng/Trái phiếu) để đủ điều kiện thắng.',
      },
      {
        id: 'ch3-orders',
        title: 'Margin, Call Margin & Lệnh Điều Kiện',
        badge: 'Quản trị',
        summary: 'Đòn bẩy Margin và Lệnh Cắt lỗ / Chốt lời giúp khuếch đại hoặc bảo vệ vốn nếu sử dụng có kỷ luật.',
        bullets: [
          'Vay Ký Quỹ (Margin) tối đa 40% giá trị cổ phiếu/ETF (lãi 3%/quý). Nếu tỷ lệ ký quỹ tụt dưới 35%, hệ thống tự kích hoạt Call Margin bán giải chấp cổ phiếu.',
          'Bật tối đa 3 Lệnh điều kiện tùy chỉnh mốc: Cắt lỗ (−8% / −12% / −18%) hoặc Chốt lời (+15% / +25% / +35%) cho từng mã.',
          'Ghé ô Báo Cáo Tài Chính & Ủy Ban Giám Sát để lưu lại phân tích Dòng tiền OCF và P/E thực tế.',
        ],
        tip: 'Không lạm dụng Margin khi chỉ số Fear & Greed lên cao; luôn đặt sẵn Cắt lỗ cho những mã có biên độ lớn.',
      },
      {
        id: 'ch3-win',
        title: 'Nhật Ký Chốt Quý & Điều Kiện Thắng',
        badge: 'Chiến thắng',
        summary: 'Cuối mỗi Quý, hệ thống đối chiếu lại nhận định của bạn với VNX-Index và ghi nhận chiến lược cho Quý tiếp theo.',
        bullets: [
          'Mục tiêu cuối Quý 6: Tổng Tài sản ròng ≥ 165.000.000 VND (tăng ≥ +37% so với vốn ~120M) + Nắm ≥ 3 nhóm tài sản + Không cháy Call Margin.',
          'Đạt 3★ khi Tài sản ròng ≥ 190M, hoàn toàn sạch nợ & Margin và chưa từng bị Call Margin.',
          'Mỗi lần chọn chiến lược Tấn công / Cân bằng / Phòng thủ đều được đối chiếu tự động ở Quý kế tiếp để bạn rèn tư duy kỷ luật.',
        ],
        tip: 'Đầu tư thực chiến không phải thắng may mắn 1 phiên mà là bảo vệ tài sản và kiểm chứng lý do cho từng quyết định.',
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
