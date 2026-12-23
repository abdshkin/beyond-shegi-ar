import * as THREE from 'three';
import { APP, POSTER, SCENE } from '../app/config';

const BOARD_W = 1024;
const BOARD_H = Math.round((BOARD_W * 420) / 297); // 1448

function drawSpacedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  spacing: number,
): void {
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + spacing * Math.max(0, chars.length - 1);
  let x = centerX - total / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i += 1) {
    ctx.fillText(chars[i] ?? '', x, y);
    x += (widths[i] ?? 0) + spacing;
  }
}

async function useExistingPoster(): Promise<boolean> {
  const url = POSTER.fallbackBoardTexture;
  if (!url) return false;
  try {
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    return response.ok;
  } catch {
    return false;
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Не удалось загрузить изображение плаката'));
    image.src = url;
  });
}

/**
 * Фон-подложка для fallback-режима (просмотр без камеры).
 * Если POSTER.fallbackBoardTexture указывает на существующий poster.png —
 * используется он (обрезка по A3). Иначе рисуется процедурный макет-заглушка
 * (PLACEHOLDER: не является финальным плакатом и не содержит настоящего QR).
 */
export async function createPosterBoardTexture(renderer: THREE.WebGLRenderer): Promise<THREE.CanvasTexture> {
  const canvas = document.createElement('canvas');
  canvas.width = BOARD_W;
  canvas.height = BOARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D недоступен для фона fallback-режима');

  let usedRealPoster = false;
  const posterUrl = POSTER.fallbackBoardTexture;
  if (posterUrl && (await useExistingPoster())) {
    try {
      const image = await loadImage(posterUrl);
      const scale = Math.max(BOARD_W / image.width, BOARD_H / image.height);
      const w = image.width * scale;
      const h = image.height * scale;
      ctx.drawImage(image, (BOARD_W - w) / 2, (BOARD_H - h) / 2, w, h);
      usedRealPoster = true;
    } catch {
      usedRealPoster = false;
    }
  }

  if (!usedRealPoster) {
    try {
      await Promise.all([
        document.fonts.load('900 120px Montserrat'),
        document.fonts.load('700 60px Montserrat'),
        document.fonts.load('600 28px Inter'),
        document.fonts.load('500 22px Inter'),
      ]);
    } catch {
      // Если шрифты ещё не готовы — рисуем системным фолбэком.
    }

    // Фон.
    ctx.fillStyle = '#07070a';
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);
    const centerX = BOARD_W / 2;
    const portalY = Math.round(((POSTER.height / 2 - SCENE.portalCenter.y) / POSTER.height) * BOARD_H);

    const warm = ctx.createRadialGradient(centerX, portalY, 40, centerX, portalY, 760);
    warm.addColorStop(0, 'rgba(217, 164, 65, 0.24)');
    warm.addColorStop(0.45, 'rgba(217, 164, 65, 0.08)');
    warm.addColorStop(1, 'rgba(7, 7, 10, 0)');
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);

    const cool = ctx.createRadialGradient(centerX, BOARD_H + 60, 20, centerX, BOARD_H + 60, 700);
    cool.addColorStop(0, 'rgba(111, 183, 255, 0.18)');
    cool.addColorStop(1, 'rgba(111, 183, 255, 0)');
    ctx.fillStyle = cool;
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);

    // Едва заметная сетка.
    ctx.strokeStyle = 'rgba(244, 241, 234, 0.035)';
    ctx.lineWidth = 1;
    for (let x = 64; x < BOARD_W; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, BOARD_H);
      ctx.stroke();
    }
    for (let y = 64; y < BOARD_H; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(BOARD_W, y + 0.5);
      ctx.stroke();
    }

    // Тонкая золотая рамка.
    ctx.strokeStyle = 'rgba(217, 164, 65, 0.34)';
    ctx.lineWidth = 2;
    ctx.strokeRect(44, 44, BOARD_W - 88, BOARD_H - 88);

    // Верхняя строка.
    ctx.fillStyle = 'rgba(244, 241, 234, 0.72)';
    ctx.font = '600 22px Inter, "Segoe UI", sans-serif';
    ctx.textBaseline = 'alphabetic';
    drawSpacedText(ctx, 'DIGITAL KAZAKHSTAN 2026', centerX, 104, 5);
    ctx.strokeStyle = 'rgba(217, 164, 65, 0.55)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(250, 138);
    ctx.lineTo(centerX - 26, 138);
    ctx.moveTo(centerX + 26, 138);
    ctx.lineTo(BOARD_W - 250, 138);
    ctx.stroke();
    ctx.save();
    ctx.translate(centerX, 138);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#ffc86b';
    ctx.fillRect(-6, -6, 12, 12);
    ctx.restore();

    // Печатный «погашенный» портал (кольцо и лучи под 3D-орнаментом).
    const outer = SCENE.portalRadius * BOARD_W;
    const mid = ((SCENE.portalRadius + SCENE.portalInnerRadius) / 2 + 0.02) * BOARD_W;
    const inner = SCENE.portalInnerRadius * BOARD_W;
    const disc = ctx.createRadialGradient(centerX, portalY - 40, 10, centerX, portalY, inner);
    disc.addColorStop(0, '#101321');
    disc.addColorStop(0.7, '#0a0c15');
    disc.addColorStop(1, '#07070a');
    ctx.fillStyle = disc;
    ctx.beginPath();
    ctx.arc(centerX, portalY, inner, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(217, 164, 65, 0.36)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(centerX, portalY, outer, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(centerX, portalY, mid, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 200, 107, 0.5)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(centerX, portalY, inner, 0, Math.PI * 2);
    ctx.stroke();

    ctx.setLineDash([10, 12]);
    ctx.strokeStyle = 'rgba(217, 164, 65, 0.3)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(centerX, portalY, outer + 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Лучи между внутренним и внешним кольцом.
    ctx.strokeStyle = 'rgba(217, 164, 65, 0.28)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + Math.PI / 12;
      ctx.beginPath();
      ctx.moveTo(centerX + Math.cos(a) * (inner + 22), portalY + Math.sin(a) * (inner + 22));
      ctx.lineTo(centerX + Math.cos(a) * (outer - 6), portalY + Math.sin(a) * (outer - 6));
      ctx.stroke();
    }

    // Внутри — едва заметный «рассвет» как обещание портала.
    const dawn = ctx.createLinearGradient(0, portalY - inner, 0, portalY + inner);
    dawn.addColorStop(0, 'rgba(111, 183, 255, 0.06)');
    dawn.addColorStop(0.62, 'rgba(255, 200, 107, 0.14)');
    dawn.addColorStop(1, 'rgba(217, 164, 65, 0.05)');
    ctx.fillStyle = dawn;
    ctx.beginPath();
    ctx.arc(centerX, portalY, inner - 4, 0, Math.PI * 2);
    ctx.fill();

    // Заголовок (компактный блок, чтобы не спорить с 3D-разделителем).
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f4f1ea';
    ctx.font = '900 66px Montserrat, "Segoe UI", sans-serif';
    drawSpacedText(ctx, 'BEYOND:', centerX, 1224, 5);

    const gold = ctx.createLinearGradient(0, 1238, 0, 1338);
    gold.addColorStop(0, '#ffe7b0');
    gold.addColorStop(0.35, '#ffc86b');
    gold.addColorStop(0.72, '#d9a441');
    gold.addColorStop(1, '#a06d22');
    ctx.fillStyle = gold;
    ctx.font = '900 132px Montserrat, "Segoe UI", sans-serif';
    drawSpacedText(ctx, 'ШЕГІ', centerX, 1332, 12);

    ctx.fillStyle = '#f4f1ea';
    ctx.font = '600 24px Montserrat, "Segoe UI", sans-serif';
    ctx.fillText(APP.sloganKz, centerX, 1370);
    ctx.fillStyle = 'rgba(244, 241, 234, 0.62)';
    ctx.font = '500 18px Inter, "Segoe UI", sans-serif';
    ctx.fillText(APP.sloganRu, centerX, 1396);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  texture.needsUpdate = true;
  return texture;
}
