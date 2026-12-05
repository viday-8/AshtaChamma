import type { GameAwards } from '../game/awards';
import type { PodiumSeat } from './GameOverScreen';

/** The text on the share picture, worked out apart from the drawing so it can be tested. */
export interface ShareLines {
  title: string;
  places: { place: number; name: string; detail: string; color: string }[];
  awards: string[];
  footer: string;
}

export function buildShareLines(placings: PodiumSeat[], awards?: GameAwards): ShareLines {
  const winner = placings[0];
  return {
    title: winner ? `${winner.name} wins!` : 'Game over',
    places: placings.map((p, i) => ({ place: i + 1, name: p.name, detail: `Centre ${p.centre} · Kills ${p.kills}`, color: p.color })),
    awards: (awards?.awards ?? []).map((a) => `${a.title}: ${a.names.join(' & ')} · ${a.value} ${a.unit}`),
    footer: awards ? `${awards.totalThrows} throws · ${awards.turns} turns` : '',
  };
}

const W = 1080;

/** Draws the picture. Returns null where the browser cannot draw (no canvas). */
export function drawShareCard(lines: ShareLines): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const rows = lines.places.length;
  const H = 520 + rows * 150 + (lines.awards.length ? 60 + lines.awards.length * 70 : 0) + 170;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#1b1612');
  bg.addColorStop(1, '#0b0907');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 6;
  ctx.setLineDash([22, 14]);
  ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.setLineDash([]);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#c9b98f';
  ctx.font = '600 44px system-ui, sans-serif';
  ctx.fillText('CHINTAPIKKALA AATA', W / 2, 140);

  ctx.fillStyle = '#f2c14e';
  ctx.font = '800 110px system-ui, sans-serif';
  ctx.fillText('👑', W / 2, 290);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 84px system-ui, sans-serif';
  ctx.fillText(lines.title, W / 2, 410, W - 140);

  let y = 470;
  const medals = ['#f2c14e', '#cfd8e3', '#d08a4e'];
  for (const p of lines.places) {
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    ctx.roundRect(80, y, W - 160, 124, 28);
    ctx.fill();
    ctx.fillStyle = medals[p.place - 1] ?? '#8a7d6a';
    ctx.beginPath();
    ctx.arc(160, y + 62, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d1812';
    ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText(String(p.place), 160, y + 78);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(262, y + 62, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 46px system-ui, sans-serif';
    ctx.fillText(p.name, 300, y + 58, 480);
    ctx.fillStyle = '#b9ad94';
    ctx.font = '500 32px system-ui, sans-serif';
    ctx.fillText(p.detail, 300, y + 100, 480);
    ctx.textAlign = 'center';
    y += 150;
  }

  if (lines.awards.length) {
    y += 20;
    ctx.fillStyle = '#e9d9a8';
    ctx.font = '600 34px system-ui, sans-serif';
    for (const a of lines.awards) {
      ctx.fillText(a, W / 2, y + 40, W - 160);
      y += 70;
    }
  }

  ctx.fillStyle = '#8f846d';
  ctx.font = '500 32px system-ui, sans-serif';
  if (lines.footer) ctx.fillText(lines.footer, W / 2, H - 100);
  return canvas;
}

/**
 * Shares the picture with the phone's share sheet where there is one, and otherwise saves it as a PNG.
 * Returns what happened, so the button can say so.
 */
export async function shareResult(lines: ShareLines): Promise<'shared' | 'saved' | 'failed'> {
  const canvas = drawShareCard(lines);
  if (!canvas) return 'failed';
  const blob: Blob | null = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) return 'failed';
  const file = new File([blob], 'chintapikkala-aata-result.png', { type: 'image/png' });
  try {
    if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: lines.title, text: `${lines.title} Chintapikkala Aata` });
      return 'shared';
    }
  } catch {
    // The person closed the share sheet: nothing to do.
    return 'failed';
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'saved';
}
