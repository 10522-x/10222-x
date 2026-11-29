export const DEFAULT_WINTER_CARDS = [
  { id: 0, motif: 'starlit-pine', caption: '星夜松影 · Silent Pines', date: '2026.12.24' },
  { id: 1, motif: 'warm-cocoa', caption: '暖冬热可可 · Hearth & Cocoa', date: '2026.12.25' },
  { id: 2, motif: 'astrolabe', caption: '鎏金星轨 · Solstice Orbit', date: '2026.12.21' },
  { id: 3, motif: 'alpine-chalet', caption: '雪夜暖窗 · Midnight Chalet', date: '2026.12.24' },
  { id: 4, motif: 'vintage-stamp', caption: '冬日邮戳 · Noël Post', date: '2026.12.19' },
  { id: 5, motif: 'candle-holly', caption: '烛影冬青 · Candlelight Eve', date: '2026.12.23' },
  { id: 6, motif: 'frost-moon', caption: '冰湖新月 · Frost Moon', date: '2026.12.18' },
  { id: 7, motif: 'golden-chimes', caption: '初雪风铃 · Gilded Chimes', date: '2026.12.22' },
  { id: 8, motif: 'winter-poem', caption: '岁末长诗 · Snow & Starlight', date: '2026.12.25' },
  { id: 9, motif: 'snowglobe', caption: '微缩雪镇 · Glass Winter', date: '2026.12.20' },
  { id: 10, motif: 'ornament-eve', caption: '鎏金挂饰 · Velvet Ornament', date: '2026.12.24' },
  { id: 11, motif: 'aurora-forest', caption: '极光森境 · Aurora Night', date: '2026.12.26' }
];

function drawFourPointStar(ctx, x, y, r, color, alpha = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(r * 0.14, -r * 0.14, r, 0);
  ctx.quadraticCurveTo(r * 0.14, r * 0.14, 0, r);
  ctx.quadraticCurveTo(-r * 0.14, r * 0.14, -r, 0);
  ctx.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawSprinkledStars(ctx, w, h, seed, count = 34) {
  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h * 0.72;
    const r = 1.5 + rand() * 3.8;
    const col = rand() > 0.4 ? '#F3DCA5' : '#EBF4FF';
    if (rand() > 0.78) {
      drawFourPointStar(ctx, x, y, r * 2.4, col, 0.55 + rand() * 0.4);
    } else {
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.35 + rand() * 0.55;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function paintWinterMotif(ctx, x, y, w, h, motif, seed) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.translate(x, y);

  // Bright, luminous haute-editorial winter postcard palettes (creamy parchment, pastel alpine blue, rose-gold, ruby-champagne)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  if (motif === 'warm-cocoa' || motif === 'candle-holly' || motif === 'ornament-eve') {
    bg.addColorStop(0, '#9E384A');
    bg.addColorStop(0.55, '#C45B64');
    bg.addColorStop(1, '#782838');
  } else if (motif === 'vintage-stamp' || motif === 'winter-poem') {
    bg.addColorStop(0, '#D8CAB6');
    bg.addColorStop(0.55, '#EFE5D6');
    bg.addColorStop(1, '#C9B598');
  } else if (motif === 'alpine-chalet' || motif === 'snowglobe') {
    bg.addColorStop(0, '#6B96C2');
    bg.addColorStop(0.55, '#A8BDD8');
    bg.addColorStop(1, '#E6C2A8');
  } else {
    bg.addColorStop(0, '#446D99');
    bg.addColorStop(0.55, '#729AC2');
    bg.addColorStop(1, '#4C6B8A');
  }
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Soft warm radial center glow
  const glow = ctx.createRadialGradient(w * 0.5, h * 0.44, 16, w * 0.5, h * 0.44, w * 0.62);
  glow.addColorStop(0, 'rgba(232, 198, 130, 0.28)');
  glow.addColorStop(0.55, 'rgba(255, 184, 108, 0.08)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  drawSprinkledStars(ctx, w, h, seed + 1, 38);

  if (motif === 'starlit-pine') {
    // Layered minimalist gold-rimmed evergreen silhouettes + radiant North Star
    drawFourPointStar(ctx, w * 0.5, h * 0.21, 34, '#F4DCA2', 0.95);
    const tiers = [
      { ty: h * 0.3, tw: w * 0.26, th: h * 0.25 },
      { ty: h * 0.44, tw: w * 0.36, th: h * 0.26 },
      { ty: h * 0.59, tw: w * 0.46, th: h * 0.28 }
    ];
    tiers.forEach((t, idx) => {
      ctx.fillStyle = idx === 0 ? '#114A3B' : idx === 1 ? '#0C3B2F' : '#082C23';
      ctx.beginPath();
      ctx.moveTo(w * 0.5, t.ty);
      ctx.lineTo(w * 0.5 + t.tw, t.ty + t.th);
      ctx.lineTo(w * 0.5 - t.tw, t.ty + t.th);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 198, 130, 0.45)';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    });
    // Snowy rolling floor
    ctx.fillStyle = '#D9E4EC';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.96, w * 0.62, h * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (motif === 'warm-cocoa') {
    // Warm editorial mug with rising golden steam curls & cinnamon glow
    const warmHalo = ctx.createRadialGradient(w * 0.5, h * 0.58, 10, w * 0.5, h * 0.58, w * 0.45);
    warmHalo.addColorStop(0, 'rgba(255, 184, 108, 0.38)');
    warmHalo.addColorStop(1, 'rgba(255, 184, 108, 0)');
    ctx.fillStyle = warmHalo;
    ctx.fillRect(0, 0, w, h);

    // Rising steam wisps
    ctx.strokeStyle = 'rgba(246, 224, 179, 0.55)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    [-46, 0, 46].forEach((dx, i) => {
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + dx, h * 0.47);
      ctx.bezierCurveTo(
        w * 0.5 + dx - 28,
        h * 0.36,
        w * 0.5 + dx + 32,
        h * 0.27,
        w * 0.5 + dx - 8,
        h * 0.18 + i * 10
      );
      ctx.stroke();
    });

    // Mug handle
    ctx.strokeStyle = '#E8C682';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(w * 0.69, h * 0.66, 52, -Math.PI * 0.48, Math.PI * 0.48);
    ctx.stroke();

    // Mug body (velvet burgundy ceramic with gold rim)
    ctx.fillStyle = '#8F1D32';
    ctx.beginPath();
    ctx.roundRect(w * 0.31, h * 0.51, w * 0.38, h * 0.31, [14, 14, 48, 48]);
    ctx.fill();
    ctx.strokeStyle = '#E8C682';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Gold emblem on mug
    drawFourPointStar(ctx, w * 0.5, h * 0.66, 28, '#F2D694', 0.9);
  } else if (motif === 'astrolabe') {
    // Luxury celestial gold astrolabe rings
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.strokeStyle = 'rgba(232, 198, 130, 0.72)';
    [110, 175, 240].forEach((r, idx) => {
      ctx.lineWidth = idx === 1 ? 3.5 : 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(0.45);
    ctx.strokeStyle = 'rgba(255, 198, 128, 0.5)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 255, 86, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.rotate(-0.9);
    ctx.beginPath();
    ctx.ellipse(0, 0, 255, 86, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    drawFourPointStar(ctx, cx, cy, 46, '#F6DDA0', 0.96);
  } else if (motif === 'alpine-chalet') {
    // Distant alpine peaks
    ctx.fillStyle = '#0D2927';
    ctx.beginPath();
    ctx.moveTo(0, h * 0.74);
    ctx.lineTo(w * 0.25, h * 0.38);
    ctx.lineTo(w * 0.52, h * 0.68);
    ctx.lineTo(w * 0.76, h * 0.34);
    ctx.lineTo(w, h * 0.72);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    // Snowy hill
    ctx.fillStyle = '#CFDDE8';
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.92, w * 0.7, h * 0.22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm miniature chalet silhouette
    ctx.fillStyle = '#2B201B';
    ctx.fillRect(w * 0.34, h * 0.58, w * 0.32, h * 0.22);
    // Snow roof
    ctx.fillStyle = '#EEF4F9';
    ctx.beginPath();
    ctx.moveTo(w * 0.28, h * 0.6);
    ctx.lineTo(w * 0.5, h * 0.43);
    ctx.lineTo(w * 0.72, h * 0.6);
    ctx.closePath();
    ctx.fill();

    // Glowing amber windows
    const winGlow = ctx.createRadialGradient(w * 0.5, h * 0.69, 8, w * 0.5, h * 0.69, 120);
    winGlow.addColorStop(0, 'rgba(255, 184, 96, 0.55)');
    winGlow.addColorStop(1, 'rgba(255, 184, 96, 0)');
    ctx.fillStyle = winGlow;
    ctx.fillRect(w * 0.2, h * 0.45, w * 0.6, h * 0.45);

    ctx.fillStyle = '#FFD180';
    ctx.fillRect(w * 0.4, h * 0.64, 42, 46);
    ctx.fillRect(w * 0.53, h * 0.64, 42, 46);
  } else if (motif === 'vintage-stamp') {
    // Luxury gilded postage stamp frame
    const pad = 64;
    ctx.strokeStyle = '#E8C682';
    ctx.lineWidth = 3;
    ctx.strokeRect(pad, pad, w - pad * 2, h - pad * 2);
    ctx.strokeStyle = 'rgba(232, 198, 130, 0.38)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(pad + 14, pad + 14, w - (pad + 14) * 2, h - (pad + 14) * 2);

    // Stamp perforation circles
    ctx.fillStyle = '#071415';
    for (let px = pad; px <= w - pad; px += 28) {
      ctx.beginPath();
      ctx.arc(px, pad, 5, 0, Math.PI * 2);
      ctx.arc(px, h - pad, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    drawFourPointStar(ctx, w * 0.5, h * 0.42, 62, '#E8C682', 0.92);
    ctx.fillStyle = '#F2E5C6';
    ctx.font = '500 32px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('POSTE D’HIVER', w * 0.5, h * 0.69);
    ctx.fillStyle = 'rgba(232, 198, 130, 0.76)';
    ctx.font = '400 22px Georgia, serif';
    ctx.fillText('NOËL · 25 DECEMBRE', w * 0.5, h * 0.76);
  } else if (motif === 'candle-holly') {
    // Glowing ivory taper candle with warm halo & gold botanical arc
    const flameHalo = ctx.createRadialGradient(w * 0.5, h * 0.34, 6, w * 0.5, h * 0.34, 175);
    flameHalo.addColorStop(0, 'rgba(255, 224, 148, 0.82)');
    flameHalo.addColorStop(0.4, 'rgba(255, 170, 92, 0.25)');
    flameHalo.addColorStop(1, 'rgba(255, 170, 92, 0)');
    ctx.fillStyle = flameHalo;
    ctx.fillRect(0, 0, w, h);

    // Candle body
    ctx.fillStyle = '#EFE6D5';
    ctx.beginPath();
    ctx.roundRect(w * 0.44, h * 0.44, w * 0.12, h * 0.38, 10);
    ctx.fill();
    // Brass holder
    ctx.fillStyle = '#D9B46B';
    ctx.fillRect(w * 0.35, h * 0.81, w * 0.3, 18);
    // Flame teardrop
    ctx.fillStyle = '#FFE49E';
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.26);
    ctx.quadraticCurveTo(w * 0.55, h * 0.36, w * 0.5, h * 0.42);
    ctx.quadraticCurveTo(w * 0.45, h * 0.36, w * 0.5, h * 0.26);
    ctx.fill();
  } else if (motif === 'frost-moon') {
    // Luminous gold crescent moon reflected over dark emerald frost lake
    ctx.fillStyle = '#F5DFAA';
    ctx.beginPath();
    ctx.arc(w * 0.52, h * 0.36, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#081D1F';
    ctx.beginPath();
    ctx.arc(w * 0.57, h * 0.33, 82, 0, Math.PI * 2);
    ctx.fill();

    // Lake horizon + shimmering reflection
    ctx.fillStyle = '#06151C';
    ctx.fillRect(0, h * 0.66, w, h * 0.34);
    for (let i = 0; i < 14; i++) {
      const rw = 110 - i * 6;
      ctx.fillStyle = `rgba(232, 198, 130, ${0.42 - i * 0.025})`;
      ctx.fillRect(w * 0.5 - rw * 0.5 + Math.sin(i) * 8, h * 0.69 + i * 16, rw, 3.5);
    }
  } else if (motif === 'golden-chimes') {
    // Floating gilded winter bells surrounded by warm starlight (no hanging strings)
    [
      { bx: w * 0.34, by: h * 0.48, s: 0.86 },
      { bx: w * 0.52, by: h * 0.58, s: 1.08 },
      { bx: w * 0.68, by: h * 0.44, s: 0.78 }
    ].forEach((b) => {
      drawFourPointStar(ctx, b.bx, b.by - 58 * b.s, 14 * b.s, '#F6DDA2', 0.85);

      const grad = ctx.createLinearGradient(b.bx - 42, b.by, b.bx + 42, b.by);
      grad.addColorStop(0, '#9E7B3A');
      grad.addColorStop(0.5, '#F6DDA2');
      grad.addColorStop(1, '#8C6A2E');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(b.bx, b.by - 48 * b.s);
      ctx.quadraticCurveTo(b.bx + 42 * b.s, b.by - 20 * b.s, b.bx + 48 * b.s, b.by + 36 * b.s);
      ctx.lineTo(b.bx - 48 * b.s, b.by + 36 * b.s);
      ctx.quadraticCurveTo(b.bx - 42 * b.s, b.by - 20 * b.s, b.bx, b.by - 48 * b.s);
      ctx.fill();
    });
  } else if (motif === 'winter-poem') {
    // Haute editorial gold-framed winter poem card
    ctx.strokeStyle = 'rgba(138, 102, 48, 0.55)';
    ctx.lineWidth = 2;
    ctx.strokeRect(56, 56, w - 112, h - 112);
    drawFourPointStar(ctx, w * 0.5, h * 0.25, 28, '#B8893A', 0.92);
    ctx.fillStyle = '#3B2D22';
    ctx.textAlign = 'center';
    ctx.font = '400 34px Georgia, "Songti SC", serif';
    ctx.fillText('星尘落松枝', w * 0.5, h * 0.45);
    ctx.fillText('暖灯映初雪', w * 0.5, h * 0.55);
    ctx.fillStyle = 'rgba(130, 96, 46, 0.85)';
    ctx.font = 'italic 22px Georgia, serif';
    ctx.fillText('May winter hold you in gentle gold.', w * 0.5, h * 0.69);
  } else if (motif === 'snowglobe') {
    // Glass snowglobe silhouette on bronze base
    const cx = w * 0.5;
    const cy = h * 0.46;
    const r = 195;
    const globeBg = ctx.createRadialGradient(cx - 45, cy - 55, 18, cx, cy, r);
    globeBg.addColorStop(0, 'rgba(240, 248, 255, 0.24)');
    globeBg.addColorStop(0.65, 'rgba(15, 58, 48, 0.52)');
    globeBg.addColorStop(1, 'rgba(232, 198, 130, 0.22)');
    ctx.fillStyle = globeBg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 198, 130, 0.65)';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    // Mini tree inside globe
    ctx.fillStyle = '#0F4D3D';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 95);
    ctx.lineTo(cx + 68, cy + 70);
    ctx.lineTo(cx - 68, cy + 70);
    ctx.closePath();
    ctx.fill();
    drawFourPointStar(ctx, cx, cy - 102, 20, '#F5DAA0', 0.95);

    // Bronze pedestal
    ctx.fillStyle = '#33271E';
    ctx.beginPath();
    ctx.roundRect(cx - 120, cy + 165, 240, 72, 16);
    ctx.fill();
    ctx.strokeStyle = '#E8C682';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (motif === 'ornament-eve') {
    // Close-up luxury ruby & brushed-gold bauble floating in starlight
    drawFourPointStar(ctx, w * 0.5, h * 0.2, 26, '#F4DCA2', 0.92);

    // Gold cap
    ctx.fillStyle = '#E8C682';
    ctx.fillRect(w * 0.45, h * 0.28, w * 0.1, 32);

    const orbGrad = ctx.createRadialGradient(w * 0.43, h * 0.48, 14, w * 0.5, h * 0.55, 165);
    orbGrad.addColorStop(0, '#E85A71');
    orbGrad.addColorStop(0.45, '#9E1B32');
    orbGrad.addColorStop(1, '#3D0712');
    ctx.fillStyle = orbGrad;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.56, 155, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 198, 130, 0.55)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Equatorial gold band
    ctx.strokeStyle = '#F2D694';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.56, 152, 34, -0.15, 0, Math.PI);
    ctx.stroke();
  } else {
    // Aurora night over snow-dusted pines
    const aur = ctx.createLinearGradient(0, h * 0.12, w, h * 0.58);
    aur.addColorStop(0, 'rgba(22, 148, 114, 0)');
    aur.addColorStop(0.35, 'rgba(34, 178, 136, 0.42)');
    aur.addColorStop(0.65, 'rgba(232, 198, 130, 0.35)');
    aur.addColorStop(1, 'rgba(22, 148, 114, 0)');
    ctx.fillStyle = aur;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.46);
    ctx.bezierCurveTo(w * 0.28, h * 0.18, w * 0.68, h * 0.52, w, h * 0.22);
    ctx.lineTo(w, h * 0.56);
    ctx.bezierCurveTo(w * 0.65, h * 0.72, w * 0.3, h * 0.4, 0, h * 0.64);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#051514';
    for (let px = 40; px < w; px += 95) {
      const ph = 110 + ((px * 37) % 120);
      ctx.beginPath();
      ctx.moveTo(px, h - ph);
      ctx.lineTo(px + 56, h);
      ctx.lineTo(px - 56, h);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Fine inner editorial hairline
  ctx.strokeStyle = 'rgba(232, 198, 130, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.restore();
}

/**
 * Renders a complete museum-grade Polaroid card onto a canvas:
 * - Warm archival cotton-ivory border (kept below bloom luminance threshold)
 * - Either bespoke winter art OR user uploaded photo (center-cropped, zero distortion!)
 * - Handwritten-style caption & date at bottom margin
 */
export function renderPolaroidCardCanvas(targetCanvas, { image = null, motif = 'starlit-pine', seed = 0, caption = '', date = '' }) {
  const width = 768;
  const height = 940;
  if (targetCanvas.width !== width || targetCanvas.height !== height) {
    targetCanvas.width = width;
    targetCanvas.height = height;
  }

  const ctx = targetCanvas.getContext('2d');

  // Museum ivory card stock with gentle parchment warmth
  const paperGrad = ctx.createLinearGradient(0, 0, width, height);
  paperGrad.addColorStop(0, '#EFE9DD');
  paperGrad.addColorStop(1, '#E2D8C7');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle champagne-gold hairline frame around card perimeter
  ctx.strokeStyle = 'rgba(176, 141, 78, 0.42)';
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, width - 28, height - 28);

  // Photo aperture rect (square-ish classic Polaroid ratio)
  const padX = 48;
  const padTop = 50;
  const artW = width - padX * 2;
  const artH = 682;

  if (image) {
    // Exact center-crop ("object-fit: cover") so portrait, landscape, and square never stretch
    const imgW = image.naturalWidth || image.width;
    const imgH = image.naturalHeight || image.height;
    const imgRatio = imgW / Math.max(1, imgH);
    const boxRatio = artW / artH;

    let sx = 0;
    let sy = 0;
    let sw = imgW;
    let sh = imgH;

    if (imgRatio > boxRatio) {
      // Landscape wider than aperture -> crop sides symmetrically
      sw = imgH * boxRatio;
      sx = (imgW - sw) * 0.5;
    } else {
      // Portrait taller than aperture -> crop top/bottom symmetrically
      sh = imgW / boxRatio;
      sy = (imgH - sh) * 0.5;
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(padX, padTop, artW, artH);
    ctx.clip();
    ctx.drawImage(image, sx, sy, sw, sh, padX, padTop, artW, artH);
    ctx.restore();
  } else {
    paintWinterMotif(ctx, padX, padTop, artW, artH, motif, seed);
  }

  // Crisp recessed border around image aperture
  ctx.strokeStyle = 'rgba(130, 102, 56, 0.34)';
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, padTop, artW, artH);

  // Handwritten-style serif/italic caption on lower margin
  ctx.textAlign = 'center';
  ctx.fillStyle = '#362D24';
  ctx.font = 'italic 400 32px Georgia, "Palatino Linotype", "Songti SC", "STSong", serif';
  ctx.fillText(caption || '冬日星尘记忆', width * 0.5, padTop + artH + 86, width - 96);

  // Subtle gilded date stamp underneath
  ctx.fillStyle = '#8F7346';
  ctx.font = '500 21px Georgia, serif';
  ctx.fillText(date || '2026.12.25', width * 0.5, padTop + artH + 132, width - 120);

  return targetCanvas;
}
