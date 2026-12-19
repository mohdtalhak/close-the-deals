import * as THREE from 'three';
import type { DealCardData } from '../game/types';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createWalnutTexture(anisotropy: number): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#31231b';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 120; i++) {
    const y = (i / 120) * 512;
    const tone = 38 + Math.floor(Math.sin(i * 0.45) * 10 + Math.random() * 12);
    ctx.strokeStyle = `rgb(${tone + 14}, ${tone}, ${Math.max(12, tone - 10)})`;
    ctx.lineWidth = 2 + Math.random() * 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 32; x <= 512; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.015 + i * 0.35) * 6);
    }
    ctx.stroke();
  }

  const [rc, rctx] = makeCanvas(256, 256);
  rctx.fillStyle = '#999999';
  rctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 80; i++) {
    const g = 115 + Math.floor(Math.random() * 45);
    rctx.strokeStyle = `rgb(${g},${g},${g})`;
    rctx.lineWidth = 2;
    rctx.beginPath();
    rctx.moveTo(0, i * 3.2);
    rctx.lineTo(256, i * 3.2 + Math.sin(i) * 3);
    rctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 1.5);
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 1.5);
  roughnessMap.anisotropy = anisotropy;

  return { map, roughnessMap };
}

export function createLaneFeltTexture(accentHex: string, anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#151e2e';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle woven matte felt grain
  for (let i = 0; i < 3800; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const a = 0.02 + Math.random() * 0.035;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.4})`;
    ctx.fillRect(x, y, 2, 1);
  }

  // Subtle directional guide chevron etched into deck surface
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.14;
  ctx.lineWidth = 6;
  for (let row = 0; row < 2; row++) {
    const cy = 150 + row * 210;
    ctx.beginPath();
    ctx.moveTo(185, cy - 58);
    ctx.lineTo(295, cy);
    ctx.lineTo(185, cy + 58);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Fine inner border rule
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, 484, 484);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createStagePlaqueTexture(
  title: string,
  subtitle: string,
  accentHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 512, 128);

  // Subtle bottom accent bar
  ctx.fillStyle = accentHex;
  ctx.fillRect(24, 108, 464, 8);

  // Inner metallic border
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 3;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 42px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title.toUpperCase(), 256, 48);

  ctx.fillStyle = accentHex;
  ctx.font = '600 22px "JetBrains Mono", monospace';
  ctx.fillText(subtitle.toUpperCase(), 256, 86);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createShredderPlateTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(768, 192);
  ctx.fillStyle = '#1d1014';
  ctx.fillRect(0, 0, 768, 192);

  // Hazard diagonal chevron stripes along top and bottom edge
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, 768, 28);
  ctx.rect(0, 164, 768, 28);
  ctx.clip();
  ctx.fillStyle = '#7f1d1d';
  ctx.fillRect(0, 0, 768, 192);
  ctx.fillStyle = '#f59e0b';
  for (let x = -40; x < 840; x += 56) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 28, 0);
    ctx.lineTo(x - 4, 192);
    ctx.lineTo(x - 32, 192);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = '#1d1014';
  ctx.fillRect(10, 34, 748, 124);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fca5a5';
  ctx.font = '700 44px "Chakra Petch", sans-serif';
  ctx.fillText('SHREDDER · TRASH BAD DEALS', 384, 78);

  ctx.fillStyle = '#fde68a';
  ctx.font = '600 21px "JetBrains Mono", monospace';
  ctx.fillText('DESTROY REVEALED TRAPS FOR BONUS POINTS', 384, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createCardBackTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 312);
  ctx.fillStyle = '#111b2e';
  ctx.fillRect(0, 0, 512, 312);

  // Subtle cross-hatch security pattern
  ctx.strokeStyle = 'rgba(148,163,184,0.12)';
  ctx.lineWidth = 2;
  for (let i = -320; i < 560; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 312, 312);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 312, 0);
    ctx.lineTo(i, 312);
    ctx.stroke();
  }

  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 10;
  roundRect(ctx, 20, 20, 472, 272, 22);
  ctx.stroke();

  ctx.fillStyle = '#94a3b8';
  ctx.font = '700 32px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('CRM PIPELINE LEAD', 256, 156);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createCardFaceTexture(
  card: DealCardData,
  anisotropy: number,
  forceRevealed?: boolean,
): THREE.CanvasTexture {
  const isRevealed = forceRevealed ?? card.revealed;

  // All non-gold leads start completely PLAIN white until screened in Stage 2!
  // Both rare Gold cards look identically gleaming until the betrayal flip in Stage 3.
  let effectiveKind: string;
  if (!isRevealed) {
    effectiveKind = card.startsVisible ? 'gold' : 'mystery';
  } else {
    effectiveKind = card.kind;
  }

  const [c, ctx] = makeCanvas(640, 384);

  const palette: Record<
    string,
    { bg1: string; bg2: string; border: string; accent: string; ink: string; sub: string; tag: string; valueText: string }
  > = {
    mystery: {
      bg1: '#ffffff',
      bg2: '#e2e8f0',
      border: '#64748b',
      accent: '#94a3b8',
      ink: '#0f172a',
      sub: '#475569',
      tag: 'UNSCREENED LEAD',
      valueText: '$???',
    },
    standard: {
      bg1: '#f8fafc',
      bg2: '#dbeafe',
      border: '#0284c7',
      accent: '#0284c7',
      ink: '#0f172a',
      sub: '#334155',
      tag: 'VERIFIED DEAL',
      valueText: `+$${card.wonValue}`,
    },
    gold: {
      bg1: '#fef3c7',
      bg2: '#f59e0b',
      border: '#b45309',
      accent: '#78350f',
      ink: '#1c1917',
      sub: '#451a03',
      tag: 'ENTERPRISE GOLD',
      valueText: `+$${card.disguiseValue ?? card.wonValue}`,
    },
    hot: {
      bg1: '#ecfdf5',
      bg2: '#a7f3d0',
      border: '#059669',
      accent: '#047857',
      ink: '#064e3b',
      sub: '#047857',
      tag: 'HOT LEAD · +1.5s',
      valueText: `+$${card.wonValue}`,
    },
    spam: {
      bg1: '#3f3f46',
      bg2: '#27272a',
      border: '#eab308',
      accent: '#facc15',
      ink: '#f4f4f5',
      sub: '#d4d4d8',
      tag: 'SPAM · SHRED IT',
      valueText: `-$${Math.abs(card.wonValue)}`,
    },
    toxic: {
      bg1: '#450a0a',
      bg2: '#1f070a',
      border: '#ef4444',
      accent: '#f87171',
      ink: '#fef2f2',
      sub: '#fecaca',
      tag: 'TOXIC TRAP · SHRED',
      valueText: `-$${Math.abs(card.wonValue)}`,
    },
    trojan: {
      bg1: '#4c0519',
      bg2: '#1e1b4b',
      border: '#fb7185',
      accent: '#fda4af',
      ink: '#fff1f2',
      sub: '#fecdd3',
      tag: 'BETRAYED! · SHRED',
      valueText: `-$${Math.abs(card.wonValue)}`,
    },
  };

  const p = palette[effectiveKind];

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 640, 384);
  grad.addColorStop(0, p.bg1);
  grad.addColorStop(1, p.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 384);

  // Subtle top header band
  ctx.fillStyle =
    effectiveKind === 'mystery'
      ? '#334155'
      : effectiveKind === 'standard'
        ? '#0f172a'
        : effectiveKind === 'gold'
          ? '#451a03'
          : effectiveKind === 'hot'
            ? '#064e3b'
            : '#09090b';
  ctx.fillRect(0, 0, 640, 74);

  // Diagonal shimmer stripe on gold cards (both real and betrayal look identically glorious!)
  if (effectiveKind === 'gold') {
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.beginPath();
    ctx.moveTo(390, 74);
    ctx.lineTo(480, 74);
    ctx.lineTo(340, 384);
    ctx.lineTo(250, 384);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Subtle hazard diagonal bars on toxic/trojan/spam cards
  if (effectiveKind === 'toxic' || effectiveKind === 'trojan' || effectiveKind === 'spam') {
    ctx.save();
    ctx.fillStyle =
      effectiveKind === 'spam'
        ? 'rgba(250,204,21,0.14)'
        : 'rgba(239,68,68,0.18)';
    for (let x = -120; x < 720; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, 74);
      ctx.lineTo(x + 24, 74);
      ctx.lineTo(x - 60, 384);
      ctx.lineTo(x - 84, 384);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Border frame
  ctx.strokeStyle = p.border;
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 626, 370);

  // Header tag label
  ctx.fillStyle =
    effectiveKind === 'mystery'
      ? '#e2e8f0'
      : effectiveKind === 'standard'
        ? '#7dd3fc'
        : effectiveKind === 'gold'
          ? '#fde68a'
          : effectiveKind === 'hot'
            ? '#6ee7b7'
            : p.accent;
  ctx.font = '700 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(p.tag, 32, 39);

  // Geometric emblem on top-right header
  ctx.save();
  ctx.translate(580, 38);
  ctx.fillStyle =
    effectiveKind === 'mystery'
      ? '#cbd5e1'
      : effectiveKind === 'gold'
        ? '#fbbf24'
        : effectiveKind === 'hot'
          ? '#34d399'
          : effectiveKind === 'standard'
            ? '#38bdf8'
            : '#ef4444';
  if (effectiveKind === 'mystery') {
    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 2);
  } else if (effectiveKind === 'toxic' || effectiveKind === 'trojan') {
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(20, 16);
    ctx.lineTo(-20, 16);
    ctx.closePath();
    ctx.fill();
  } else if (effectiveKind === 'spam') {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.lineTo(14, 14);
    ctx.moveTo(14, -14);
    ctx.lineTo(-14, 14);
    ctx.stroke();
  } else if (effectiveKind === 'gold') {
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(14, 0);
    ctx.lineTo(0, 20);
    ctx.lineTo(-14, 0);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Company name
  ctx.fillStyle = p.ink;
  ctx.font = '700 44px "Chakra Petch", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(card.company, 32, 104);

  // Contact & subtitle
  ctx.fillStyle = p.sub;
  ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(
    effectiveKind === 'mystery'
      ? `${card.contact}  ·  Unverified lead`
      : `${card.contact}  ·  ${card.subtitle}`,
    32,
    162,
  );

  // Big bottom value readout
  ctx.fillStyle =
    effectiveKind === 'mystery'
      ? '#64748b'
      : effectiveKind === 'toxic' || effectiveKind === 'trojan' || effectiveKind === 'spam'
        ? '#fca5a5'
        : effectiveKind === 'gold'
          ? '#78350f'
          : effectiveKind === 'hot'
            ? '#047857'
            : '#0369a1';
  ctx.font = '700 94px "JetBrains Mono", monospace';
  ctx.textBaseline = 'bottom';
  ctx.fillText(p.valueText, 30, 354);

  // Right-side action stamp cue
  ctx.textAlign = 'right';
  ctx.font = '700 24px "Chakra Petch", sans-serif';
  ctx.fillStyle =
    effectiveKind === 'toxic' || effectiveKind === 'trojan' || effectiveKind === 'spam'
      ? '#fde047'
      : p.sub;
  const actionLabel =
    effectiveKind === 'mystery'
      ? 'STAGE 2 TO REVEAL →'
      : effectiveKind === 'toxic' || effectiveKind === 'trojan'
        ? 'DROP IN SHREDDER ↓'
        : effectiveKind === 'spam'
          ? `TRASH +$${card.shredValue} ↓`
          : 'DRAG TO WON →';
  ctx.fillText(actionLabel, 608, 336);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createContactShadowTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 12, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
