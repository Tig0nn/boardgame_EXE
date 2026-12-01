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
    title: 'Cơn Sốt Địa Ốc & Tín Dụng',
    subtitle: 'Bất động sản, đòn bẩy LTV, pháp lý & vượt bong bóng',
    tier: 'free',
    pages: [
      {
        id: 'ch2-carryover',
        title: 'Vốn từ Chương 1 & Mục tiêu Vòng 8',
        badge: 'KHỞI ĐẦU · MỤC TIÊU',
        summary: 'Bạn mang nguyên 100% Tiền mặt & Nợ từ Chương 1 vào thị trường địa ốc 8 vòng (Phục hồi → Sốt đất → Đảo chiều → Vỡ bong bóng).',
        bullets: [
          'Đầu Vòng 1, Cô Lan mở gói vay ưu đãi 150.000.000 VND (5%/năm cố định 3 vòng đầu, sau đó thả nổi theo lãi cơ sở).',
          'Mục tiêu bắt buộc sau Boss Vòng 8: Tài sản ròng ≥ 260.000.000 VND, Tỷ lệ Nợ/Tổng tài sản < 60%, và Sở hữu ≥ 2 BĐS.',
          'Kết thúc Chương 2, 100% Tiền mặt & Nợ còn lại sẽ tiếp tục theo bạn sang Chương 3.',
        ],
        tip: 'Vay hết hạn mức ở vòng đầu giúp tăng tốc nhanh nhưng lãi thả nổi ở V6–V8 có thể tăng gấp 2–3 lần.',
      },
      {
        id: 'ch2-board-legal',
        title: 'Bàn cờ 18 ô 4 khu & Pháp lý',
        badge: 'BÀN CỜ & PHÁP LÝ',
        summary: 'Tung xúc xắc 3D (1–6) di chuyển nhân vật qua Chợ Cũ, Dân Cư Mới, Thương Mại và Công Nghiệp; chỉ được mua ô đang dừng (hoặc qua Sàn BĐS ở ô 11) và mở Túi đồ để quản lý.',
        bullets: [
          'Mỗi giao dịch chịu ~1,8% phí khi mua và ~3,8% phí + 12% thuế lãi khi bán: mua bán ngay cùng vòng sẽ lỗ.',
          '5 nhóm tài sản có độ nhạy (Beta) & dòng tiền thuê khác nhau: Đất nền tăng bốc nhưng không có thuê; Kho xưởng ổn định nhất.',
          'Cải tạo BĐS có nhà cho thuê (tối đa Cấp 2, 1 cấp/vòng): Cấp 1 tốn 15% (+25% thuê, +10% giá); Cấp 2 tốn 20% (tổng +50% thuê, +18% giá, +15% bảo trì).',
          'Phân biệt Sổ hồng/Sổ đỏ (vay tới 65–75% LTV), Giấy tay (không vay được, rủi ro tranh chấp) và Quy hoạch treo (ô Ven Sông).',
        ],
        tip: 'Đất có Sổ đỏ/Sổ hồng an toàn để thế chấp; có thể tốn 8M Thẩm định pháp lý để phòng rủi ro đóng băng.',
      },
      {
        id: 'ch2-credit-liquidity',
        title: 'Điểm tín dụng, Gọi nợ & Thanh khoản',
        badge: 'TÍN DỤNG · RỦI RO',
        summary: 'Đòn bẩy hai mặt: cùng một khoản vay giúp ×2 lãi lúc HPI tăng, nhưng kích hoạt Gọi nợ (Margin Call) khi giá rớt.',
        bullets: [
          'LTV hiện hành = Dư nợ ÷ Giá thị trường tài sản. Nếu LTV ≥ 85%, ngân hàng Gọi nợ — không xử lý trong 1 vòng sẽ bị phát mại (−25% giá).',
          'Cho thuê Ngắn hạn hưởng +20% tiền thuê khi thanh khoản ≥ 60%, nhưng rớt còn 55% lúc bão (< 45%). Chuyển Hợp đồng Dài hạn giữ vững 95% ổn định (khóa 2 vòng, phạt 1 kỳ thuê nếu bán sớm).',
          'Chỉ số Thanh khoản giảm mạnh về cuối chu kỳ (100% → 30%): bán gấp lúc đáy chịu chiết khấu lớn và có thể trượt khớp lệnh.',
          'Có thể gửi tiết kiệm rút tức thì hoặc tất toán nợ sớm trong Sổ Nợ để nâng Điểm tín dụng (300–850).',
        ],
        tip: 'Giàu trên giấy không trả được lãi vay hàng vòng — luôn chừa tiền mặt dự phòng khi FOMO vượt ngưỡng nóng.',
      },
      {
        id: 'ch2-bosses',
        title: 'Mini-Boss V4 Sunrise & Boss 4 Sóng V8',
        badge: 'VƯỢT BÃO',
        summary: 'Hai thử thách tâm lý đám đông và khủng hoảng quyết định thứ hạng 1–3 sao cuối chương.',
        bullets: [
          'Vòng 4 · Sunrise City: bẫy đặt cọc cám dỗ với điều khoản nhỏ (hết ưu đãi lãi nhảy Base+5%, chưa có Sổ hồng, khó thoát hàng).',
          'Vòng 8 · Boss Vỡ Bong Bóng gồm 4 đợt sóng: Cú sốc lãi suất → Gọi nợ hàng loạt → Thanh khoản đóng băng → Phiên Đấu Giá Săn Đáy (−50%).',
          'Chốt lời hợp lý ở Vòng 5–6 để sạch nợ và cầm tiền mặt đi săn tài sản giá hời tại Sóng 4 là chiến lược tối ưu nhất.',
        ],
        tip: 'Thị trường lên thì ai cũng thấy mình giỏi — chỉ lúc Vòng 7–8 mới kiểm chứng bản lĩnh quản trị rủi ro.',
      },
    ],
  },
  {
    chapterId: 'chapter-3',
    chapterNumber: 3,
    title: 'Vận hành & thị trường',
    subtitle: 'Tối ưu nhu cầu, tồn kho và năng lực',
    tier: 'free',
    pages: [
      {
        id: 'ch3-scope',
        title: 'Từ 1 điểm bán tới vận hành ổn định',
        badge: 'KHỞI ĐẦU',
        summary: 'Khi sản phẩm đã có khách, thách thức mới là cân bằng giữa nhu cầu tăng, tồn kho và công suất phục vụ.',
        bullets: [
          'Tiếp tục mang 100% Tiền mặt và Nợ còn lại từ Chương 2 qua 4 kỳ điều hành.',
          'Theo dõi đồng thời 3 trục: Mức phục vụ khách hàng, Chỉ số tồn kho và Năng lực vận hành.',
          'Kịch bản đứt gãy nguồn cung hoặc biến động sức mua tự động tạo mới theo từng lượt chơi.',
        ],
        tip: 'Doanh thu cao nhưng chất lượng phục vụ lao dốc sẽ đánh mất lợi thế dài hạn.',
      },
      {
        id: 'ch3-options',
        title: 'Độ tin cậy, Tồn kho hay Mở rộng',
        badge: 'QUYẾT ĐỊNH',
        summary: 'Mỗi kỳ chọn giữa 3 hướng phân bổ nguồn lực vận hành.',
        bullets: [
          'Ưu tiên độ tin cậy: giữ tồn kho gọn, bảo vệ mức phục vụ và dòng tiền ổn định.',
          'Tăng dự trữ: chống thiếu hàng khi nguồn cung gián đoạn nhưng giữ vốn lưu động trong kho.',
          'Mở rộng công suất: tăng dư địa doanh thu nhưng kéo căng chi phí vận hành và chất lượng phục vụ.',
        ],
        tip: 'Mở rộng công suất khi nhu cầu đang thuận, nhưng dừng kịp lúc nếu mức phục vụ giảm sâu.',
      },
      {
        id: 'ch3-working-cap',
        title: 'Vốn lưu động & Biên phục vụ',
        badge: 'QUẢN TRỊ',
        summary: 'Tiền kẹt trong kho hay chi phí mở rộng công suất đều ảnh hưởng trực tiếp tới tiền mặt khả dụng.',
        bullets: [
          'Mức phục vụ (Service Level) cho thấy khả năng đáp ứng đơn hàng đúng hẹn của hệ thống.',
          'Chỉ số tồn kho và Năng lực tăng giảm theo quyết định từng kỳ, tác động tới độ bền vận hành.',
          'Không để dòng tiền bị bào mòn bởi chi phí nhập hàng vượt nhu cầu thực tế.',
        ],
        tip: 'Luôn kiểm tra lại mục chỉ số phụ trong bảng tài chính trước kỳ quyết định thứ 3 và 4.',
      },
      {
        id: 'ch3-win',
        title: 'Điều kiện hoàn thành Chương 3',
        badge: 'CHIẾN THẮNG',
        summary: 'Tăng trưởng có kỷ luật để giữ vững uy tín lẫn tiền mặt trước khi bước vào giai đoạn khủng hoảng.',
        bullets: [
          'Tổng lãi vận hành 4 kỳ từ 0 trở lên.',
          'Giữ tiền mặt cuối kỳ đạt tối thiểu 75% vốn mang vào chương.',
          'Duy trì Mức phục vụ từ 50% trở lên; 100% Tiền mặt và Nợ chuyển thẳng sang Chương 4.',
        ],
        tip: 'Một doanh nghiệp vận hành khỏe sẽ có nền tiền mặt vững vàng để chống chọi cú sốc Chương 4.',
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
