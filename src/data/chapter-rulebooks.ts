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
    subtitle: 'Mở quán F&B, quản lý thu–chi & vượt điểm hòa vốn',
    tier: 'free',
    pages: [
      {
        id: 'ch2-carryover',
        title: 'Vốn từ Chương 1 & Chọn Mô Hình',
        badge: 'KHỞI ĐẦU · 6 THÁNG',
        summary: 'Bạn mang nguyên 100% Tiền mặt & Nợ từ Chương 1 để khai trương quán cà phê và vận hành trong 6 Tháng.',
        bullets: [
          'Đầu Tháng 1, chọn 1 trong 3 mô hình: Xe Cà Phê Mang Đi (25M, định phí 12M), Quán Hẻm Ấm Cúng (45M, định phí 22M) hoặc Quán Mặt Tiền Phố (65M, định phí 36M).',
          'Mỗi 1 Vòng đi trọn 18 ô bàn cờ (qua ô Xuất Phát) = 1 Tháng kinh doanh với hóa đơn Thu–Chi rõ ràng.',
          'Mục tiêu cuối Tháng 6: Không phá sản + Tháng 6 có Lãi ròng dương + Tiền mặt ròng ≥ 120.000.000 VND (mang 100% sang Chương 3).',
        ],
        tip: 'Mô hình nhỏ định phí nhẹ nhưng tăng trưởng chậm; quán mặt tiền lãi lớn mùa cao điểm nhưng cần đủ tiền mặt đệm.',
      },
      {
        id: 'ch2-board-stock',
        title: 'Kho Nguyên Liệu & Đánh Giá Quán',
        badge: 'VẬN HÀNH · KHO',
        summary: 'Tung xúc xắc 3D (1–6) qua 18 ô để Nhập Kho, Nâng Cấp, chạy Marketing, Đào Tạo và xử lý Biến Cố.',
        bullets: [
          'Doanh thu tháng = Số ly bán được × Giá bán TB. Nếu Kho hết ly, khách bỏ về làm mất doanh thu và trừ 0,25★ đánh giá.',
          'Có thể bấm Túi đồ → Quán & Kho bất kỳ lúc nào giữa tháng để kiểm tra Điểm Hòa Vốn và nhập thêm nguyên liệu.',
          'Nâng cấp Máy Pha / Menu Signature / Không Gian giúp tăng giá bán mỗi ly và tăng công suất phục vụ giờ cao điểm.',
        ],
        tip: 'Luôn kiểm tra chỉ số Kho trên thanh trạng thái để không bị thiếu nguyên liệu khi gần qua ô Xuất Phát.',
      },
      {
        id: 'ch2-seasons',
        title: '6 Mùa Kinh Doanh & Quỹ Dự Phòng',
        badge: 'MÙA VỤ · DÒNG TIỀN',
        summary: 'Thị trường F&B có tháng vắng khách (Tháng 3 mùa mưa −20% khách) và tháng cao điểm (Tháng 5 lễ hội +24%).',
        bullets: [
          'Tháng 3 mưa bão dễ khiến quán lỗ nếu định phí cao mà chưa nâng cấp giá trị ly hoặc chưa có dự phòng.',
          'Mở Túi đồ → Ngân hàng để gửi Quỹ dự phòng (lãi 0,8%/tháng, rút tức thì) hoặc vay vốn xoay vòng (lãi 2%/tháng) khi kẹt tiền nhập hàng.',
          'Nếu Tháng 3 chuẩn bị tốt, Tháng 4–6 đón Trend và lễ hội sẽ kéo lãi ròng tăng mạnh.',
        ],
        tip: 'Đặt mục tiêu vượt Điểm Hòa Vốn bền vững trước Tháng 4 để Tháng 5–6 bứt phá qua mốc 120M.',
      },
      {
        id: 'ch2-finish',
        title: 'Chấm Sao & Chuyển Sang Chương 3',
        badge: 'VỀ ĐÍCH',
        summary: 'Đạt đủ 3 điều kiện thắng ở cuối Tháng 6 để mở khóa Chương 3 với toàn bộ tiền mặt và nợ thực tế.',
        bullets: [
          '1★: Sống sót 6 tháng, Tháng 6 lãi dương và Tiền mặt ròng ≥ 120M.',
          '2★: Đạt điều kiện thắng kèm Đánh giá ≥ 4,0★ hoặc Tiền mặt ròng ≥ 150M.',
          '3★: Đạt điều kiện thắng với Đánh giá ≥ 4,4★ và hoàn toàn sạch nợ ngân hàng.',
        ],
        tip: 'Trả hết nợ vay trước khi qua ô Xuất Phát Tháng 6 để tối đa Tiền mặt ròng và chạm mốc 3★!',
      },
    ],
  },
  {
    chapterId: 'chapter-3',
    chapterNumber: 3,
    title: 'Sàn Chứng Khoán',
    subtitle: 'Cổ phiếu, cổ tức, lệnh cắt lỗ & vượt bão Black Monday',
    tier: 'free',
    pages: [
      {
        id: 'ch3-board',
        title: '6 kỳ giao dịch trên bàn cờ 18 ô',
        badge: 'KHỞI ĐẦU',
        summary: 'Mang 100% Tiền mặt & Nợ từ Chương 2 bước vào Sàn Chứng Khoán qua 6 kỳ biến động thực chiến.',
        bullets: [
          '1 Kỳ = đi hết 1 vòng 18 ô qua ô Xuất Phát (chốt giá cuối kỳ, trả cổ tức & kích hoạt Lệnh Chờ).',
          'Dừng đúng ô cổ phiếu, Vàng SJC hoặc Sàn Giao Dịch để mua/bán miễn phí 0% phí.',
          'Giao dịch nhanh bất kỳ lúc nào trong Tab Bảng Giá với mức phí 0,25%.',
        ],
        tip: 'Không dùng Margin vay nợ — tập trung quản trị tỷ trọng danh mục và tiền mặt dự phòng.',
      },
      {
        id: 'ch3-assets',
        title: '6 cổ phiếu, IPO SolarX, Vàng & Quỹ an toàn',
        badge: 'DANH MỤC',
        summary: 'Kết hợp nhóm cổ tức phòng thủ, tăng trưởng công nghệ và tài sản trú ẩn thay vì dồn tất tay 1 mã.',
        bullets: [
          'Phòng thủ & cổ tức cao: VNB (4%), FOODMART (3,5%), POWERGRID (6%) giữ giá tốt lúc thị trường sập.',
          'Tăng trưởng & rủi ro: TECHNOVA tăng mạnh nhưng biến động lớn; LANDCO & BYTEVN ẩn chứa bẫy tài chính.',
          'Từ Kỳ 2 mở IPO SOLARX giá ưu đãi 20k; thêm Vàng SJC trú ẩn (+12% khi sập) và Quỹ an toàn lãi 1%/kỳ.',
        ],
        tip: 'Ghé ô Ngân Hàng (ô 6 & 17) để gửi Quỹ an toàn hoặc trả bớt nợ mang từ Chương 2.',
      },
      {
        id: 'ch3-orders',
        title: 'Lệnh Chờ & Né bẫy thao túng giá',
        badge: 'PHÒNG THỦ',
        summary: 'Thông tin báo cáo và Lệnh Chờ tự động giúp bảo vệ thành quả trước các cú sập bất ngờ.',
        bullets: [
          'Bật Lệnh Cắt Lỗ (-12%) hoặc Chốt Lời (+25%) chỉ với 1 chạm (tối đa 3 lệnh đang hoạt động).',
          'Ghé ô Báo Cáo (ô 4) & Cục Giám Sát (ô 15) để thu thập manh mối vạch trần bẫy Bơm Xả ByteVN (Kỳ 3) & LandCo (Kỳ 4).',
          'Kỳ 5 là Đỉnh Giả kéo tăng nóng ngay trước Ngày Thứ Hai Đen Tối ở Kỳ 6.',
        ],
        tip: 'Trước khi bước qua Kỳ 6, hãy bật Cắt Lỗ (-12%) cho nhóm tăng trưởng biến động mạnh và giữ thêm Vàng/phòng thủ.',
      },
      {
        id: 'ch3-win',
        title: 'Điều kiện hoàn thành Chương 3',
        badge: 'CHIẾN THẮNG',
        summary: 'Tăng trưởng tài sản bền vững và đa dạng danh mục để vượt qua Ngày Thứ Hai Đen Tối.',
        bullets: [
          'Tài sản ròng cuối Kỳ 6 đạt tối thiểu 220.000.000 VND (Tiền mặt + Quỹ an toàn + Danh mục - Nợ).',
          'Sở hữu đa dạng tối thiểu 3 mã tài sản khác nhau để không phụ thuộc một cổ phiếu duy nhất.',
          'Hoàn thành Kỳ 6 sẽ tất toán cổ phiếu thành tiền mặt để chuyển 100% sang Chương 4.',
        ],
        tip: 'Mục tiêu Chương 3 không phải đoán trúng đỉnh từng phiên mà là sống sót với danh mục lành mạnh.',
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
