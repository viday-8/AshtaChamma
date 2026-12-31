import type { GameAwards } from '../game/awards';
import type { PodiumSeat } from './GameOverScreen';
import vidhiLogo from '../assets/v-logo.png';

/** The text on the share picture, worked out apart from the drawing so it can be tested. */
export interface ShareLines {
  title: string;
  /** A funny line under the title. */
  quip?: string;
  /** The mode played, for example "Timer · 30 min" or "Target · 200 points". */
  mode?: string;
  places: { place: number; name: string; detail: string; color: string; xp?: string; /** Timer and Target games: the game points. */ points?: string }[];
  awards: string[];
  /** A light tease for the player who finished last. */
  roast?: string;
  footer: string;
}

export interface ShareExtras {
  mode?: string;
  quip?: string;
  roast?: string;
}

export function buildShareLines(placings: PodiumSeat[], awards?: GameAwards, extras: ShareExtras = {}): ShareLines {
  const winner = placings[0];
  return {
    title: winner ? `${winner.name} wins!` : 'Game over',
    ...(extras.quip ? { quip: extras.quip } : {}),
    ...(extras.mode ? { mode: extras.mode } : {}),
    places: placings.map((p, i) => ({
      place: i + 1,
      name: p.name,
      detail: `Centre ${p.centre} · Kills ${p.kills}`,
      color: p.color,
      ...(p.xp ? { xp: `+${p.xp} XP` } : {}),
      ...(p.points !== undefined ? { points: `${p.points.toLocaleString('en-US')} pts` } : {}),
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

/** Draws the picture. Returns null where the browser cannot draw (no canvas). `logo` is the V logo, once it has loaded. */
export function drawShareCard(lines: ShareLines, logo?: CanvasImageSource | null): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  const rows = lines.places.length;
  const ROW = 132;
  const H = 560 + (lines.quip ? 80 : 0) + rows * ROW + (lines.awards.length ? 30 + lines.awards.length * 58 : 0) + (lines.roast ? 140 : 0) + 250;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // A deep night background with a soft golden glow behind the winner.
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#221a36');
  bg.addColorStop(0.5, '#120f1b');
  bg.addColorStop(1, '#09070c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 380, 10, W / 2, 380, 520);
  glow.addColorStop(0, 'rgba(242,193,78,0.38)');
  glow.addColorStop(1, 'rgba(242,193,78,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 900);

  ctx.strokeStyle = 'rgba(242,193,78,0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(32, 32, W - 64, H - 64, 40);
  ctx.stroke();

  // The brand: the V logo and the name.
  ctx.textAlign = 'center';
  if (logo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2 - 250, 118, 38, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = '#000';
    ctx.fillRect(W / 2 - 290, 78, 80, 80);
    ctx.drawImage(logo, W / 2 - 290, 78, 80, 80);
    ctx.restore();
  }
  ctx.fillStyle = '#e9d9a8';
  ctx.font = '800 44px system-ui, sans-serif';
  ctx.textAlign = logo ? 'left' : 'center';
  ctx.fillText('ASHTA CHAMMA', logo ? W / 2 - 190 : W / 2, 132);
  ctx.textAlign = 'center';

  // The mode played.
  let y = 220;
  if (lines.mode) {
    ctx.font = '800 34px system-ui, sans-serif';
    const w = Math.min(W - 200, ctx.measureText(lines.mode).width + 70);
    ctx.fillStyle = 'rgba(242,193,78,0.16)';
    ctx.beginPath();
    ctx.roundRect(W / 2 - w / 2, y - 40, w, 62, 31);
    ctx.fill();
    ctx.fillStyle = '#f2c14e';
    ctx.fillText(lines.mode, W / 2, y + 4, W - 240);
    y += 70;
  }

  ctx.font = '170px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText('🏆', W / 2, y + 150);
  y += 215;

  const gold = ctx.createLinearGradient(160, 0, W - 160, 0);
  gold.addColorStop(0, '#f6d77a');
  gold.addColorStop(0.5, '#ffffff');
  gold.addColorStop(1, '#f2c14e');
  ctx.fillStyle = gold;
  ctx.font = '900 86px system-ui, sans-serif';
  ctx.fillText(lines.title, W / 2, y, W - 140);
  y += 30;

  if (lines.quip) {
    ctx.fillStyle = '#d9cdb0';
    ctx.font = 'italic 600 36px system-ui, sans-serif';
    for (const l of wrap(ctx, `“${lines.quip}”`, W - 220).slice(0, 2)) {
      ctx.fillText(l, W / 2, y + 34);
      y += 48;
    }
    y += 10;
  }
  y += 36;

  const medals = ['#f2c14e', '#cfd8e3', '#d08a4e'];
  for (const p of lines.places) {
    const winner = p.place === 1;
    ctx.fillStyle = winner ? 'rgba(242,193,78,0.16)' : 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.roundRect(72, y, W - 144, ROW - 14, 30);
    ctx.fill();
    if (winner) {
      ctx.strokeStyle = 'rgba(242,193,78,0.75)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // The place, in a medal; the seat colour as a stripe on the left.
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.roundRect(72, y, 14, ROW - 14, 7);
    ctx.fill();
    ctx.fillStyle = medals[p.place - 1] ?? '#8a7d6a';
    ctx.beginPath();
    ctx.arc(158, y + (ROW - 14) / 2, 38, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1d1812';
    ctx.font = '800 42px system-ui, sans-serif';
    ctx.fillText(String(p.place), 158, y + (ROW - 14) / 2 + 15);

    const right = p.points ?? p.xp;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 44px system-ui, sans-serif';
    ctx.fillText(p.name, 220, y + 52, right ? 430 : 700);
    ctx.fillStyle = '#b9ad94';
    ctx.font = '500 30px system-ui, sans-serif';
    ctx.fillText(p.detail, 220, y + 92, right ? 430 : 700);
    ctx.textAlign = 'right';
    if (p.points) {
      ctx.fillStyle = '#f2c14e';
      ctx.font = '900 52px system-ui, sans-serif';
      ctx.fillText(p.points, W - 112, y + 58);
      if (p.xp) {
        ctx.fillStyle = '#7ee2a0';
        ctx.font = '800 30px system-ui, sans-serif';
        ctx.fillText(p.xp, W - 112, y + 98);
      }
    } else if (p.xp) {
      ctx.fillStyle = '#7ee2a0';
      ctx.font = '800 40px system-ui, sans-serif';
      ctx.fillText(p.xp, W - 112, y + 76);
    }
    ctx.textAlign = 'center';
    y += ROW;
  }

  if (lines.awards.length) {
    y += 24;
    ctx.fillStyle = '#e9d9a8';
    ctx.font = '600 32px system-ui, sans-serif';
    for (const a of lines.awards) {
      ctx.fillText(a, W / 2, y + 34, W - 160);
      y += 58;
    }
  }

  if (lines.roast) {
    y += 24;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.beginPath();
    ctx.roundRect(110, y, W - 220, 110, 24);
    ctx.fill();
    ctx.fillStyle = '#f0c9c0';
    ctx.font = 'italic 600 32px system-ui, sans-serif';
    const rl = wrap(ctx, `😅 ${lines.roast}`, W - 300).slice(0, 2);
    rl.forEach((l, i) => ctx.fillText(l, W / 2, y + (rl.length === 1 ? 66 : 46 + i * 44)));
    y += 130;
  }

  ctx.fillStyle = '#8f846d';
  ctx.font = '500 30px system-ui, sans-serif';
  if (lines.footer) ctx.fillText(lines.footer, W / 2, H - 140);
  ctx.fillStyle = '#f2c14e';
  ctx.font = '800 38px system-ui, sans-serif';
  ctx.fillText('Think you can beat me? Play Ashta Chamma', W / 2, H - 86, W - 120);
  return canvas;
}

/** Loads the V logo for the picture (nothing if it cannot be loaded: the picture is drawn without it). */
function loadLogo(): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = vidhiLogo;
  });
}

/**
 * Shares the picture with the phone's share sheet where there is one, and otherwise saves it as a PNG.
 * Returns what happened, so the button can say so.
 */
export async function shareResult(lines: ShareLines): Promise<'shared' | 'saved' | 'failed'> {
  const canvas = drawShareCard(lines, await loadLogo());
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
