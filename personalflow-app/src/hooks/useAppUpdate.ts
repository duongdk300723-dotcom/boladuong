import { useCallback, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function useAppUpdate() {
  const registrationRef = useRef<ServiceWorkerRegistration | undefined>(
    undefined
  );
  const [isChecking, setIsChecking] = useState(false);
  const [checkFeedback, setCheckFeedback] = useState<string | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, r) {
      registrationRef.current = r;
    },
    onRegisterError() {
      // Service worker registration failed silently in unsupported contexts
    },
  });

  const applyUpdate = useCallback(async () => {
    await updateServiceWorker(true);
  }, [updateServiceWorker]);

  const dismissUpdateBanner = useCallback(() => {
    setNeedRefresh(false);
  }, [setNeedRefresh]);

  const dismissOfflineReady = useCallback(() => {
    setOfflineReady(false);
  }, [setOfflineReady]);

  const checkForUpdate = useCallback(async () => {
    setIsChecking(true);
    setCheckFeedback(null);
    try {
      let reg = registrationRef.current;
      if (!reg && 'serviceWorker' in navigator) {
        reg = await navigator.serviceWorker.getRegistration();
        registrationRef.current = reg;
      }
      if (!reg) {
        setCheckFeedback(
          'Service Worker chưa khả dụng trong ngữ cảnh trình duyệt này.'
        );
        return;
      }
      await reg.update();
      if (reg.waiting) {
        setNeedRefresh(true);
        setCheckFeedback(
          'Đã phát hiện phiên bản mới sẵn sàng cài đặt (dữ liệu IndexedDB vẫn giữ nguyên).'
        );
      } else {
        setCheckFeedback('Bạn đang sử dụng phiên bản mới nhất.');
      }
    } catch {
      setCheckFeedback(
        'Không thể kiểm tra cập nhật khi thiết bị đang ngoại tuyến.'
      );
    } finally {
      setIsChecking(false);
    }
  }, [setNeedRefresh]);

  return {
    needRefresh,
    offlineReady,
    isChecking,
    checkFeedback,
    applyUpdate,
    dismissUpdateBanner,
    dismissOfflineReady,
    checkForUpdate,
  };
}
