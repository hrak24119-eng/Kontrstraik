export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;

  // Modern Chromium Client Hints API
  const uaData = (navigator as unknown as { userAgentData?: { mobile?: boolean } }).userAgentData;
  if (typeof uaData?.mobile === 'boolean') {
    if (uaData.mobile) return true;
  }

  // Classic phone / tablet User-Agent check
  const ua = navigator.userAgent || '';
  if (/Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(ua)) {
    return true;
  }

  // True touch-only device (no hover / mouse pointer), avoids falsely flagging touch laptops!
  const coarseNoHover = window.matchMedia?.('(pointer: coarse) and (hover: none)').matches ?? false;
  if (coarseNoHover) return true;

  return false;
}
