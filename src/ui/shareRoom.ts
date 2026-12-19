/**
 * Shares a room's invitation the same way the end-of-game result is shared: the phone's share sheet (WhatsApp,
 * Messages and the rest). Where a device has no share sheet, the link is copied instead.
 */
export async function shareRoom(link: string, roomId: string): Promise<'shared' | 'copied' | 'failed'> {
  const data = { title: 'Ashta Chamma', text: `Join my Ashta Chamma game! Room code: ${roomId}`, url: link };
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      await navigator.share(data);
      return 'shared';
    }
  } catch {
    // The person closed the share sheet: nothing to do.
    return 'failed';
  }
  try {
    await navigator.clipboard.writeText(link);
    return 'copied';
  } catch {
    return 'failed';
  }
}
