// The store module, not the feedback barrel: feedback imports from common.
import { showToast } from '@/components/feedback/toast-store';

/** Copies text and says so; when the browser refuses (no permission, http) it says that too. */
export async function copyText(value: string, what: string) {
  try {
    await navigator.clipboard.writeText(value);
    showToast(`Đã sao chép ${what}`);
  } catch {
    showToast(`Không sao chép được ${what}. Hãy chọn và sao chép thủ công.`);
  }
}
