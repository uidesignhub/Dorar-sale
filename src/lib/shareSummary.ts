/**
 * Shares plain-text report summaries (formatted cleanly for WhatsApp/SMS)
 * using the native Web Share API on supported mobile browsers, falling back
 * to copying into the clipboard without ever calling window.open/alert.
 */
export async function shareTextSummary(
  title: string,
  text: string,
  onToast: (msg: string) => void
): Promise<void> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return;
    } catch (err) {
      // User cancelled share sheet — stay quiet
      if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
        return;
      }
      // Fall through to clipboard copy
    }
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      onToast(`${title} copied — paste in WhatsApp`);
      return;
    }
  } catch {
    // Fall through to textarea fallback
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    onToast(`${title} copied — paste in WhatsApp`);
  } catch {
    onToast('Could not copy summary');
  }
}
