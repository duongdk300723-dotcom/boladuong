import {
  Download,
  Laptop,
  RefreshCw,
  Share,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface OnlineStatusBadgeProps {
  isOnline: boolean;
  compact?: boolean;
}

export const OnlineStatusBadge: React.FC<OnlineStatusBadgeProps> = ({
  isOnline,
  compact = false,
}) => {
  return (
    <span
      title={
        isOnline
          ? 'Đang trực tuyến'
          : 'Đang ngoại tuyến — Vẫn hoạt động bình thường với IndexedDB'
      }
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium ${
        isOnline
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
          : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
      }`}
    >
      {isOnline ? (
        <Wifi className="h-3 w-3 shrink-0" />
      ) : (
        <WifiOff className="h-3 w-3 shrink-0" />
      )}
      {!compact && <span>{isOnline ? 'Trực tuyến' : 'Ngoại tuyến'}</span>}
    </span>
  );
};

export const OfflineNoticeBanner: React.FC<{ isOnline: boolean }> = ({
  isOnline,
}) => {
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <div className="flex items-center gap-2">
        <WifiOff className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>
          <strong>Chế độ ngoại tuyến:</strong> Không có kết nối mạng. Mọi công việc, lịch, mục tiêu, thói quen, Pomodoro, ghi chú và sao lưu tệp vẫn hoạt động và lưu trực tiếp trên IndexedDB.
        </span>
      </div>
    </div>
  );
};

interface AppUpdateBannerProps {
  needRefresh: boolean;
  onApplyUpdate: () => void;
  onDismiss: () => void;
}

export const AppUpdateBanner: React.FC<AppUpdateBannerProps> = ({
  needRefresh,
  onApplyUpdate,
  onDismiss,
}) => {
  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-blue-100"
    >
      <div className="flex items-center gap-2.5">
        <RefreshCw className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
        <span>
          <strong>Đã có phiên bản mới của PersonalFlow.</strong> Cập nhật ngay để áp dụng bản mới nhất (dữ liệu IndexedDB của bạn được giữ nguyên).
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onApplyUpdate}
          className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
        >
          Cập nhật ngay
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Đóng thông báo cập nhật"
          className="rounded-lg p-1 text-blue-600 hover:bg-blue-100 dark:text-blue-300 dark:hover:bg-blue-900/60"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

interface PWAInstallGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const PWAInstallGuideModal: React.FC<PWAInstallGuideModalProps> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3
              id="pwa-guide-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Cài đặt PersonalFlow lên thiết bị (PWA)
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Cài đặt như ứng dụng độc lập để mở nhanh từ màn hình chính và sử dụng ngoại tuyến hoàn toàn.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Share className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Trên iPhone / iPad (Safari)
            </p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 leading-relaxed text-slate-600 dark:text-slate-400">
              <li>Mở PersonalFlow bằng trình duyệt <strong>Safari</strong>.</li>
              <li>Nhấn nút <strong>Chia sẻ (Share)</strong> ở thanh công cụ phía dưới hoặc góc trên.</li>
              <li>Cuộn xuống chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong> rồi nhấn <strong>Thêm</strong>.</li>
            </ol>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Smartphone className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Trên điện thoại Android (Chrome / Edge)
            </p>
            <ol className="mt-1.5 list-decimal space-y-1 pl-4 leading-relaxed text-slate-600 dark:text-slate-400">
              <li>Nhấn nút <strong>Cài đặt ứng dụng</strong> ngay trong PersonalFlow nếu hiển thị.</li>
              <li>Hoặc nhấn biểu tượng <strong>⋮ (Menu)</strong> ở góc trên bên phải Chrome → chọn <strong>Cài đặt ứng dụng</strong> / <strong>Thêm vào màn hình chính</strong>.</li>
            </ol>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
            <p className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
              <Laptop className="h-4 w-4 text-slate-600 dark:text-slate-300" />
              Trên Laptop Windows / macOS (Chrome / Edge)
            </p>
            <p className="mt-1.5 leading-relaxed text-slate-600 dark:text-slate-400">
              Nhấn biểu tượng <strong>Cài đặt ứng dụng</strong> ở phía cuối thanh địa chỉ trình duyệt hoặc chọn <strong>Menu → Lưu và chia sẻ → Cài đặt PersonalFlow</strong>.
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
};

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'compact' | 'settings';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'sidebar',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (isInstalled) {
    if (variant === 'settings') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          Đã cài đặt dưới dạng ứng dụng (PWA)
        </span>
      );
    }
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setGuideOpen(true);
      }
      return;
    }
    setGuideOpen(true);
  };

  if (variant === 'compact') {
    return (
      <>
        <button
          type="button"
          onClick={() => void handleClick()}
          title="Cài đặt ứng dụng PersonalFlow"
          aria-label="Cài đặt ứng dụng PersonalFlow"
          className="flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
          <span className="hidden sm:inline">Cài app</span>
        </button>
        <PWAInstallGuideModal
          isOpen={guideOpen}
          onClose={() => setGuideOpen(false)}
        />
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={
          variant === 'settings'
            ? 'inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-blue-700'
            : 'flex w-full items-center gap-3 rounded-lg border border-blue-200 bg-blue-50/80 px-3 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300 dark:hover:bg-blue-950/70'
        }
      >
        <Download className="h-4 w-4 shrink-0" />
        <span className="truncate">
          {isInstallable
            ? 'Cài đặt ứng dụng'
            : isIOS
            ? 'Cài lên iPhone / iPad'
            : 'Hướng dẫn cài ứng dụng'}
        </span>
      </button>

      <PWAInstallGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
      />
    </>
  );
};
