import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { SubscriptionTier } from '../../../src/data/chapters.ts';
import {
  PRO_SUBSCRIPTION_PLAN,
  type ProLicenseRecord,
} from '../../../src/game/entitlements.ts';
import {
  ProApiError,
  createProOrder,
  getProOrderStatus,
  restoreProOrder,
  type CreateProOrderResponse,
} from '../utils/proApi';
import { useOptionalAuth } from '../auth/authContext';
import { MonoIcon } from './MonoIcon';

interface ProCheckoutCardProps {
  tier: SubscriptionTier;
  proLicense: ProLicenseRecord | null;
  onVerifiedProLicense: (license: ProLicenseRecord) => void;
  onActivateProDev?: () => void;
  onDeactivateProDev?: () => void;
}

function formatDateVi(timestamp: number): string {
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(timestamp));
  } catch {
    return '30 ngày';
  }
}

export const ProCheckoutCard: React.FC<ProCheckoutCardProps> = (props) => {
  const auth=useOptionalAuth();
  return <AccountCheckoutCard key={auth?.user?.id??'guest'} {...props} />;
};
const AccountCheckoutCard: React.FC<ProCheckoutCardProps> = ({
  tier,
  proLicense,
  onVerifiedProLicense,
  onActivateProDev,
  onDeactivateProDev,
}) => {
  const auth = useOptionalAuth();
  const accountId = auth?.user?.id ?? null;
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false}},[]);
  const stillCurrent=useCallback(()=>mounted.current,[]);
  const [pendingOrder, setPendingOrder] = useState<CreateProOrderResponse | null>(null);
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreCode, setRestoreCode] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const pendingOrderCode = pendingOrder?.orderCode ?? null;

  useEffect(() => {
    if (!pendingOrderCode || tier === 'pro') return;
    let cancelled = false;

    const checkOnce = async () => {
      try {
        const res = await getProOrderStatus(pendingOrderCode);
        if (cancelled || !stillCurrent()) return;
        if (res.status === 'paid') {
          onVerifiedProLicense(res.license);
          setPendingOrder(null);
          setStatusMessage(`Đã xác nhận thanh toán đơn ${res.orderCode}. PlayBoard Pro đã kích hoạt!`);
          setErrorMessage(null);
        } else if (res.status === 'underpaid') {
          setErrorMessage(
            `Đơn ${res.orderCode} mới nhận ${res.paidAmountVnd.toLocaleString('vi-VN')} đ / ${res.amountVnd.toLocaleString('vi-VN')} đ. Vui lòng chuyển đủ phần còn thiếu.`,
          );
        } else if (res.status === 'expired') {
          setErrorMessage(`Mã đơn ${res.orderCode} đã hết hạn chờ. Bạn có thể tạo mã QR mới.`);
          setPendingOrder(null);
        }
      } catch {
        /* Giữ im lặng khi đang poll định kỳ để tránh nháy lỗi tạm thời */
      }
    };

    const intervalId = window.setInterval(() => {
      void checkOnce();
    }, 3000);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [pendingOrderCode, tier, onVerifiedProLicense, accountId, stillCurrent]);

  const handleCopy = async (label: string, value: string) => {
    try {
      await navigator.clipboard?.writeText(value);
      setCopiedField(label);
      window.setTimeout(() => {
        setCopiedField((prev) => (prev === label ? null : prev));
      }, 1800);
    } catch {
      /* Clipboard API bị chặn trên một số WebView */
    }
  };

  const handleCreateOrder = async () => {
    setCreatingOrder(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const order = await createProOrder();
      if(!stillCurrent()) return;
      setPendingOrder(order);
      setStatusMessage(
        `Đã tạo đơn ${order.orderCode}. Quét QR hoặc chuyển khoản đúng nội dung để tự động lên Pro.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof ProApiError
          ? err.message
          : 'Không thể khởi tạo mã VietQR lúc này. Vui lòng thử lại.',
      );
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleManualCheck = async () => {
    if (!pendingOrder) return;
    setCheckingStatus(true);
    setErrorMessage(null);
    try {
      const res = await getProOrderStatus(pendingOrder.orderCode);
      if(!stillCurrent()) return;
      if (res.status === 'paid') {
        onVerifiedProLicense(res.license);
        setPendingOrder(null);
        setStatusMessage(`Thanh toán thành công! Mã đơn ${res.orderCode} đã mở khóa Pro 30 ngày.`);
      } else if (res.status === 'underpaid') {
        setErrorMessage(
          `Mới nhận ${res.paidAmountVnd.toLocaleString('vi-VN')} đ / ${res.amountVnd.toLocaleString('vi-VN')} đ.`,
        );
      } else if (res.status === 'expired') {
        setErrorMessage('Mã QR đã hết hạn. Vui lòng bấm tạo mã mới.');
        setPendingOrder(null);
      } else {
        setStatusMessage(
          `Chưa thấy tiền về cho đơn ${res.orderCode}. Sau khi ngân hàng báo thành công, đợi 3–10 giây nhé!`,
        );
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Lỗi kiểm tra trạng thái đơn.');
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = restoreCode.trim().toUpperCase();
    if (!cleaned) {
      setErrorMessage('Vui lòng nhập Mã đơn (ví dụ: PBPRO8K29XA).');
      return;
    }
    setRestoring(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await restoreProOrder(cleaned);
      if(!stillCurrent()) return;
      onVerifiedProLicense(res.license);
      setPendingOrder(null);
      setRestoreOpen(false);
      setStatusMessage(`Khôi phục thành công gói Pro từ mã đơn ${res.orderCode}!`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Không thể khôi phục mã đơn này.');
    } finally {
      setRestoring(false);
    }
  };

  const isPro = tier === 'pro';

  return (
    <div
      style={{
        background: isPro
          ? 'linear-gradient(135deg, #FFFBEB 0%, #FEF3C7 100%)'
          : 'linear-gradient(135deg, #FFFFFF 0%, #FFFBEB 100%)',
        border: isPro ? '1.5px solid #F59E0B' : '1.5px solid #FDE68A',
        borderRadius: '20px',
        padding: '12px 14px',
        boxShadow: '0 4px 12px rgba(217, 119, 6, 0.12)',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
          <div
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '10px',
              background: isPro ? '#D97706' : '#FEF3C7',
              color: isPro ? '#FFFFFF' : '#B45309',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <MonoIcon name="sparkle" size={20} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '14.5px', fontWeight: 900, color: '#78350F' }}>
              {PRO_SUBSCRIPTION_PLAN.name} · {PRO_SUBSCRIPTION_PLAN.priceLabel}
            </div>
            <div style={{ fontSize: '11.5px', fontWeight: 600, color: '#B45309', lineHeight: 1.3 }}>
              {isPro
                ? proLicense
                  ? `Đang kích hoạt · Hạn tới ${formatDateVi(proLicense.expiresAt)}`
                  : 'Đang kích hoạt ở chế độ giả lập DEV'
                : PRO_SUBSCRIPTION_PLAN.billingNote}
            </div>
          </div>
        </div>
        <span
          style={{
            padding: '4px 10px',
            borderRadius: '999px',
            fontSize: '11px',
            fontWeight: 800,
            background: isPro ? '#16A34A' : '#FDE68A',
            color: isPro ? '#FFFFFF' : '#78350F',
            whiteSpace: 'nowrap',
          }}
        >
          {isPro ? 'ĐANG BẬT PRO' : 'FREE'}
        </span>
      </div>

      {isPro && proLicense && (
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.85)',
            border: '1px solid #FDE68A',
            borderRadius: '12px',
            padding: '8px 10px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div style={{ fontSize: '12px', color: '#78350F', lineHeight: 1.35 }}>
            <div>
              Mã đơn khôi phục: <strong>{proLicense.orderCode}</strong>
            </div>
            <div style={{ fontSize: '11px', color: '#92400E' }}>
              Đăng nhập cùng tài khoản Google để khôi phục trên thiết bị khác.
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleCopy('activeOrder', proLicense.orderCode)}
            style={{
              padding: '5px 9px',
              borderRadius: '10px',
              border: '1px solid #F59E0B',
              background: '#FEF3C7',
              color: '#92400E',
              fontSize: '11px',
              fontWeight: 800,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            {copiedField === 'activeOrder' ? 'Đã chép' : 'Chép mã'}
          </button>
        </div>
      )}

      {!isPro && (
        <ul
          style={{
            margin: 0,
            paddingLeft: '4px',
            listStyle: 'none',
            display: 'flex',
            flexDirection: 'column',
            gap: '4px',
            fontSize: '12px',
            color: '#78350F',
            fontWeight: 600,
          }}
        >
          {PRO_SUBSCRIPTION_PLAN.benefits.map((benefit) => (
            <li key={benefit} style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
              <span style={{ color: '#D97706', marginTop: '2px', flexShrink: 0 }}>
                <MonoIcon name="check" size={13} />
              </span>
              <span>{benefit}</span>
            </li>
          ))}
        </ul>
      )}

      {!isPro && pendingOrder && (
        <div
          style={{
            background: '#FFFFFF',
            border: '1.5px solid #F59E0B',
            borderRadius: '16px',
            padding: '12px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
          }}
        >
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#78350F', marginBottom: '6px' }}>
              Quét mã VietQR bằng app Ngân hàng · Mã đơn {pendingOrder.orderCode}
            </div>
            <div
              style={{
                display: 'inline-block',
                background: '#FFFFFF',
                padding: '6px',
                borderRadius: '12px',
                border: '1px solid #E5E7EB',
              }}
            >
              <img
                src={pendingOrder.qrUrl}
                alt={`Mã VietQR thanh toán đơn ${pendingOrder.orderCode}`}
                style={{ width: '176px', height: '176px', display: 'block', borderRadius: '8px' }}
              />
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
              fontSize: '12px',
              color: '#374151',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span>Ngân hàng: <strong>{pendingOrder.bankCode}</strong></span>
              {pendingOrder.bankAccountName && (
                <span style={{ fontSize: '11px', color: '#6B7280', fontWeight: 700 }}>
                  {pendingOrder.bankAccountName}
                </span>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span>Số TK: <strong>{pendingOrder.bankAccount}</strong></span>
              <button
                type="button"
                onClick={() => handleCopy('stk', pendingOrder.bankAccount)}
                style={{
                  padding: '3px 8px',
                  borderRadius: '8px',
                  border: '1px solid #D1D5DB',
                  background: '#F9FAFB',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {copiedField === 'stk' ? 'Đã chép' : 'Chép STK'}
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span>Số tiền: <strong>{pendingOrder.amountVnd.toLocaleString('vi-VN')} đ</strong></span>
              <button
                type="button"
                onClick={() => handleCopy('amount', String(pendingOrder.amountVnd))}
                style={{
                  padding: '3px 8px',
                  borderRadius: '8px',
                  border: '1px solid #D1D5DB',
                  background: '#F9FAFB',
                  fontSize: '11px',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {copiedField === 'amount' ? 'Đã chép' : 'Chép tiền'}
              </button>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span>
                Nội dung CK: <strong style={{ color: '#B45309' }}>{pendingOrder.transferContent}</strong>
              </span>
              <button
                type="button"
                onClick={() => handleCopy('content', pendingOrder.transferContent)}
                style={{
                  padding: '3px 8px',
                  borderRadius: '8px',
                  border: '1px solid #F59E0B',
                  background: '#FEF3C7',
                  color: '#92400E',
                  fontSize: '11px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {copiedField === 'content' ? 'Đã chép' : 'Chép ND'}
              </button>
            </div>
          </div>

          <div style={{ fontSize: '11px', color: '#6B7280', lineHeight: 1.4 }}>
            Đừng sửa nội dung chuyển khoản <strong>{pendingOrder.transferContent}</strong>. Ngay khi
            tiền vào tài khoản, màn hình này tự mở Pro sau 3–10 giây (không cần tải lại trang).
          </div>

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              type="button"
              disabled={checkingStatus}
              onClick={handleManualCheck}
              style={{
                flex: 1,
                padding: '9px 10px',
                borderRadius: '12px',
                border: 'none',
                background: 'linear-gradient(135deg, #16A34A 0%, #15803D 100%)',
                color: '#FFFFFF',
                fontSize: '12px',
                fontWeight: 800,
                cursor: checkingStatus ? 'wait' : 'pointer',
              }}
            >
              {checkingStatus ? 'Đang kiểm tra...' : 'Tôi đã chuyển · Kiểm tra ngay'}
            </button>
            <button
              type="button"
              onClick={() => setPendingOrder(null)}
              style={{
                padding: '9px 12px',
                borderRadius: '12px',
                border: '1px solid #E5E7EB',
                background: '#F9FAFB',
                color: '#4B5563',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Đóng QR
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <div
          style={{
            fontSize: '12px',
            fontWeight: 700,
            color: '#15803D',
            background: '#DCFCE7',
            border: '1px solid #86EFAC',
            borderRadius: '10px',
            padding: '7px 10px',
          }}
        >
          {statusMessage}
        </div>
      )}

      {errorMessage && (
        <div
          style={{
            fontSize: '12px',
            fontWeight: 700,
            color: '#B91C1C',
            background: '#FEE2E2',
            border: '1px solid #FECACA',
            borderRadius: '10px',
            padding: '7px 10px',
          }}
        >
          {errorMessage}
        </div>
      )}

      {!isPro && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {!pendingOrder && (
            <button
              type="button"
              disabled={creatingOrder || !accountId}
              onClick={handleCreateOrder}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '14px',
                border: 'none',
                background: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)',
                color: '#FFFFFF',
                fontSize: '13px',
                fontWeight: 900,
                cursor: creatingOrder ? 'wait' : 'pointer',
                boxShadow: '0 4px 10px rgba(217, 119, 6, 0.28)',
              }}
            >
              {creatingOrder
                ? 'Đang tạo mã VietQR...'
                : !accountId ? 'Đăng nhập Google để mua Premium' : `Thanh toán VietQR (${PRO_SUBSCRIPTION_PLAN.priceLabel})`}
            </button>
          )}

          <button
            disabled={!accountId}
            type="button"
            onClick={() => setRestoreOpen((v) => !v)}
            style={{
              width: '100%',
              padding: '8px 12px',
              borderRadius: '12px',
              border: '1px solid #FDE68A',
              background: '#FFFBEB',
              color: '#92400E',
              fontSize: '12px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {restoreOpen ? 'Ẩn khôi phục Mã đơn' : 'Đã mua trước đó? Khôi phục đơn của tài khoản'}
          </button>

          {restoreOpen && (
            <form
              onSubmit={handleRestore}
              style={{
                display: 'flex',
                gap: '6px',
                alignItems: 'center',
              }}
            >
              <input
                type="text"
                value={restoreCode}
                onChange={(e) => setRestoreCode(e.target.value.toUpperCase())}
                placeholder="Nhập mã đơn (VD: PBPRO8K29XA)"
                aria-label="Mã đơn PlayBoard Pro"
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '8px 10px',
                  borderRadius: '10px',
                  border: '1.5px solid #FCD34D',
                  background: '#FFFFFF',
                  color: '#1F2937',
                  fontSize: '12.5px',
                  fontWeight: 700,
                  letterSpacing: '0.4px',
                }}
              />
              <button
                type="submit"
                disabled={restoring}
                style={{
                  padding: '8px 12px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#92400E',
                  color: '#FFFFFF',
                  fontSize: '12px',
                  fontWeight: 800,
                  cursor: restoring ? 'wait' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {restoring ? 'Đang tìm...' : 'Khôi phục'}
              </button>
            </form>
          )}
        </div>
      )}

      {!isPro && onActivateProDev && (
        <button
          type="button"
          onClick={onActivateProDev}
          style={{
            width: '100%',
            padding: '7px 10px',
            borderRadius: '10px',
            border: '1px dashed #F59E0B',
            background: 'transparent',
            color: '#92400E',
            fontSize: '11px',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          DEV ONLY: Giả lập bật Pro cục bộ (không hoạt động trên Production)
        </button>
      )}

      {isPro && !proLicense && onDeactivateProDev && (
        <button
          type="button"
          onClick={onDeactivateProDev}
          style={{
            width: '100%',
            padding: '8px 12px',
            borderRadius: '12px',
            border: '1px solid #FDE68A',
            background: '#FFFFFF',
            color: '#92400E',
            fontSize: '12px',
            fontWeight: 800,
            cursor: 'pointer',
          }}
        >
          DEV ONLY: Tắt giả lập Pro về Free
        </button>
      )}
    </div>
  );
};
