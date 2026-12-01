import type { BoardTile, MacroState, RealEstateEventCard, ZoneId } from './types.ts'

export const WIN_GOALS = {
  minNetWorth: 260_000_000,
  maxDebtRatio: 0.60,
  minProperties: 2,
} as const

export const ZONE_LABELS: Record<ZoneId, string> = {
  old_market: 'Khu Chợ Cũ',
  new_residential: 'Dân Cư Mới',
  commercial: 'Thương Mại',
  industrial: 'Công Nghiệp',
}

export const REAL_ESTATE_TILES: readonly BoardTile[] = [
  // Khu 1: Chợ Cũ (0–5)
  { id: 0, name: 'Xuất Phát · Chợ Cũ', shortName: 'Xuất Phát', zone: 'old_market', kind: 'start', note: 'Đi qua nhận 3M hỗ trợ vận hành & cập nhật bản tin.' },
  { id: 1, name: 'Đất Nền Ngõ Hẻm', shortName: 'Ngõ Hẻm', zone: 'old_market', kind: 'property', propertyClass: 'land', basePrice: 120_000_000, rentYieldBps: 0, maintenanceBps: 10, legal: 'red_book', betaUp: 1.5, betaDown: 1.3, liquidityRounds: 1, note: 'Đất nền vốn nhỏ, nhạy sóng nhưng không có dòng tiền thuê.' },
  { id: 2, name: 'Thẻ Tin Tức', shortName: 'Tin Tức', zone: 'old_market', kind: 'news', note: 'Đón tin tức vĩ mô hoặc quy hoạch mới.' },
  { id: 3, name: 'Nhà Cấp 4 Chợ Cũ', shortName: 'Cấp 4 Cũ', zone: 'old_market', kind: 'property', propertyClass: 'townhouse', basePrice: 170_000_000, rentYieldBps: 130, maintenanceBps: 20, legal: 'handwritten', betaUp: 1.1, betaDown: 1.1, liquidityRounds: 1, note: 'Giá mềm nhưng giấy tay — rủi ro tranh chấp pháp lý.' },
  { id: 4, name: 'Đất Nền Ven Sông', shortName: 'Ven Sông', zone: 'old_market', kind: 'property', propertyClass: 'land', basePrice: 140_000_000, rentYieldBps: 0, maintenanceBps: 20, legal: 'planning_hold', betaUp: 1.4, betaDown: 1.3, liquidityRounds: 2, note: 'Quy hoạch treo: có thể ×1,8 nếu giải tỏa hoặc đóng băng.' },
  { id: 5, name: 'Căn Hộ Mini Chợ Cũ', shortName: 'Mini Cũ', zone: 'old_market', kind: 'property', propertyClass: 'apartment', basePrice: 160_000_000, rentYieldBps: 120, maintenanceBps: 22, legal: 'pink_book', betaUp: 1.0, betaDown: 1.2, liquidityRounds: 1, note: 'Sổ hồng chuẩn, cho thuê ổn định cho người mới.' },

  // Khu 2: Dân Cư Mới (6–11)
  { id: 6, name: 'Ngân Hàng · Cô Lan', shortName: 'Ngân Hàng', zone: 'new_residential', kind: 'bank', note: 'Gặp Cô Lan vay vốn, gửi tiết kiệm hoặc tất toán nợ.' },
  { id: 7, name: 'Đất Nền Dân Cư Mới', shortName: 'Đất KDC', zone: 'new_residential', kind: 'property', propertyClass: 'land', basePrice: 155_000_000, rentYieldBps: 0, maintenanceBps: 10, legal: 'red_book', betaUp: 1.5, betaDown: 1.3, liquidityRounds: 1, note: 'Đất sổ đỏ khu mới, tăng nhanh lúc sốt đất.' },
  { id: 8, name: 'Căn Hộ Green Park', shortName: 'Green Park', zone: 'new_residential', kind: 'property', propertyClass: 'apartment', basePrice: 220_000_000, rentYieldBps: 120, maintenanceBps: 25, legal: 'pink_book', betaUp: 1.0, betaDown: 1.2, liquidityRounds: 1, note: 'Nhu cầu ở thực cao, lấp đầy tốt.' },
  { id: 9, name: 'Thẻ Cơ Hội', shortName: 'Cơ Hội', zone: 'new_residential', kind: 'opportunity', note: 'Cơ hội đầu tư, hoàn thuế hoặc hợp đồng thuê.' },
  { id: 10, name: 'Nhà Phố Liền Kề A', shortName: 'Liền Kề A', zone: 'new_residential', kind: 'property', propertyClass: 'townhouse', basePrice: 280_000_000, rentYieldBps: 135, maintenanceBps: 20, legal: 'pink_book', betaUp: 1.1, betaDown: 1.1, liquidityRounds: 1, note: 'Cân bằng giữa dòng tiền thuê và tăng giá.' },
  { id: 11, name: 'Căn Hộ Sky Garden', shortName: 'Sky Garden', zone: 'new_residential', kind: 'property', propertyClass: 'apartment', basePrice: 250_000_000, rentYieldBps: 120, maintenanceBps: 25, legal: 'pink_book', betaUp: 1.05, betaDown: 1.25, liquidityRounds: 1, note: 'Nhạy với tin đồn hạ tầng và dư cung.' },

  // Khu 3: Thương Mại Trung Tâm (12–17)
  { id: 12, name: 'Sàn Giao Dịch BĐS', shortName: 'Sàn BĐS', zone: 'commercial', kind: 'exchange', note: 'Theo dõi thanh khoản & mua bán tài sản nhanh.' },
  { id: 13, name: 'Mặt Bằng Phố Đi Bộ', shortName: 'Phố Đi Bộ', zone: 'commercial', kind: 'property', propertyClass: 'retail', basePrice: 320_000_000, rentYieldBps: 170, maintenanceBps: 30, legal: 'pink_book', betaUp: 0.9, betaDown: 1.0, liquidityRounds: 2, note: 'Dòng tiền thuê cao, phụ thuộc sức mua.' },
  { id: 14, name: 'Thẻ Khí Vận', shortName: 'Khí Vận', zone: 'commercial', kind: 'risk', note: 'Rủi ro bất ngờ: tranh chấp, ngập lụt hoặc siết nợ.' },
  { id: 15, name: 'Căn Hộ Penthouse', shortName: 'Penthouse', zone: 'commercial', kind: 'property', propertyClass: 'apartment', basePrice: 360_000_000, rentYieldBps: 110, maintenanceBps: 30, legal: 'pink_book', betaUp: 1.25, betaDown: 1.35, liquidityRounds: 2, note: 'Tăng mạnh khi FOMO nhưng sụt sâu khi đảo chiều.' },
  { id: 16, name: 'Thuế Tài Sản', shortName: 'Thuế BĐS', zone: 'commercial', kind: 'tax_property', note: 'Nộp 0,25% tổng giá trị BĐS đang nắm giữ.' },
  { id: 17, name: 'Văn Phòng Hạng A', shortName: 'Văn Phòng', zone: 'commercial', kind: 'property', propertyClass: 'retail', basePrice: 400_000_000, rentYieldBps: 175, maintenanceBps: 30, legal: 'pink_book', betaUp: 0.9, betaDown: 1.0, liquidityRounds: 2, note: 'Thu nhập thuê ổn định cho người theo dòng tiền.' },

  // Khu 4: Công Nghiệp Ven Đô (18–23)
  { id: 18, name: 'Cục Quy Hoạch', shortName: 'Quy Hoạch', zone: 'industrial', kind: 'planning', note: 'Thẩm định pháp lý (8M) hoặc nhận tin quy hoạch.' },
  { id: 19, name: 'Đất Khu Công Nghiệp', shortName: 'Đất KCN', zone: 'industrial', kind: 'property', propertyClass: 'land', basePrice: 195_000_000, rentYieldBps: 0, maintenanceBps: 10, legal: 'red_book', betaUp: 1.35, betaDown: 1.15, liquidityRounds: 2, note: 'Hưởng lợi từ làn sóng hạ tầng và Logistics.' },
  { id: 20, name: 'Kho Xưởng B', shortName: 'Kho Xưởng', zone: 'industrial', kind: 'property', propertyClass: 'industrial', basePrice: 330_000_000, rentYieldBps: 185, maintenanceBps: 25, legal: 'pink_book', betaUp: 0.65, betaDown: 0.6, liquidityRounds: 2, note: 'Ít bị bong bóng, dòng tiền thuê rất khỏe.' },
  { id: 21, name: 'Thẻ Tin Tức', shortName: 'Tin Tức', zone: 'industrial', kind: 'news', note: 'Tin tức tín dụng & dòng vốn FDI.' },
  { id: 22, name: 'Trung Tâm Logistics', shortName: 'Logistics', zone: 'industrial', kind: 'property', propertyClass: 'industrial', basePrice: 430_000_000, rentYieldBps: 190, maintenanceBps: 28, legal: 'pink_book', betaUp: 0.65, betaDown: 0.6, liquidityRounds: 2, note: 'Trụ cột phòng thủ & dòng tiền cuối chương.' },
  { id: 23, name: 'Thuế Hạ Tầng', shortName: 'Thuế Phí', zone: 'industrial', kind: 'tax_income', note: 'Nộp 2M phí hạ tầng + 0,15% tài sản.' },
] as const

export const MACRO_SCRIPT: readonly MacroState[] = [
  { round: 1, prevHpi: 100, hpi: 100, baseRateBps: 700, fomo: 25, systemCredit: 'normal', marketLiquidityPct: 100, phaseLabel: 'I · Phục Hồi', headline: 'Thị trường BĐS vừa qua đáy trầm lắng. Lãi suất cơ sở ở mức 7,0%/năm.' },
  { round: 2, prevHpi: 100, hpi: 105, baseRateBps: 650, fomo: 35, systemCredit: 'wide', marketLiquidityPct: 100, phaseLabel: 'I · Phục Hồi', headline: 'Ngân hàng nới nhẹ tín dụng. Hạ tầng khu Dân Cư Mới bắt đầu khởi sắc.' },
  { round: 3, prevHpi: 105, hpi: 120, baseRateBps: 550, fomo: 60, systemCredit: 'over_wide', marketLiquidityPct: 98, phaseLabel: 'II · Sốt Đất', headline: 'Chỉ số giá tăng vọt +14%! Người người bàn chuyện mua đất lướt sóng.' },
  { round: 4, prevHpi: 120, hpi: 142, baseRateBps: 500, fomo: 82, systemCredit: 'over_wide', marketLiquidityPct: 95, phaseLabel: 'II · Sốt Đất', headline: 'Sunrise City mở bán rầm rộ. Tín dụng BĐS lập kỷ lục, FOMO lên đỉnh điểm.' },
  { round: 5, prevHpi: 142, hpi: 160, baseRateBps: 650, fomo: 90, systemCredit: 'normal', marketLiquidityPct: 92, phaseLabel: 'III · Đỉnh & Đảo Chiều', headline: 'Giá BĐS chạm đỉnh lịch sử (160), thanh khoản cao — cơ hội chốt lời trước khi lãi suất tăng.' },
  { round: 6, prevHpi: 160, hpi: 135, baseRateBps: 900, fomo: 52, systemCredit: 'tight', marketLiquidityPct: 55, phaseLabel: 'III · Đảo Chiều', headline: 'Ngân hàng trung ương siết tín dụng và nâng lãi lên 9,0%. Giao dịch chậm hẳn.' },
  { round: 7, prevHpi: 135, hpi: 105, baseRateBps: 1100, fomo: 24, systemCredit: 'very_tight', marketLiquidityPct: 35, phaseLabel: 'IV · Vỡ Bong Bóng', headline: 'Giá lao dốc −22%! Gọi nợ hàng loạt, Chú Hùng đang kẹt dòng tiền.' },
  { round: 8, prevHpi: 105, hpi: 88, baseRateBps: 1200, fomo: 12, systemCredit: 'frozen', marketLiquidityPct: 30, phaseLabel: 'IV · Khủng Hoảng & Đấu Giá', headline: 'Bong bóng vỡ hoàn toàn! Thanh khoản đóng băng, mở phiên phát mại săn đáy.' },
] as const

export const EVENT_CARDS: readonly RealEstateEventCard[] = [
  // News (6)
  { id: 'N01', category: 'news', title: 'Hạ lãi suất điều hành', description: 'Lãi suất thị trường dịu bớt (−0,5% năm), tâm lý giao dịch tích cực hơn.', roundWindow: [1, 4] },
  { id: 'N02', category: 'news', title: 'Công bố đường vành đai mới', description: 'Khu Công Nghiệp hưởng lợi mạnh (+8% giá thị trường trong vòng).', roundWindow: [2, 5] },
  { id: 'N03', category: 'news', title: 'Sốt đặt cọc lan rộng', description: 'Truyền thông đồng loạt đưa tin lãi đất, chỉ số FOMO +8 điểm.', roundWindow: [3, 5] },
  { id: 'N04', category: 'news', title: 'Cảnh báo giá nhà vượt thu nhập', description: 'Chuyên gia cảnh báo bong bóng, FOMO hạ nhiệt 6 điểm.', roundWindow: [4, 7] },
  { id: 'N05', category: 'news', title: 'Siết room tín dụng BĐS', description: 'Ngân hàng thận trọng hơn, hạn mức vay tối đa giảm nhẹ.', roundWindow: [5, 7] },
  { id: 'N06', category: 'news', title: 'Dòng vốn FDI vào nhà xưởng', description: 'Khu Công Nghiệp tăng 5% giá trị bất chấp sóng gió căn hộ.', roundWindow: [2, 8] },

  // Opportunity (6)
  { id: 'C01', category: 'opportunity', title: 'Hoàn thuế đầu tư', description: 'Nhận lại 12.000.000 VND tiền mặt từ hồ sơ quyết toán cũ.', roundWindow: [1, 8] },
  { id: 'C02', category: 'opportunity', title: 'Đối tác trả nợ cũ', description: 'Thu hồi +18.000.000 VND tiền mặt và +3 điểm Uy tín.', roundWindow: [1, 6] },
  { id: 'C03', category: 'opportunity', title: 'Khách thuê ký dài hạn', description: 'Một tài sản cho thuê nhận thưởng ký hợp đồng +8.000.000 VND.', roundWindow: [1, 7] },
  { id: 'C04', category: 'opportunity', title: 'Thừa kế khoản nhỏ từ gia đình', description: 'Nhận +25.000.000 VND vào tiền mặt dự phòng.', roundWindow: [1, 5] },
  { id: 'C05', category: 'opportunity', title: 'Cơ hội tối ưu chi phí môi giới', description: 'Hoàn phí giao dịch +6.000.000 VND và tăng 2 điểm tín dụng.', roundWindow: [2, 8] },
  { id: 'C06', category: 'opportunity', title: 'Quỹ xanh hỗ trợ tài sản sạch', description: 'Nếu đang có BĐS Sổ hồng, nhận trợ cấp +10.000.000 VND.', roundWindow: [3, 8] },

  // Risk (6)
  { id: 'R01', category: 'risk', title: 'Tranh chấp ranh giới nhẹ', description: 'Tài sản giấy tay hoặc sổ chung tạm đóng băng tiền thuê 1 vòng, mất 5M phí.', roundWindow: [1, 8] },
  { id: 'R02', category: 'risk', title: 'Ngập lụt khu Chợ Cũ', description: 'Tài sản Khu Chợ Cũ giảm 6% giá thị trường trong kỳ.', roundWindow: [2, 8] },
  { id: 'R03', category: 'risk', title: 'Khách thuê trả mặt bằng đột ngột', description: 'Tốn 6.000.000 VND sửa sang và tìm khách mới.', roundWindow: [1, 8] },
  { id: 'R04', category: 'risk', title: 'Sai sót hồ sơ kế toán', description: 'Phạt hành chính 8.000.000 VND tiền mặt.', roundWindow: [4, 8] },
  { id: 'R05', category: 'risk', title: 'Chi phí bảo trì khẩn cấp', description: 'Nếu đang sở hữu BĐS, phát sinh sửa chữa 7.000.000 VND.', roundWindow: [2, 8] },
  { id: 'R06', category: 'risk', title: 'Đảo chiều niềm tin khu Dân Cư', description: 'Khu Dân Cư Mới giảm 5% giá do nguồn cung bàn giao dồn dập.', roundWindow: [5, 8] },

  // Planning (6)
  { id: 'P01', category: 'planning', title: 'Mở rộng tuyến đường khu Dân Cư', description: 'Khu Dân Cư Mới tăng +7% giá thị trường.', roundWindow: [1, 8] },
  { id: 'P02', category: 'planning', title: 'Phê duyệt công viên trung tâm', description: 'Khu Thương Mại và Dân Cư Mới cùng tăng +4% giá.', roundWindow: [1, 8] },
  { id: 'P03', category: 'planning', title: 'Rà soát đất quy hoạch treo', description: 'Tăng xác suất giải tỏa lô Ven Sông hoặc thu phí rà soát 3M.', roundWindow: [1, 8] },
  { id: 'P04', category: 'planning', title: 'Nâng cấp cụm cảng Công Nghiệp', description: 'Khu Công Nghiệp tăng +7% giá trị.', roundWindow: [1, 8] },
  { id: 'P05', category: 'planning', title: 'Điều chỉnh mật độ xây dựng', description: 'Tất cả Căn hộ giảm nhẹ −4% giá do siết tầng cao.', roundWindow: [1, 8] },
  { id: 'P06', category: 'planning', title: 'Chỉnh trang mặt tiền Chợ Cũ', description: 'Tài sản có Sổ hồng/Sổ đỏ khu Chợ Cũ tăng +8% giá.', roundWindow: [1, 8] },
] as const
