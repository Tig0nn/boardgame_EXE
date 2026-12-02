import { createHmac } from 'node:crypto'
import { PayOS } from '@payos/node'

// Deliberately public synthetic values, unrelated to any merchant/bank account.
export const synthetic = { clientId: 'offline-client', apiKey: 'offline-api', checksumKey: 'offline-checksum-not-a-merchant-secret', accountNumber: 'OFFLINE-ACCOUNT', bin: '000000', channel: 'offline-channel' }
export const signer = new PayOS({ ...synthetic, baseURL: 'https://offline-payos.invalid', logLevel: 'off', fetch: async () => { throw Error('No network in signer') } })
export function webhook(orderCode = 1, patch: Record<string, unknown> = {}) {
  const data = { orderCode, amount: 29000, description: 'EXE TEST', accountNumber: synthetic.accountNumber,
    reference: 'reference-' + orderCode, transactionDateTime: '2026-11-29 01:00:00', currency: 'VND',
    paymentLinkId: 'link-' + orderCode, code: '00', desc: 'success', ...patch }
  const canonical = Object.keys(data).sort().map(k => k + '=' + String(data[k as keyof typeof data])).join('&')
  return { code: '00', success: true, desc: 'success', data, signature: createHmac('sha256', synthetic.checksumKey).update(canonical).digest('hex') }
}
export function checkout(orderCode = 1, patch: Record<string, unknown> = {}) {
  return { bin: synthetic.bin, accountNumber: synthetic.accountNumber, accountName: 'OFFLINE ONLY', amount: 29000,
    description: 'EXE TEST', orderCode, currency: 'VND', paymentLinkId: 'link-' + orderCode, status: 'PENDING',
    checkoutUrl: 'https://pay.payos.vn/web/link-' + orderCode, qrCode: 'offline-not-a-qr', ...patch }
}
export function payment(orderCode = 1, patch: Record<string, unknown> = {}) {
  return { id: 'link-' + orderCode, orderCode, amount: 29000, amountPaid: 29000, amountRemaining: 0, status: 'PAID',
    createdAt: '2026-11-29T01:00:00Z', transactions: [{ reference: 'reference-' + orderCode, amount: 29000,
      accountNumber: synthetic.accountNumber, description: 'EXE TEST', transactionDateTime: '2026-11-29 01:00:00' }], ...patch }
}
export async function response(data: object) {
  return Response.json({ code: '00', desc: 'success', data, signature: await signer.crypto.createSignatureFromObj(data, synthetic.checksumKey) })
}
