/**
 * Helpers nhập số tiền theo đơn vị Triệu VND cho các modal Ngân hàng (Chương 2 & Chương 3).
 */

export function parseMillionsVnd(text: string): number {
  const normalized = text.replace(',', '.').trim()
  if (!normalized || normalized === '.') return 0
  const val = Number(normalized)
  if (!Number.isFinite(val) || val <= 0) return 0
  return Math.round(val * 1_000_000)
}

export function sanitizeMillionsInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.,]/g, '')
  const sepIndex = cleaned.search(/[.,]/)
  if (sepIndex === -1) return cleaned
  const intPart = cleaned.slice(0, sepIndex + 1)
  const decPart = cleaned.slice(sepIndex + 1).replace(/[.,]/g, '').slice(0, 2)
  return `${intPart}${decPart}`
}

export function formatMillionsDraft(vndValue: number): string {
  if (vndValue <= 0) return ''
  return (vndValue / 1_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')
}

export function suggestInitialMillions(maxVnd: number): { text: string; exactMax: boolean } {
  if (maxVnd <= 0) return { text: '', exactMax: false }
  if (maxVnd >= 15_000_000) return { text: '15', exactMax: false }
  if (maxVnd >= 1_000_000) return { text: String(Math.floor(maxVnd / 1_000_000)), exactMax: false }
  return { text: formatMillionsDraft(maxVnd), exactMax: true }
}

export function computeRatioVnd(maxVnd: number, ratio: number): number {
  if (maxVnd <= 0) return 0
  if (ratio >= 1) return maxVnd
  const stepped = Math.floor((maxVnd * ratio) / 500_000) * 500_000
  const raw = stepped >= 500_000 ? stepped : Math.round(maxVnd * ratio)
  return Math.min(maxVnd, Math.max(100_000, raw))
}
