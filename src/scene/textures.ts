/**
 * @file textures.ts
 * @author Ruaidhrí Maxwell
 *
 * First coding project note:
 * Drawing textures onto a hidden HTML5 <canvas> and wrapping it onto a Three.js mesh
 * saves loading external PNGs. To stay completely clear of class trademarks and third-party
 * warning-sign copyrights, I designed our own original wind-chevron racing badge + sail area numerals!
 */

import * as THREE from 'three';
import { DinghyRigClass } from '../sim/dinghyTypes';

/**
 * Generates an original woven Dacron sail CanvasTexture with radial/cross-cut panel seams,
 * black camber draft stripes, clear window strip, a trademark-safe racing wind-chevron badge,
 * actual sail area numerals (4.70 m², 5.76 m², 7.06 m²), and sail number.
 */
export function createSailTexture(
  rigClass: DinghyRigClass,
  maxAnisotropy: number,
  sailNumber = '224109',
  accentOverride?: string,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  // Crisp off-white woven Dacron sailcloth base
  ctx.fillStyle = '#f5f6f3';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle woven ripstop Dacron grain
  ctx.strokeStyle = 'rgba(180, 190, 200, 0.22)';
  ctx.lineWidth = 1;
  for (let y = 0; y < canvas.height; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvas.width, y);
    ctx.stroke();
  }

  // Horizontal / radial panel seams
  ctx.strokeStyle = 'rgba(110, 128, 145, 0.35)';
  ctx.lineWidth = 2;
  const seamYs = [140, 280, 430, 580, 720, 860];
  for (const sy of seamYs) {
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(canvas.width, sy + (rigClass === 'RIG576' ? -18 : 6));
    ctx.stroke();
  }

  // Translucent Mylar viewing window band near lower-middle luff
  ctx.fillStyle = 'rgba(195, 224, 240, 0.42)';
  ctx.fillRect(145, 610, 310, 115);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 5;
  ctx.strokeRect(145, 610, 310, 115);

  // 3 Black camber draft stripes (essential visual aid for reading outhaul/downhaul/vang sail shape!)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(10, 265, 492, 10);
  ctx.fillRect(10, 495, 492, 11);
  ctx.fillRect(10, 760, 492, 10);

  // Corner reinforcement patches
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.arc(canvas.width, canvas.height, 95, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, canvas.height, 105, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(canvas.width, 0, 110, 0, Math.PI * 2);
  ctx.fill();

  const accentColor =
    accentOverride ??
      (rigClass === 'RIG470' ? '#0284c7' : rigClass === 'RIG576' ? '#d97706' : rigClass === 'RIG810' ? '#9333ea' : '#dc2626');

  // Original Single-Handed Racing Dinghy Sim Nautical Pennant & Compass Ring Emblem (100% trademark-safe)
  const cx = 315;
  const cy = 342;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = '#0f2942';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(0, 0, 52, 0, Math.PI * 2);
  ctx.stroke();

  // Stylized swept racing sail wing + horizon wave inside the ring
  ctx.fillStyle = accentColor;
  ctx.beginPath();
  ctx.moveTo(-16, 26);
  ctx.lineTo(-16, -34);
  ctx.quadraticCurveTo(22, -10, 30, 22);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0f2942';
  ctx.beginPath();
  ctx.moveTo(-28, 26);
  ctx.lineTo(-22, -16);
  ctx.lineTo(-22, 26);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#0284c7';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-34, 33);
  ctx.quadraticCurveTo(0, 42, 34, 31);
  ctx.stroke();
  ctx.restore();

  // Exact Sail Area Label + Sail Number (crisp left-to-right!)
  const rigAreaText = rigClass === 'RIG470' ? '4.70 m²' : rigClass === 'RIG576' ? '5.76 m²' : rigClass === 'RIG810' ? '8.10 m²' : '7.06 m²';

  ctx.fillStyle = accentColor;
  ctx.font = '700 84px "Barlow Condensed", sans-serif';
  ctx.fillText(rigAreaText, 178, 466);

  ctx.fillStyle = '#0f172a';
  ctx.font = '700 72px "Barlow Condensed", sans-serif';
  ctx.fillText(sailNumber, 184, 576);

  // Colored corner trim badge at foot
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, canvas.height - 28, canvas.width, 28);

  // Luff sleeve dark reinforced strip on the right edge (u=0 -> uv.x=1)
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(canvas.width - 24, 0, 24, canvas.height);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a light dove-grey fiberglass hull & deck texture with subtle molded non-skid
 * cockpit grip pattern and a refined slate-navy centerline stripe.
 */
export function createDeckTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  // Light dove-grey racing dinghy gelcoat
  ctx.fillStyle = '#bcc4cc';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle non-skid diamond deck stipple
  ctx.fillStyle = 'rgba(100, 112, 126, 0.25)';
  for (let y = 16; y < 496; y += 10) {
    for (let x = 16; x < 496; x += 10) {
      ctx.fillRect(x, y, 3, 3);
    }
  }

  // Refined dark slate-navy bow/centerline sheer stripe
  ctx.fillStyle = '#25374a';
  ctx.fillRect(251, 0, 10, 512);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Generates a tileable grayscale bump texture for ocean micro-ripples & sun specular glints.
 */
export function createWaterBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const h =
        Math.sin(u * 3 + v * 2) * 0.25 +
        Math.cos(u * 5 - v * 4) * 0.2 +
        Math.sin(u * 8 + v * 7) * 0.15 +
        Math.cos(u * 13 - v * 11) * 0.1;
      const val = Math.max(0, Math.min(255, Math.floor((h * 0.5 + 0.5) * 255)));
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(36, 36);
  texture.anisotropy = maxAnisotropy;
  texture.needsUpdate = true;
  return texture;
}
