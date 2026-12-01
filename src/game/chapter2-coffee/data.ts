import type { CoffeeSeason, CoffeeShopModel, CoffeeTile } from './types.ts'

export const COFFEE_WIN_GOALS = {
  minNetCash: 120_000_000,
  totalMonths: 6,
} as const

export const COFFEE_MODELS: readonly CoffeeShopModel[] = [
  {
    id: 'cart',
    name: 'Xe Cà Phê Mang Đi',
    tagline: 'Gọn nhẹ · Định phí thấp · Nhanh hòa vốn',
    setupCost: 25_000_000,
    fixedCost: 12_000_000,
    baseDemandCups: 950,
    avgTicket: 30_000,
    cogsPerCup: 5_000,
    startingStockCups: 1_100,
    maxCapacityCups: 1_500,
  },
  {
    id: 'alley',
    name: 'Quán Hẻm Ấm Cúng',
    tagline: 'Cân bằng doanh thu & chi phí thuê mặt bằng',
    setupCost: 45_000_000,
    fixedCost: 22_000_000,
    baseDemandCups: 1_150,
    avgTicket: 42_000,
    cogsPerCup: 8_000,
    startingStockCups: 1_300,
    maxCapacityCups: 2_000,
  },
  {
    id: 'street',
    name: 'Quán Mặt Tiền Phố',
    tagline: 'Định phí cao · Bùng nổ khách giờ cao điểm',
    setupCost: 65_000_000,
    fixedCost: 36_000_000,
    baseDemandCups: 1_450,
    avgTicket: 55_000,
    cogsPerCup: 11_000,
    startingStockCups: 1_600,
    maxCapacityCups: 2_600,
  },
] as const

export const COFFEE_SEASONS: readonly CoffeeSeason[] = [
  {
    month: 1,
    label: 'Tháng 1 · Khai trương',
    headline: 'Quán mới mở cửa đón những lượt khách đầu tiên. Giữ chất lượng ly ổn định và không để hụt kho.',
    demandMultiplier: 0.88,
  },
  {
    month: 2,
    label: 'Tháng 2 · Giữ khách quen',
    headline: 'Khách văn phòng và sinh viên bắt đầu quay lại. Chú ý kiểm tra tồn kho trước tháng mưa.',
    demandMultiplier: 0.96,
  },
  {
    month: 3,
    label: 'Tháng 3 · Mùa mưa thấp điểm',
    headline: 'Mưa kéo dài làm khách ghé quán giảm ~20%. Hãy giữ đệm tiền mặt hoặc đẩy đơn giao mang đi.',
    demandMultiplier: 0.80,
  },
  {
    month: 4,
    label: 'Tháng 4 · Trend mới & Hồi phục',
    headline: 'Trào lưu đồ uống mới giúp lượng khách bật tăng trở lại. Nâng cấp món signature sẽ hái ra tiền.',
    demandMultiplier: 1.08,
  },
  {
    month: 5,
    label: 'Tháng 5 · Cao điểm lễ hội',
    headline: 'Nhu cầu tăng vọt +24%! Đủ kho nguyên liệu và đủ công suất phục vụ sẽ tạo tháng lãi kỷ lục.',
    demandMultiplier: 1.24,
  },
  {
    month: 6,
    label: 'Tháng 6 · Về đích bền vững',
    headline: 'Tháng quyết định: vừa giữ lãi ròng dương vừa bảo toàn tiền mặt ròng ≥ 120M để sang Chương 3.',
    demandMultiplier: 1.12,
  },
] as const

export const COFFEE_TILES: readonly CoffeeTile[] = [
  { id: 0, name: 'Xuất Phát · Chốt Sổ Tháng', shortName: 'Chốt Tháng', kind: 'start', note: 'Đi qua ô này sẽ tổng kết Doanh thu, Định phí, Nguyên liệu và sang Tháng mới.' },
  { id: 1, name: 'Biến Cố Vận Hành', shortName: 'Biến Cố', kind: 'event', note: 'Sự cố bất ngờ tại quán: hỏng máy xay, cúp điện hoặc kiểm tra vệ sinh.' },
  { id: 2, name: 'Kho Nguyên Liệu', shortName: 'Nhập Kho', kind: 'supply', note: 'Nhập thêm hạt cà phê, sữa & đường giá sỉ để tránh đứt hàng giữa tháng.' },
  { id: 3, name: 'Marketing & Combo', shortName: 'Combo Sáng', kind: 'marketing', note: 'Chạy combo sáng hoặc ưu đãi để kéo thêm +12% đến +22% khách trong tháng.' },
  { id: 4, name: 'Đào Tạo Pha Chế', shortName: 'Pha Chế', kind: 'staff', note: 'Nâng tay nghề barista giúp tăng đánh giá quán (★) và tốc độ ra ly.' },
  { id: 5, name: 'Nâng Cấp Máy Pha', shortName: 'Máy Pha', kind: 'upgrade', note: 'Đầu tư máy pha áp suất chuẩn giúp tăng công suất phục vụ và chất lượng ly.' },
  { id: 6, name: 'Ngân Hàng', shortName: 'Ngân Hàng', kind: 'bank', note: 'Gửi tiết kiệm dự phòng sinh lãi hoặc vay/trả vốn lưu động.' },
  { id: 7, name: 'Trend Khách Hàng', shortName: 'Trend Mới', kind: 'trend', note: 'Đón trào lưu muối biển / matcha / cold brew đang hot để tăng giá bán.' },
  { id: 8, name: 'Thêm Món Signature', shortName: 'Menu Mới', kind: 'upgrade', note: 'Ra mắt món đặc trưng riêng giúp tăng giá hóa đơn trung bình mỗi ly.' },
  { id: 9, name: 'Kho Nguyên Liệu', shortName: 'Nhập Kho', kind: 'supply', note: 'Bổ sung kho nguyên liệu giá tốt từ nhà cung cấp quen.' },
  { id: 10, name: 'Quảng Cáo Mạng Xã Hội', shortName: 'Quảng Cáo', kind: 'marketing', note: 'Đẩy bài review địa phương thu hút khách mới ghé thử quán.' },
  { id: 11, name: 'Nâng Cấp Không Gian', shortName: 'Không Gian', kind: 'upgrade', note: 'Thêm bàn ghế, ổ điện & wifi mượt để khách ngồi lâu gọi thêm món.' },
  { id: 12, name: 'Đào Tạo Nhân Sự', shortName: 'Nhân Sự', kind: 'staff', note: 'Tăng tinh thần phục vụ, giảm sai sót đơn và cải thiện điểm đánh giá ★.' },
  { id: 13, name: 'Biến Cố Thị Trường', shortName: 'Biến Cố', kind: 'event', note: 'Quán mới mở đối diện, tăng tiền mặt bằng hoặc khách VIP đặt tiệc.' },
  { id: 14, name: 'Kho Nguyên Liệu', shortName: 'Nhập Kho', kind: 'supply', note: 'Chốt lô hạt rang mới thơm đậm cho mùa cao điểm.' },
  { id: 15, name: 'Thuế & Phí Kinh Doanh', shortName: 'Thuế Phí', kind: 'tax', note: 'Nộp thuế hộ kinh doanh & phí rác thải, bảo trì định kỳ.' },
  { id: 16, name: 'Đơn Nhóm & Văn Phòng', shortName: 'Đơn Nhóm', kind: 'trend', note: 'Nhận hợp đồng giao cà phê định kỳ cho văn phòng gần quán.' },
  { id: 17, name: 'Ngân Hàng', shortName: 'Ngân Hàng', kind: 'bank', note: 'Kiểm tra dòng tiền, trả bớt nợ hoặc gửi tiết kiệm an toàn.' },
] as const
