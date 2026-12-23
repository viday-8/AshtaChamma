import type { GameAwards } from '../game/awards';
import type { PodiumSeat } from './GameOverScreen';

/** The text on the share picture, worked out apart from the drawing so it can be tested. */
export interface ShareLines {
  title: string;
  /** A funny line under the title. */
  quip?: string;
  places: { place: number; name: string; detail: string; color: string; xp?: string }[];
  awards: string[];
  /** A light tease for the player who finished last. */
  roast?: string;
  footer: string;
}

export interface ShareExtras {
  quip?: string;
  roast?: string;
}

export function buildShareLines(placings: PodiumSeat[], awards?: GameAwards, extras: ShareExtras = {}): ShareLines {
  const winner = placings[0];
  return {
    title: winner ? `${winner.name} wins!` : 'Game over',
    ...(extras.quip ? { quip: extras.quip } : {}),
    places: placings.map((p, i) => ({
      place: i + 1,
      name: p.name,
      detail: `Centre ${p.centre} · Kills ${p.kills}`,
      color: p.color,
      ...(p.xp ? { xp: `+${p.xp} XP` } : {}),
    })),
    awards: (awards?.awards ?? []).map((a) => `${a.title}: ${a.names.join(' & ')} · ${a.value} ${a.unit}`),
    ...(extras.roast ? { roast: extras.roast } : {}),
    footer: awards ? `${awards.totalThrows} throws · ${awards.turns} turns` : '',
  };
}

const W = 1080;

/** Word-wraps a line to a width (canvas has no wrapping of its own). */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** Draws the picture. Returns null where the browser cannot draw (no canvas). */
export function drawShareCard(lines: ShareLines): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const rows = lines.places.length;
  const H = 640 + rows * 150 + (lines.awards.length ? 40 + lines.awards.length * 64 : 0) + (lines.roast ? 150 : 0) + 230;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // A warm night-sky background with a golden glow behind the trophy.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2a1d3f');
  bg.addColorStop(0.45, '#17121f');
  bg.addColorStop(1, '#0b0907');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 330, 20, W / 2, 330, 460);
  glow.addColorStop(0, 'rgba(242,193,78,0.45)');
  glow.addColorStop(1, 'rgba(242,193,78,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 800);

  // Confetti, placed by a fixed pattern so the same game always makes the same picture.
  const colours = ['#f2c14e', '#ffffff', '#d8362a', '#3b82c4', '#2e9e5b', '#e0763a'];
  for (let i = 0; i < 46; i += 1) {
    const x = (i * 197) % W;
    const y = (i * 131) % 600;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(((i * 47) % 180) * (Math.PI / 180));
    ctx.fillStyle = colours[i % colours.length];
    ctx.globalAlpha = 0.85;
    ctx.fillRect(-8, -14, 16, 28);
    ctx.restore();
  }

  ctx.strokeStyle = 'rgba(242,193,78,0.4)';
  ctx.lineWidth = 6;
  ctx.setLineDash([22, 14]);
  ctx.strokeRect(36, 36, W - 72, H - 72);
  ctx.setLineDash([]);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#e9d9a8';
  ctx.font = '700 40px system-ui, sans-serif';
  ctx.fillText('ASHTA CHAMMA', W / 2, 120);

  ctx.font = '220px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.fillText('🏆', W / 2, 390);

  const gold = ctx.createLinearGradient(160, 0, W - 160, 0);
  gold.addColorStop(0, '#f6d77a');
  gold.addColorStop(0.5, '#ffffff');
  gold.addColorStop(1, '#f2c14e');
  ctx.fillStyle = gold;
  ctx.font = '900 92px system-ui, sans-serif';
  ctx.fillText(lines.title, W / 2, 520, W - 140);

  let y = 570;
  if (lines.quip) {
    ctx.fillStyle = '#d9cdb0';
    ctx.font = 'italic 600 38px system-ui, sans-serif';
    for (const l of wrap(ctx, `“${lines.quip}”`, W - 220).slice(0, 2)) {
      ctx.fillText(l, W / 2, y + 30);
      y += 50;
    }
  }
  y += 40;

  const medals = ['#f2c14e', '#cfd8e3', '#d08a4e'];
  for (const p of lines.places) {
    ctx.fillStyle = p.place === 1 ? 'rgba(242,193,78,0.16)' : 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    ctx.roundRect(80, y, W - 160, 124, 28);
    ctx.fill();
    if (p.place === 1) {
      ctx.strokeStyle = 'rgba(242,193,78,0.8)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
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
    ctx.fillText(p.name, 300, y + 58, p.xp ? 400 : 560);
    ctx.fillStyle = '#b9ad94';
    ctx.font = '500 32px system-ui, sans-serif';
    ctx.fillText(p.detail, 300, y + 100, p.xp ? 400 : 560);
    if (p.xp) {
      ctx.textAlign = 'right';
      ctx.fillStyle = '#7ee2a0';
      ctx.font = '800 40px system-ui, sans-serif';
      ctx.fillText(p.xp, W - 112, y + 78);
    }
    ctx.textAlign = 'center';
    y += 150;
  }

  if (lines.awards.length) {
    y += 20;
    ctx.fillStyle = '#e9d9a8';
    ctx.font = '600 34px system-ui, sans-serif';
    for (const a of lines.awards) {
      ctx.fillText(a, W / 2, y + 40, W - 160);
      y += 64;
    }
  }

  if (lines.roast) {
    y += 30;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    ctx.roundRect(110, y, W - 220, 110, 24);
    ctx.fill();
    ctx.fillStyle = '#f0c9c0';
    ctx.font = 'italic 600 32px system-ui, sans-serif';
    const rl = wrap(ctx, `😅 ${lines.roast}`, W - 300).slice(0, 2);
    rl.forEach((l, i) => ctx.fillText(l, W / 2, y + (rl.length === 1 ? 66 : 46 + i * 44)));
    y += 140;
  }

  ctx.fillStyle = '#8f846d';
  ctx.font = '500 32px system-ui, sans-serif';
  if (lines.footer) ctx.fillText(lines.footer, W / 2, H - 150);
  ctx.fillStyle = '#f2c14e';
  ctx.font = '800 40px system-ui, sans-serif';
  ctx.fillText('Think you can beat me? Play Ashta Chamma', W / 2, H - 90, W - 120);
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
  const file = new File([blob], 'ashta-chamma-result.png', { type: 'image/png' });
  try {
    if (typeof navigator !== 'undefined' && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: lines.title, text: `${lines.title} 🏆 Think you can beat me? Play Ashta Chamma!` });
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
