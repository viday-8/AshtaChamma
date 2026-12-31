/**
 * Shares a room's invitation the same way the end-of-game result is shared: the phone's share sheet (WhatsApp,
 * Messages and the rest). Where a device has no share sheet, the link is copied instead.
 */
export async function shareRoom(link: string, roomId: string, passcode?: string | null): Promise<'shared' | 'copied' | 'failed'> {
  // The link carries the room (and a private room's passcode), so the message does not spell them out.
  void roomId; void passcode;
  const data = { title: 'Ashta Chamma', text: 'Join my Ashta Chamma game!', url: link };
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
