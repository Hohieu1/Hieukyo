// Người tiền sử 3D: khuôn mặt, cơ thể, tóc, trang phục theo thời kỳ, dụng cụ cầm tay và hoạt ảnh thủ tục.
import * as THREE from 'three';
import { mergeParts, P } from './geo.js';
import { mulberry32 } from './noise.js';
import { HUMANS, HumanRig, hasModel, modelHeight, bodyClipFor, faceClipFor, clipSpeed, isSpearTool } from './humans.js';

const SKINS = ['#e0ac7e', '#c98e5f', '#a8714a', '#8a5a3a', '#d9a273', '#b57d52'];
const HAIRS = ['#2a1b12', '#3b2416', '#1a1410', '#5a3a1e', '#7a4f26', '#2e2622'];
const ERA_CLOTH = [
  ['#7b5a3a', '#6d4c30', '#8a6440'],          // nguyên thuỷ: da thú thô
  ['#9a7448', '#82603b', '#a8835a'],          // đồ đá: áo da thú
  ['#b5552f', '#3f7f7a', '#c49a3a'],          // đồ đồng: vải nhuộm
  ['#5a4636', '#3d4a5a', '#6a3a32'],          // đồ sắt: áo da thuộc + giáp
];

export const sharedCharMat = new THREE.MeshLambertMaterial({ vertexColors: true });

// Tạo ngoại hình ngẫu nhiên ổn định từ seed
export function randomLook(seed, female) {
  const R = mulberry32(seed);
  return {
    seed, female,
    skin: SKINS[Math.floor(R() * SKINS.length)],
    hair: HAIRS[Math.floor(R() * HAIRS.length)],
    cloth: Math.floor(R() * 3),
    height: female ? 0.93 + R() * 0.07 : 0.98 + R() * 0.09,
    bulk: 0.92 + R() * 0.18,
    beard: !female && R() < 0.7,
    hairStyle: Math.floor(R() * 3),
    paint: R() < 0.5,
  };
}

function dark(hex, k) { const c = new THREE.Color(hex); c.multiplyScalar(k); return '#' + c.getHexString(); }

// Các phần cơ thể theo "xương" để mỗi người chỉ có ~11 lần vẽ
function buildParts(look, era, outfitOverride) {
  const S = look.skin, H = look.hair, B = look.bulk;
  const clothSet = outfitOverride || ERA_CLOTH[era];
  const C = clothSet[look.cloth % clothSet.length], C2 = dark(C, 0.75);
  const f = look.female;
  const parts = { torso: [], head: [], uarmL: [], larmL: [], uarmR: [], larmR: [], thighL: [], shinL: [], thighR: [], shinR: [] };

  // ---- Thân ----
  parts.torso.push(P.capsule(0.17 * B, 0.28, S, [0, 0.27, 0], 0.06, [1.05, 1, 0.78]));
  parts.torso.push(P.cyl(0.07, 0.08, 0.12, 8, S, [0, 0.55, 0], 0.05));       // cổ
  parts.torso.push(P.sphere(0.155 * B, 10, S, [0, 0.02, 0], 0.06, [1.05, 0.7, 0.8])); // hông
  if (f) parts.torso.push(P.sphere(0.07, 8, S, [0.075, 0.36, 0.1], 0.05), P.sphere(0.07, 8, S, [-0.075, 0.36, 0.1], 0.05));
  // Trang phục
  if (era === 0) {
    parts.torso.push(P.cyl(0.2 * B, 0.23 * B, 0.2, 9, C, [0, -0.02, 0], 0.25, [0, 0, 0], [1, 1, 0.8]));
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2; parts.torso.push(P.cone(0.05, 0.12, 4, C2, [Math.cos(a) * 0.19, -0.16, Math.sin(a) * 0.15], 0.2, [Math.PI, 0, 0])); }
    if (f) parts.torso.push(P.cyl(0.17, 0.17, 0.12, 9, C, [0, 0.36, 0.01], 0.25, [0, 0, 0], [1.08, 1, 0.9]));
  } else if (era === 1) {
    parts.torso.push(P.cyl(0.19 * B, 0.24 * B, 0.62, 9, C, [0, 0.2, 0], 0.28, [0, 0, 0], [1, 1, 0.8]));
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; parts.torso.push(P.cone(0.055, 0.14, 4, C2, [Math.cos(a) * 0.22, -0.16, Math.sin(a) * 0.17], 0.2, [Math.PI, 0, 0])); }
    parts.torso.push(P.box(0.08, 0.5, 0.36, C2, [0.08, 0.38, 0], 0.2, [0, 0, 0.6]));   // dây đeo vai
    parts.torso.push(P.sphere(0.035, 5, '#e8e0cc', [0.02, 0.5, 0.14], 0.1));           // vòng răng thú
    parts.torso.push(P.sphere(0.03, 5, '#e8e0cc', [-0.06, 0.5, 0.13], 0.1));
  } else if (era === 2) {
    parts.torso.push(P.cyl(0.185 * B, 0.25 * B, 0.7, 10, C, [0, 0.16, 0], 0.08, [0, 0, 0], [1, 1, 0.8]));
    parts.torso.push(P.cyl(0.2 * B, 0.2 * B, 0.06, 10, '#5a3a20', [0, 0.02, 0], 0.05, [0, 0, 0], [1, 1, 0.82])); // thắt lưng
    parts.torso.push(P.torus(0.1, 0.018, '#c8913a', [0, 0.56, 0.02], 0.05, [Math.PI / 2 - 0.25, 0, 0]));          // vòng cổ đồng
    parts.torso.push(P.box(0.32, 0.05, 0.01, dark(C, 1.3), [0, 0.3, 0.155], 0.05));                               // hoa văn
  } else {
    parts.torso.push(P.cyl(0.19 * B, 0.25 * B, 0.74, 10, C, [0, 0.15, 0], 0.08, [0, 0, 0], [1, 1, 0.82]));
    parts.torso.push(P.box(0.34 * B, 0.36, 0.3 * B, '#6e7175', [0, 0.32, 0], 0.08));                              // giáp sắt
    parts.torso.push(P.cyl(0.205 * B, 0.205 * B, 0.07, 10, '#3a2a1e', [0, 0.02, 0], 0.05, [0, 0, 0], [1, 1, 0.82]));
    parts.torso.push(P.box(0.06, 0.06, 0.02, '#b0b4b8', [0, 0.02, 0.17], 0.05));
    parts.torso.push(P.box(0.5, 0.06, 0.25, dark(C, 0.6), [0, 0.53, -0.05], 0.1));                                 // áo choàng vai
  }
  if (look.paint && era < 2) parts.torso.push(P.box(0.2, 0.025, 0.01, '#b8402a', [0, 0.47, 0.13], 0.05));

  // ---- Đầu & khuôn mặt (gốc tại cổ) ----
  const hd = parts.head;
  hd.push(P.sphere(0.13, 12, S, [0, 0.15, 0], 0.04, [0.95, 1.12, 1.0]));
  hd.push(P.sphere(0.09, 8, S, [0, 0.06, 0.04], 0.04, [1.0, 0.8, 0.9]));               // hàm
  hd.push(P.box(0.2, 0.035, 0.05, dark(S, 0.85), [0, 0.2, 0.105], 0.04));               // gờ mày (đặc trưng người tiền sử)
  hd.push(P.box(0.06, 0.018, 0.02, H, [0.045, 0.218, 0.128], 0.05, [0, 0, -0.15]));      // lông mày
  hd.push(P.box(0.06, 0.018, 0.02, H, [-0.045, 0.218, 0.128], 0.05, [0, 0, 0.15]));
  for (const sx of [1, -1]) {
    hd.push(P.sphere(0.026, 8, '#f4efe6', [0.045 * sx, 0.175, 0.112], 0, [1, 0.8, 0.6]));  // lòng trắng mắt
    hd.push(P.sphere(0.014, 6, '#2a1a10', [0.045 * sx, 0.175, 0.128], 0));                 // con ngươi
    hd.push(P.sphere(0.03, 6, S, [0.128 * sx, 0.15, 0], 0.05, [0.5, 1, 0.8]));             // tai
  }
  hd.push(P.cone(0.032, 0.07, 6, dark(S, 0.95), [0, 0.13, 0.135], 0.04, [Math.PI / 2 - 0.3, 0, 0], [1.3, 1, 1])); // mũi
  hd.push(P.box(0.06, 0.012, 0.02, '#7a3b2e', [0, 0.085, 0.12], 0.03));                  // miệng
  // Tóc
  const st = look.hairStyle;
  hd.push(P.sphere(0.14, 10, H, [0, 0.2, -0.015], 0.2, [1.0, 0.85, 1.05]));
  for (let i = 0; i < 6; i++) {
    const a = -1.2 + i * 0.48;
    hd.push(P.cone(0.05, 0.12, 4, H, [Math.sin(a) * 0.11, 0.25, Math.cos(a) * 0.06 + 0.06], 0.2, [-0.9, a, 0]));
  }
  if (f || st === 2) {
    hd.push(P.box(0.24, 0.34, 0.08, H, [0, 0.0, -0.11], 0.2, [0.12, 0, 0]));
    if (f && era >= 2) hd.push(P.sphere(0.03, 6, '#d8b04a', [0.1, 0.22, 0.05], 0.05)); // trâm
  } else if (st === 1) {
    hd.push(P.box(0.22, 0.16, 0.08, H, [0, 0.11, -0.12], 0.2));
  }
  if (look.beard) {
    hd.push(P.sphere(0.085, 8, H, [0, 0.035, 0.07], 0.2, [1.15, 1.1, 0.75]));
    hd.push(P.cone(0.06, 0.1, 5, H, [0, -0.04, 0.08], 0.2, [Math.PI, 0, 0]));
    hd.push(P.box(0.07, 0.012, 0.022, '#7a3b2e', [0, 0.085, 0.13], 0.03));
  }
  if (look.paint && !look.war) hd.push(P.box(0.06, 0.012, 0.01, '#c0402a', [0.06, 0.14, 0.12], 0.05, [0, 0, 0.5]), P.box(0.06, 0.012, 0.01, '#c0402a', [-0.06, 0.14, 0.12], 0.05, [0, 0, -0.5]));
  if (look.war) {
    // chiến binh bộ lạc ăn thịt người: mặt vẽ sọ trắng, hốc mắt đen, sừng xương, vòng xương trên ngực
    const W = look.war;
    hd.push(P.box(0.2, 0.06, 0.02, W, [0, 0.19, 0.125], 0.05), P.box(0.05, 0.12, 0.02, W, [0, 0.12, 0.135], 0.05));
    hd.push(P.sphere(0.035, 6, '#0a0606', [0.045, 0.172, 0.13], 0), P.sphere(0.035, 6, '#0a0606', [-0.045, 0.172, 0.13], 0));
    hd.push(P.box(0.1, 0.018, 0.02, '#e8e0cc', [0, 0.08, 0.125], 0));
    hd.push(P.cone(0.03, 0.22, 5, '#e8e0cc', [0.11, 0.34, 0], 0.05, [0, 0, -0.5]), P.cone(0.03, 0.22, 5, '#e8e0cc', [-0.11, 0.34, 0], 0.05, [0, 0, 0.5]));
    for (let i = 0; i < 5; i++) parts.torso.push(P.cone(0.02, 0.09, 4, '#ece4d0', [(i - 2) * 0.06, 0.44 - Math.abs(i - 2) * 0.02, 0.15], 0.05, [Math.PI, 0, 0]));
    parts.torso.push(P.box(0.26, 0.03, 0.01, W, [0, 0.3, 0.16], 0.05), P.box(0.26, 0.03, 0.01, W, [0, 0.2, 0.165], 0.05));
  }
  if (era === 3 && !f) hd.push(P.cyl(0.145, 0.15, 0.08, 10, '#7d8085', [0, 0.25, 0], 0.08));         // mũ sắt
  if (era === 1 && st === 0) hd.push(P.cyl(0.142, 0.142, 0.03, 10, '#c9b38a', [0, 0.22, 0], 0.1));   // băng đầu

  // ---- Tay ----
  const sleeve = era >= 2;
  for (const [ua, la, sx] of [[parts.uarmL, parts.larmL, 1], [parts.uarmR, parts.larmR, -1]]) {
    ua.push(P.capsule(0.05 * B, 0.2, sleeve ? C : S, [0, -0.13, 0], 0.05));
    if (era === 1 && sx === 1) ua.push(P.cyl(0.065, 0.06, 0.14, 7, C, [0, -0.04, 0], 0.25));
    if (era === 3) ua.push(P.sphere(0.075, 7, '#6e7175', [0, -0.02, 0], 0.08, [1, 0.7, 1]));
    la.push(P.capsule(0.043, 0.19, S, [0, -0.12, 0], 0.05));
    la.push(P.sphere(0.045, 7, S, [0, -0.27, 0.01], 0.05, [0.9, 1.1, 0.7]));   // bàn tay
    if (era >= 2) la.push(P.torus(0.048, 0.012, era === 2 ? '#c8913a' : '#8a8d92', [0, -0.19, 0], 0.05, [Math.PI / 2, 0, 0])); // vòng tay
  }
  // ---- Chân ----
  for (const [th, sh] of [[parts.thighL, parts.shinL], [parts.thighR, parts.shinR]]) {
    th.push(P.capsule(0.07 * B, 0.26, era >= 1 && f ? C : S, [0, -0.2, 0], 0.05));
    sh.push(P.capsule(0.055, 0.26, S, [0, -0.2, 0], 0.05));
    if (era >= 1) sh.push(P.cyl(0.065, 0.06, 0.2, 7, era === 3 ? '#3a2a1e' : C2, [0, -0.3, 0], 0.25)); // quấn chân / ủng
    sh.push(P.box(0.09, 0.06, 0.2, era === 0 ? S : '#5a3e28', [0, -0.42, 0.04], 0.08));                // bàn chân / dép
  }
  return parts;
}

// Dụng cụ cầm tay
const TOOL_CACHE = {};
export function toolGeometry(kind, era) {
  const key = kind + era;
  if (TOOL_CACHE[key]) return TOOL_CACHE[key];
  const head = ['#7d776e', '#6b6560', '#c8913a', '#9aa0a6'][era];
  let parts;
  switch (kind) {
    case 'axe': parts = [P.cyl(0.02, 0.025, 0.65, 5, '#6b4a2f', [0, 0.25, 0], 0.1), P.box(0.05, 0.14, 0.16, head, [0, 0.52, 0.07], 0.15)]; break;
    case 'pick': parts = [P.cyl(0.02, 0.025, 0.65, 5, '#6b4a2f', [0, 0.25, 0], 0.1), P.cone(0.04, 0.34, 5, head, [0, 0.55, 0.05], 0.15, [Math.PI / 2, 0, 0])]; break;
    case 'spear': parts = [P.cyl(0.015, 0.02, 1.6, 5, '#6b4a2f', [0, 0.45, 0], 0.1), P.cone(0.04, 0.18, 4, head, [0, 1.3, 0], 0.15)]; break;
    case 'hammer': parts = [P.cyl(0.02, 0.025, 0.45, 5, '#6b4a2f', [0, 0.15, 0], 0.1), P.box(0.09, 0.09, 0.18, head, [0, 0.38, 0], 0.15)]; break;
    case 'basket': parts = [P.cyl(0.13, 0.09, 0.16, 8, '#a8864f', [0, -0.08, 0.06], 0.2), P.sphere(0.05, 5, '#c42a4a', [0, 0.0, 0.06], 0.1)]; break;
    case 'jug': parts = [P.sphere(0.11, 8, '#a0583a', [0, -0.07, 0.06], 0.1), P.cyl(0.04, 0.05, 0.08, 6, '#a0583a', [0, 0.05, 0.06], 0.1)]; break;
    case 'hoe': parts = [P.cyl(0.02, 0.025, 0.9, 5, '#6b4a2f', [0, 0.3, 0], 0.1), P.box(0.14, 0.04, 0.18, head, [0, 0.74, 0.08], 0.15, [0.4, 0, 0])]; break;
    // vũ khí của bộ lạc theo cấp rèn
    case 'w0': parts = [P.cyl(0.025, 0.03, 0.7, 5, '#6b4a2f', [0, 0.25, 0], 0.1), P.ico(0.09, 0, '#5a3e26', [0, 0.62, 0], 0.2, [1, 1.4, 1])]; break;
    case 'w1': parts = [P.cyl(0.015, 0.02, 1.6, 5, '#6b4a2f', [0, 0.45, 0], 0.1), P.cone(0.05, 0.24, 4, '#2e3038', [0, 1.36, 0], 0.15), P.cyl(0.025, 0.025, 0.08, 5, '#b08a5e', [0, 1.22, 0], 0.1)]; break;
    case 'w2': parts = [P.cyl(0.022, 0.028, 0.8, 5, '#6b4a2f', [0, 0.3, 0], 0.1), P.box(0.06, 0.24, 0.26, '#7d776e', [0, 0.62, 0.1], 0.15), P.cyl(0.035, 0.035, 0.12, 5, '#b08a5e', [0, 0.62, 0], 0.1)]; break;
    case 'w3': parts = [P.cyl(0.016, 0.02, 1.7, 5, '#5a3e26', [0, 0.5, 0], 0.1), P.cone(0.05, 0.3, 4, '#c8913a', [0, 1.5, 0], 0.08), P.box(0.16, 0.03, 0.03, '#c8913a', [0, 1.33, 0], 0.05)]; break;
    case 'w4': parts = [P.cyl(0.02, 0.022, 0.18, 5, '#4a2e1a', [0, 0.02, 0], 0.1), P.box(0.2, 0.035, 0.05, '#c8913a', [0, 0.13, 0], 0.05), P.box(0.06, 0.6, 0.015, '#d8a048', [0, 0.45, 0], 0.05), P.cone(0.03, 0.08, 4, '#d8a048', [0, 0.79, 0], 0.05)]; break;
    case 'w5': parts = [P.cyl(0.02, 0.022, 0.22, 5, '#2a1e16', [0, 0.02, 0], 0.1), P.box(0.24, 0.04, 0.05, '#6e7175', [0, 0.15, 0], 0.05), P.box(0.065, 0.85, 0.015, '#c8ccd2', [0, 0.6, 0], 0.03), P.cone(0.033, 0.1, 4, '#c8ccd2', [0, 1.07, 0], 0.03)]; break;
    case 'w6': parts = [P.cyl(0.018, 0.022, 1.8, 6, '#3a2a1e', [0, 0.5, 0], 0.05), P.cone(0.06, 0.36, 4, '#ffd34a', [0, 1.58, 0], 0.04), P.torus(0.04, 0.012, '#ffd34a', [0, 1.38, 0], 0.03, [Math.PI / 2, 0, 0]), P.sphere(0.035, 6, '#8ad8ff', [0, 1.42, 0], 0)]; break;
    case 'bone': parts = [P.cyl(0.03, 0.035, 0.7, 5, '#e8e0cc', [0, 0.25, 0], 0.1), P.sphere(0.1, 7, '#ece4d0', [0, 0.65, 0], 0.08, [1.1, 1.3, 1]), P.cone(0.025, 0.1, 4, '#ece4d0', [0.08, 0.68, 0], 0.05, [0, 0, -1.2]), P.cone(0.025, 0.1, 4, '#ece4d0', [-0.08, 0.68, 0], 0.05, [0, 0, 1.2])]; break;
    case 'torch': parts = [P.cyl(0.02, 0.025, 0.5, 5, '#6b4a2f', [0, 0.2, 0], 0.1), P.cone(0.05, 0.16, 5, '#ffb43a', [0, 0.5, 0], 0.1)]; break;
    default: parts = [P.box(0.01, 0.01, 0.01, '#000', [0, 0, 0], 0)];
  }
  TOOL_CACHE[key] = mergeParts(parts);
  return TOOL_CACHE[key];
}
// khiên đeo tay trái theo cấp giáp
const SHIELDS = {};
export function shieldGeometry(tier) {
  if (SHIELDS[tier]) return SHIELDS[tier];
  const face = ['#8a6440', '#8a6440', '#8a6440', '#c8913a', '#9aa0a6', '#e8c040'][tier], rim = ['#5a3e26', '#5a3e26', '#6b4a2f', '#a87028', '#6e7175', '#ffd34a'][tier];
  const parts = [P.cyl(0.24, 0.24, 0.04, 12, face, [0, 0, 0], 0.15, [Math.PI / 2, 0, 0]), P.torus(0.24, 0.025, rim, [0, 0, 0.0], 0.05), P.sphere(0.06, 6, rim, [0, 0, 0.03], 0.05, [1, 1, 0.5])];
  if (tier === 2) parts.push(P.box(0.4, 0.04, 0.02, '#b08a5e', [0, 0, 0.025], 0.1));
  return (SHIELDS[tier] = mergeParts(parts));
}
const CARRY = {};
export function carryGeometry(kind) {
  if (CARRY[kind]) return CARRY[kind];
  let parts;
  switch (kind) {
    case 'wood': parts = [P.cyl(0.07, 0.07, 0.7, 6, '#7a5636', [0, 0, -0.06], 0.15, [0, 0, Math.PI / 2]), P.cyl(0.06, 0.06, 0.65, 6, '#6b4a2f', [0, 0.1, 0.06], 0.15, [0, 0.2, Math.PI / 2])]; break;
    case 'stone': case 'copper': case 'iron': case 'gem': case 'flint': case 'gold':
      parts = [P.ico(0.14, 0, { stone: '#8a847b', copper: '#4f8f6e', iron: '#6e3b2e', gem: '#7ad0ff', flint: '#2e3038', gold: '#ffd34a' }[kind], [0, 0, 0], 0.2)]; break;
    case 'fish': parts = [P.sphere(0.12, 7, '#8ab8c8', [0, 0, 0], 0.1, [1.8, 0.7, 0.6]), P.cone(0.08, 0.12, 4, '#6a98a8', [-0.24, 0, 0], 0.1, [0, 0, Math.PI / 2]), P.sphere(0.1, 6, '#9ac8d0', [0.05, 0.08, 0.04], 0.1, [1.6, 0.6, 0.6])]; break;
    case 'hide': parts = [P.box(0.42, 0.08, 0.3, '#b08a5e', [0, 0, 0], 0.2), P.box(0.4, 0.06, 0.26, '#8e6a44', [0, 0.07, 0], 0.2)]; break;
    case 'berry': parts = [P.cyl(0.14, 0.1, 0.16, 8, '#a8864f', [0, 0, 0], 0.2), P.sphere(0.06, 5, '#c42a4a', [0.03, 0.08, 0], 0.1), P.sphere(0.06, 5, '#8a1a3a', [-0.04, 0.08, 0.03], 0.1)]; break;
    case 'meat': parts = [P.sphere(0.13, 7, '#a84a3a', [0, 0, 0], 0.15, [1.4, 0.8, 1]), P.cyl(0.02, 0.02, 0.2, 4, '#efe6d6', [0.2, 0, 0], 0, [0, 0, Math.PI / 2])]; break;
    case 'grain': parts = [P.cyl(0.09, 0.12, 0.5, 6, '#d8b85a', [0, 0, 0], 0.2, [0, 0, Math.PI / 2])]; break;
    case 'water': parts = [P.sphere(0.13, 8, '#a0583a', [0, 0, 0], 0.1), P.cyl(0.05, 0.06, 0.08, 6, '#a0583a', [0, 0.13, 0], 0.1)]; break;
    case 'tools': parts = [P.box(0.3, 0.12, 0.2, '#6b4a2f', [0, 0, 0], 0.2)]; break;
    default: parts = [P.box(0.2, 0.2, 0.2, '#8a6440', [0, 0, 0], 0.2)];
  }
  return (CARRY[kind] = mergeParts(parts));
}

const _p = new THREE.Vector3(), _s = new THREE.Sphere();
const HIT = { chop: 3.2, mine: 3.2, build: 5, gather: 3, farm: 4, fetch: 3, hunt: 2.4, eat: 3, strike: 4.5 };

// Người trong game: dùng mô hình GLB chất lượng cao (humans.js) nếu đã tải được,
// nếu không thì dựng hình đơn giản bằng khối như trước.
export class Character {
  static lowShadows = false;
  static view = null;   // { cam: Vector3, frustum: Frustum } do game cập nhật mỗi khung hình
  constructor(look, era = 0, opts = {}) {
    this.look = look;
    this.era = era;
    this.outfit = opts.outfit || null;
    this.kind = opts.kind || (look.war ? 'cannibal' : look.female ? 'woman' : 'man');
    this.root = new THREE.Group();
    this.body = new THREE.Group();          // dùng để nằm ngủ / cúi người
    this.root.add(this.body);
    this.mat = opts.material || sharedCharMat;
    this.meshes = [];
    this.anim = 'idle';
    this.animT = Math.random() * 10;
    this.build();
    this.root.userData.character = this;
  }

  build() {
    this.useModel = HUMANS.ready && hasModel(this.kind);
    if (this.useModel) return this.buildModel();
    for (const m of this.meshes) { m.geometry.dispose(); m.parent && m.parent.remove(m); }
    this.meshes = [];
    this.body.clear();
    const L = this.look, parts = buildParts(L, this.era, this.outfit);
    const mk = (key, parent) => {
      const mesh = new THREE.Mesh(mergeParts(parts[key]), this.mat);
      mesh.castShadow = !Character.lowShadows || key === 'torso' || key === 'head' || key.startsWith('thigh');
      parent.add(mesh); this.meshes.push(mesh);
      return mesh;
    };
    const hips = new THREE.Group(); hips.position.y = 0.92; this.body.add(hips); this.hips = hips;
    const torso = new THREE.Group(); hips.add(torso); this.torso = torso;
    mk('torso', torso);
    const head = new THREE.Group(); head.position.y = 0.58; torso.add(head); this.head = head;
    mk('head', head);
    const limb = (parent, x, y, upper, lower, len) => {
      const a = new THREE.Group(); a.position.set(x, y, 0); parent.add(a);
      mk(upper, a);
      const b = new THREE.Group(); b.position.y = -len; a.add(b);
      mk(lower, b);
      return [a, b];
    };
    [this.shL, this.elL] = limb(torso, 0.2 * L.bulk, 0.5, 'uarmL', 'larmL', 0.27);
    [this.shR, this.elR] = limb(torso, -0.2 * L.bulk, 0.5, 'uarmR', 'larmR', 0.27);
    [this.hipL, this.knL] = limb(hips, 0.095, -0.02, 'thighL', 'shinL', 0.42);
    [this.hipR, this.knR] = limb(hips, -0.095, -0.02, 'thighR', 'shinR', 0.42);
    // Dụng cụ ở tay phải, đồ mang theo trước ngực
    this.tool = new THREE.Mesh(toolGeometry('none', 0), this.mat);
    this.tool.position.set(0, -0.27, 0.02); this.tool.rotation.x = Math.PI / 2;
    this.tool.castShadow = true;
    this.elR.add(this.tool);
    this.carryMesh = new THREE.Mesh(carryGeometry('wood'), this.mat);
    this.carryMesh.position.set(0, 0.25, 0.3); this.carryMesh.visible = false;
    torso.add(this.carryMesh);
    this.shield = new THREE.Mesh(shieldGeometry(2), this.mat);
    this.shield.position.set(0.06, -0.2, 0.05); this.shield.rotation.set(0, Math.PI / 2, 0); this.shield.visible = false; this.shield.castShadow = true;
    this.elL.add(this.shield);
    this.root.scale.setScalar(L.height * (this.childScale || 1));
    this.setTool(this.toolKind || 'none');
    this.setShield(this.shieldTier || 0);
  }

  // ---------------- mô hình GLB
  buildModel() {
    if (this.rig) { this.body.remove(this.rig.object); this.rig.dispose(); }
    this.meshes = [];
    this.body.clear();
    const rig = this.rig = new HumanRig(this.kind);
    this.body.add(rig.object);
    rig.tint(this.look, this.era);
    if (Character.lowShadows) rig.object.traverse((o) => { if (o.isMesh && o.name !== 'Body' && o.name !== 'Kilt') o.castShadow = false; });
    const n = rig.nodes;
    this.tool = new THREE.Mesh(toolGeometry('none', 0), this.mat); this.tool.castShadow = true; this.tool.visible = false;
    (n.GripAxe || rig.object).add(this.tool);
    this.carryMesh = new THREE.Mesh(carryGeometry('wood'), this.mat); this.carryMesh.visible = false;
    (n.CarryPt || rig.object).add(this.carryMesh);
    this.shield = new THREE.Mesh(shieldGeometry(2), this.mat); this.shield.visible = false; this.shield.castShadow = true;
    (n.ShieldL || rig.object).add(this.shield);
    this.applyScale();
    this.setTool(this.toolKind || 'none');
    this.setShield(this.shieldTier || 0);
    this.setCarry(this.carrying || null);
    this.lastAnim = null;
  }
  setKind(kind) { if (kind !== this.kind) { this.kind = kind; this.build(); } }
  applyScale() {
    const s = this.childScale || 1, L = this.look;
    if (!this.useModel) { this.root.scale.setScalar(L.height * s); return; }
    const child = this.kind === 'boy' || this.kind === 'girl';
    // người lớn: chiều cao riêng quanh dáng mẫu; trẻ em: lớn dần theo tuổi
    const k = child ? Math.min(1.12, (s * 1.72) / modelHeight(this.kind)) : L.height / (L.female ? 0.965 : 1.025);
    this.root.scale.setScalar(k);
  }

  setEra(era) {
    if (era === this.era) return;
    this.era = era;
    if (this.useModel) { this.rig.tint(this.look, era); this.setTool(this.toolKind || 'none'); } else this.build();
  }
  setChildScale(s) { this.childScale = s; this.applyScale(); }
  setTool(kind) {
    if (this.useModel) return this.setToolModel(kind);
    this.toolKind = kind;
    this.tool.visible = kind !== 'none';
    if (kind !== 'none') this.tool.geometry = toolGeometry(kind, this.era);
    if (kind === 'basket' || kind === 'jug') { this.tool.rotation.x = 0; this.tool.position.set(0, -0.3, 0.02); }
    else { this.tool.rotation.x = Math.PI / 2; this.tool.position.set(0, -0.27, 0.02); }
  }
  setToolModel(kind) {
    this.toolKind = kind;
    const n = this.rig.nodes, spear = isSpearTool(kind);
    // rìu và giáo đá dựng sẵn trong GLB; các dụng cụ khác dùng hình đơn giản đặt vào điểm cầm
    if (n.Axe) n.Axe.visible = kind === 'axe';
    if (n.Spear) n.Spear.visible = spear;
    const other = kind !== 'none' && kind !== 'axe' && !spear;
    this.tool.visible = other;
    if (other) {
      this.tool.geometry = toolGeometry(kind, this.era);
      if (kind === 'basket' || kind === 'jug') { this.tool.rotation.set(-Math.PI / 2, 0, 0); this.tool.position.set(0, 0, 0.06); }
      else { this.tool.rotation.set(0, 0, 0); this.tool.position.set(0, -0.12, 0); }
    }
  }
  setShield(tier) {
    this.shieldTier = tier;
    this.shield.visible = tier >= 2;
    if (tier >= 2) this.shield.geometry = shieldGeometry(tier);
  }
  setCarry(kind) {
    if (!kind) { this.carryMesh.visible = false; this.carrying = null; return; }
    this.carrying = kind;
    this.carryMesh.geometry = carryGeometry(kind);
    this.carryMesh.visible = true;
  }

  // Hoạt ảnh thủ tục. speed: tốc độ di chuyển (đơn vị/giây)
  updateModel(dt, speed) {
    if (!this.root.visible) return;
    // tiết kiệm CPU trên điện thoại: người ở xa hoặc ngoài khung hình cập nhật thưa hơn
    this.skipT = (this.skipT || 0) + dt;
    const V = Character.view;
    if (V) {
      _p.setFromMatrixPosition(this.root.matrixWorld);
      _s.center.copy(_p); _s.center.y += 0.9; _s.radius = 1.6;
      const d = _p.distanceTo(V.cam), inView = V.frustum.intersectsSphere(_s);
      const every = !inView ? 0.4 : d > 80 ? 0.12 : d > 40 ? 0.05 : 0;
      if (this.skipT < every) return;
    }
    dt = this.skipT; this.skipT = 0;
    const rig = this.rig, a = this.anim, moving = speed > 0.05;
    const body = bodyClipFor(a, { carrying: !!this.carrying, moving, tool: this.toolKind });
    rig.play(body, faceClipFor(a));
    const act = rig.body;
    if (act) {
      const cs = clipSpeed(body);
      act.timeScale = cs ? (moving ? THREE.MathUtils.clamp(speed / cs, 0.6, 2.2) : (body === 'carry' ? 0 : 1)) : 1;
    }
    if (rig.update(dt) && this.onHit) this.onHit(a);
  }

  update(dt, speed = 0) {
    if (this.useModel) return this.updateModel(dt, speed);
    this.animT += dt;
    const t = this.animT, a = this.anim;
    // báo nhịp chạm của dụng cụ để phát tiếng (chặt, đào, xây, hái…)
    if (this.onHit) {
      const k = HIT[a];
      const p = k ? (t * k - (a === 'chop' || a === 'mine' || a === 'build' ? Math.PI : 0)) / (Math.PI * 2) : null;
      if (p != null && this.hitP != null && Math.floor(p) > Math.floor(this.hitP)) this.onHit(a);
      this.hitP = p;
    }
    // đặt lại tư thế
    const R = (o, x = 0, y = 0, z = 0) => o.rotation.set(x, y, z);
    R(this.body); this.body.position.set(0, 0, 0);
    R(this.hips); this.hips.position.y = 0.92; R(this.torso); R(this.head);
    R(this.shL, 0, 0, 0.08); R(this.shR, 0, 0, -0.08); R(this.elL, -0.1); R(this.elR, -0.1);
    R(this.hipL); R(this.hipR); R(this.knL); R(this.knR);
    const carry = this.carrying;
    if (a === 'walk' || a === 'run') {
      const f = (a === 'run' ? 11 : 7.5) * Math.max(0.6, speed / 2.2), s = Math.sin(t * f), c = Math.cos(t * f);
      const amp = a === 'run' ? 0.75 : 0.5;
      this.hipL.rotation.x = s * amp; this.hipR.rotation.x = -s * amp;
      this.knL.rotation.x = Math.max(0, -c) * amp * 1.3; this.knR.rotation.x = Math.max(0, c) * amp * 1.3;
      this.hips.position.y = 0.92 + Math.abs(c) * 0.04;
      this.torso.rotation.y = s * 0.08; this.torso.rotation.x = a === 'run' ? 0.2 : 0.05;
      if (carry) { R(this.shL, -1.1, 0, 0.25); R(this.shR, -1.1, 0, -0.25); R(this.elL, -0.6); R(this.elR, -0.6); }
      else { this.shL.rotation.x = -s * amp * 0.9; this.shR.rotation.x = s * amp * 0.9; this.elL.rotation.x = -0.35; this.elR.rotation.x = -0.35; }
      if ((this.toolKind === 'spear' || this.toolKind?.[0] === 'w' || this.toolKind === 'bone') && !carry) { R(this.shR, -0.3, 0, -0.1); R(this.elR, -1.2); }
    } else if (a === 'chop' || a === 'mine' || a === 'build') {
      // vung dụng cụ
      const sp = a === 'build' ? 5 : 3.2, ph = (t * sp) % (Math.PI * 2);
      const sw = Math.pow(Math.max(0, Math.sin(ph)), 0.6);
      const lift = -2.6 * sw + 0.5 * (1 - sw);
      R(this.shR, lift, 0, -0.15); R(this.elR, -0.4 - sw * 0.6);
      if (a === 'build') { R(this.shL, -0.7, 0, 0.3); R(this.elL, -0.9); this.torso.rotation.x = 0.35; this.hipL.rotation.x = -0.4; this.knL.rotation.x = 0.8; this.hipR.rotation.x = 0.2; }
      else { R(this.shL, lift * 0.9, 0, 0.2); R(this.elL, -0.4 - sw * 0.6); this.torso.rotation.x = 0.25 * (1 - sw) - 0.1 * sw; this.hipL.rotation.x = -0.25; this.hipR.rotation.x = 0.2; this.knL.rotation.x = 0.2; }
      this.hips.position.y = 0.9 - (1 - sw) * 0.04;
    } else if (a === 'gather' || a === 'farm' || a === 'fetch') {
      // cúi người hái / làm ruộng
      const s = Math.sin(t * (a === 'farm' ? 4 : 3));
      this.torso.rotation.x = 0.7 + s * 0.08;
      this.hips.position.y = 0.78; this.hipL.rotation.x = -0.9; this.hipR.rotation.x = -0.5; this.knL.rotation.x = 1.4; this.knR.rotation.x = 1.0;
      R(this.shL, -1.2 + s * 0.4, 0, 0.2); R(this.elL, -0.3); R(this.shR, -1.0 - s * 0.4, 0, -0.2); R(this.elR, -0.4);
      if (a === 'farm') { R(this.shR, -0.8 - s * 0.7, 0, -0.1); R(this.shL, -0.8 - s * 0.7, 0, 0.1); this.torso.rotation.x = 0.45; }
    } else if (a === 'hunt') {
      const s = Math.sin(t * 2.4);
      R(this.shR, -2.6 + Math.max(0, s) * 0.6, 0, -0.2); R(this.elR, -0.3);
      R(this.shL, -1.3, 0, 0.4); this.torso.rotation.y = 0.3; this.hipL.rotation.x = -0.5; this.knL.rotation.x = 0.5; this.hipR.rotation.x = 0.3;
    } else if (a === 'strike') {
      // đánh cận chiến: vung vũ khí từ trên xuống, tay trái giơ khiên
      const ph = (t * 4.5) % (Math.PI * 2), sw = Math.pow(Math.max(0, Math.sin(ph)), 0.5);
      R(this.shR, -2.7 * (1 - sw) - 0.4 * sw, 0, -0.25); R(this.elR, -0.5 - (1 - sw) * 0.5);
      R(this.shL, -1.2, 0.3, 0.3); R(this.elL, -1.0);
      this.torso.rotation.x = 0.1 + sw * 0.25; this.torso.rotation.y = 0.25 - sw * 0.4;
      this.hipL.rotation.x = -0.55; this.knL.rotation.x = 0.45; this.hipR.rotation.x = 0.35; this.knR.rotation.x = 0.2;
      this.hips.position.y = 0.88;
    } else if (a === 'dead') {
      this.body.rotation.z = Math.PI / 2; this.body.position.set(0.9, 0.16, 0);
      R(this.shL, -0.3, 0, 1.2); R(this.shR, 0.2, 0, -1.3); this.hipL.rotation.x = -0.2; this.knL.rotation.x = 0.3;
    } else if (a === 'eat' || a === 'drink') {
      const s = Math.max(0, Math.sin(t * 3));
      this.hips.position.y = 0.5; this.hipL.rotation.x = -1.5; this.hipR.rotation.x = -1.5; this.knL.rotation.x = 1.6; this.knR.rotation.x = 1.6;
      R(this.shR, -1.4 - s * 0.5, 0, -0.3); R(this.elR, -1.6 - s * 0.4); R(this.shL, -0.6, 0, 0.2); R(this.elL, -0.8);
      this.head.rotation.x = -0.1 + s * 0.15;
    } else if (a === 'sleep') {
      this.body.rotation.z = Math.PI / 2; this.body.position.set(0.9, 0.18, 0);
      R(this.shL, 0, 0, 0.3); R(this.shR, -0.5, 0, -0.2); this.hipL.rotation.x = -0.3; this.knL.rotation.x = 0.5;
      this.torso.position.y = Math.sin(t * 1.5) * 0.01;
    } else if (a === 'sit') {
      this.hips.position.y = 0.42; this.hipL.rotation.x = -1.4; this.hipR.rotation.x = -1.4; this.knL.rotation.x = 1.5; this.knR.rotation.x = 1.5;
      R(this.shL, -0.5, 0, 0.1); R(this.elL, -1.0); R(this.shR, -0.5, 0, -0.1); R(this.elR, -1.0);
      this.head.rotation.y = Math.sin(t * 0.5) * 0.3;
    } else if (a === 'dance') {
      const s = Math.sin(t * 6);
      this.hips.position.y = 0.92 + Math.abs(s) * 0.12;
      R(this.shL, -2.6, 0, 0.3 + s * 0.3); R(this.shR, -2.6, 0, -0.3 - s * 0.3);
      this.hipL.rotation.x = Math.max(0, s) * -0.8; this.knL.rotation.x = Math.max(0, s) * 1.2;
      this.hipR.rotation.x = Math.max(0, -s) * -0.8; this.knR.rotation.x = Math.max(0, -s) * 1.2;
    } else if (a === 'talk') {
      const s = Math.sin(t * 4);
      R(this.shR, -0.6 + s * 0.3, 0, -0.4); R(this.elR, -1.2);
      this.head.rotation.y = Math.sin(t * 1.3) * 0.25; this.head.rotation.x = s * 0.05;
    } else {
      // đứng thở
      const s = Math.sin(t * 2);
      this.torso.rotation.x = s * 0.02; this.torso.position.y = s * 0.005;
      this.head.rotation.y = Math.sin(t * 0.4 + this.look.seed) * 0.4;
      if (carry) { R(this.shL, -1.1, 0, 0.25); R(this.shR, -1.1, 0, -0.25); R(this.elL, -0.6); R(this.elR, -0.6); }
    }
  }
}

// ---------- Động vật ----------
const ANIMALS = {};
function animalParts(kind) {
  if (ANIMALS[kind]) return ANIMALS[kind];
  let body, head, leg, extra = [];
  if (kind === 'deer') {
    body = [P.capsule(0.28, 0.75, '#9a6a3e', [0, 0, 0], 0.12, [1, 1, 1], [0, 0, Math.PI / 2]), P.sphere(0.2, 7, '#e8dcc6', [0, -0.12, 0.05], 0.05, [2.2, 0.6, 1]), P.cone(0.07, 0.15, 4, '#efe6d6', [-0.62, 0.1, 0], 0.1, [0, 0, 2.2])];
    head = [P.cyl(0.09, 0.13, 0.5, 6, '#9a6a3e', [0, 0.2, 0], 0.1, [0, 0, -0.4]), P.capsule(0.11, 0.2, '#9a6a3e', [0.14, 0.45, 0], 0.1, 1, [0, 0, Math.PI / 2 - 0.3]),
      P.sphere(0.04, 5, '#1a1410', [0.34, 0.4, 0], 0.05), P.sphere(0.025, 5, '#1a1410', [0.18, 0.5, 0.08], 0), P.sphere(0.025, 5, '#1a1410', [0.18, 0.5, -0.08], 0),
      P.cone(0.04, 0.14, 4, '#8a5a32', [0.06, 0.6, 0.09], 0.1, [0.3, 0, -0.2]), P.cone(0.04, 0.14, 4, '#8a5a32', [0.06, 0.6, -0.09], 0.1, [-0.3, 0, -0.2]),
      P.cyl(0.015, 0.02, 0.4, 4, '#d8c8a8', [0.04, 0.78, 0.1], 0.1, [0.4, 0, -0.1]), P.cyl(0.015, 0.02, 0.4, 4, '#d8c8a8', [0.04, 0.78, -0.1], 0.1, [-0.4, 0, -0.1]),
      P.cyl(0.012, 0.015, 0.2, 4, '#d8c8a8', [0.12, 0.85, 0.16], 0.1, [0.4, 0, -0.9]), P.cyl(0.012, 0.015, 0.2, 4, '#d8c8a8', [0.12, 0.85, -0.16], 0.1, [-0.4, 0, -0.9])];
    leg = [P.cyl(0.045, 0.03, 0.75, 5, '#8a5a32', [0, -0.37, 0], 0.1), P.box(0.06, 0.05, 0.07, '#2a2018', [0, -0.75, 0], 0.05)];
  } else if (kind === 'boar') {
    body = [P.capsule(0.3, 0.55, '#4a3a2e', [0, 0, 0], 0.18, [1, 1, 1.05], [0, 0, Math.PI / 2]), P.box(0.55, 0.12, 0.08, '#2a2018', [0, 0.3, 0], 0.2)];
    head = [P.cone(0.22, 0.45, 7, '#4a3a2e', [0.2, 0.0, 0], 0.15, [0, 0, -Math.PI / 2]), P.cyl(0.07, 0.07, 0.04, 6, '#d8a08a', [0.44, 0, 0], 0.05, [0, 0, Math.PI / 2]),
      P.cone(0.025, 0.12, 4, '#f0e8d8', [0.36, 0.06, 0.09], 0.05, [0, 0, -0.6]), P.cone(0.025, 0.12, 4, '#f0e8d8', [0.36, 0.06, -0.09], 0.05, [0, 0, -0.6]),
      P.sphere(0.025, 5, '#0a0806', [0.2, 0.1, 0.12], 0), P.sphere(0.025, 5, '#0a0806', [0.2, 0.1, -0.12], 0), P.cone(0.06, 0.12, 4, '#3a2e24', [0.05, 0.22, 0.1], 0.1), P.cone(0.06, 0.12, 4, '#3a2e24', [0.05, 0.22, -0.1], 0.1)];
    leg = [P.cyl(0.06, 0.045, 0.4, 5, '#3a2e24', [0, -0.2, 0], 0.1)];
  } else if (kind === 'goat') {
    body = [P.capsule(0.22, 0.45, '#e8e2d6', [0, 0, 0], 0.12, [1, 1, 1], [0, 0, Math.PI / 2]), P.cone(0.05, 0.12, 4, '#e8e2d6', [-0.45, 0.12, 0], 0.1, [0, 0, 2])];
    head = [P.cyl(0.07, 0.1, 0.3, 6, '#e8e2d6', [0, 0.12, 0], 0.1, [0, 0, -0.5]), P.capsule(0.09, 0.14, '#e8e2d6', [0.12, 0.28, 0], 0.1, 1, [0, 0, Math.PI / 2 - 0.5]),
      P.cone(0.025, 0.2, 4, '#6a5a48', [0.02, 0.42, 0.06], 0.1, [0, 0, 0.7]), P.cone(0.025, 0.2, 4, '#6a5a48', [0.02, 0.42, -0.06], 0.1, [0, 0, 0.7]),
      P.cone(0.03, 0.1, 4, '#cfc8b8', [0.24, 0.12, 0], 0.1, [Math.PI, 0, 0]), P.sphere(0.02, 5, '#1a1410', [0.16, 0.33, 0.07], 0), P.sphere(0.02, 5, '#1a1410', [0.16, 0.33, -0.07], 0)];
    leg = [P.cyl(0.035, 0.025, 0.45, 5, '#cfc8b8', [0, -0.22, 0], 0.1), P.box(0.05, 0.04, 0.06, '#3a3028', [0, -0.45, 0], 0.05)];
  } else if (kind === 'wolf') {
    body = [P.capsule(0.22, 0.6, '#6e6a68', [0, 0, 0], 0.15, [1, 1, 0.9], [0, 0, Math.PI / 2]), P.cone(0.08, 0.5, 5, '#5a5654', [-0.65, -0.05, 0], 0.15, [0, 0, 2.3])];
    head = [P.cone(0.15, 0.4, 6, '#6e6a68', [0.25, 0.1, 0], 0.15, [0, 0, -Math.PI / 2]), P.cone(0.05, 0.12, 4, '#5a5654', [0.12, 0.27, 0.08], 0.1), P.cone(0.05, 0.12, 4, '#5a5654', [0.12, 0.27, -0.08], 0.1),
      P.sphere(0.022, 5, '#e8c040', [0.24, 0.17, 0.08], 0), P.sphere(0.022, 5, '#e8c040', [0.24, 0.17, -0.08], 0)];
    leg = [P.cyl(0.04, 0.03, 0.5, 5, '#5a5654', [0, -0.25, 0], 0.1)];
  } else if (kind === 'tiger' || kind === 'leopard') {
    const tiger = kind === 'tiger', fur = tiger ? '#d9822b' : '#d8aa4c', dark = '#1e1612', white = '#efe6d6';
    const L = tiger ? 1.0 : 0.85, R = tiger ? 0.3 : 0.24;
    body = [P.capsule(R, L, fur, [0, 0, 0], 0.08, [1, 1, 0.92], [0, 0, Math.PI / 2]), P.sphere(R * 0.85, 8, white, [0.05, -R * 0.35, 0], 0.04, [2.0, 0.55, 0.85])];
    const sr = mulberry32(tiger ? 5 : 6);
    if (tiger) {
      for (let i = 0; i < 9; i++) {
        const x = -L / 2 - 0.05 + i * (L + 0.1) / 8;
        body.push(P.geo(new THREE.TorusGeometry(R * 0.97, 0.03, 3, 10, Math.PI * (0.75 + sr() * 0.2)), dark, [x, 0, 0], 0.05, [0, Math.PI / 2, -0.15 + sr() * 0.3]));
      }
    } else {
      for (let i = 0; i < 26; i++) {
        const x = (sr() - 0.5) * (L + 0.3), a = (sr() - 0.5) * 2.6;
        body.push(P.sphere(0.045, 5, dark, [x, Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.98 * 0.92], 0.05, [1, 0.35, 1], [a, 0, 0]));
      }
    }
    // đuôi dài cong xuống
    const tail = (x0, y0, dir, n) => { for (let i = 0; i < n; i++) { const t = i / n; body.push(P.cyl(0.05 - t * 0.02, 0.055 - t * 0.02, 0.24, 5, i % 2 && tiger ? dark : fur, [x0 - Math.cos(dir + t * 0.9) * 0.22 * i, y0 - Math.sin(dir + t * 0.9) * 0.22 * i, 0], 0.05, [0, 0, Math.PI / 2 + dir + t * 0.9])); } };
    tail(-L / 2 - R * 0.8, 0.05, 0.5, 5);
    head = [P.sphere(R * 0.82, 9, fur, [0.1, 0.1, 0], 0.06, [1.05, 0.92, 1]), P.sphere(R * 0.45, 8, white, [0.3, 0.0, 0], 0.04, [1, 0.75, 1.1]),
      P.sphere(0.04, 5, '#2a1a14', [0.42, 0.06, 0], 0), P.cone(0.07, 0.1, 4, fur, [0.0, 0.32, 0.14], 0.08), P.cone(0.07, 0.1, 4, fur, [0.0, 0.32, -0.14], 0.08),
      P.sphere(0.028, 5, '#e8c040', [0.27, 0.17, 0.1], 0), P.sphere(0.028, 5, '#e8c040', [0.27, 0.17, -0.1], 0)];
    if (tiger) head.push(P.box(0.03, 0.14, 0.02, dark, [0.18, 0.25, 0.05], 0, [0, 0, 0.3]), P.box(0.03, 0.14, 0.02, dark, [0.18, 0.25, -0.05], 0, [0, 0, 0.3]), P.box(0.16, 0.03, 0.02, dark, [0.05, 0.12, 0.2], 0), P.box(0.16, 0.03, 0.02, dark, [0.05, 0.12, -0.2], 0));
    leg = [P.cyl(R * 0.32, R * 0.26, tiger ? 0.6 : 0.5, 6, fur, [0, -(tiger ? 0.3 : 0.25), 0], 0.06), P.sphere(R * 0.3, 6, white, [0.03, -(tiger ? 0.6 : 0.5), 0], 0.05, [1.3, 0.6, 1])];
  } else if (kind === 'rabbit') {
    const fur = '#9a8a78';
    body = [P.sphere(0.16, 8, fur, [0, 0, 0], 0.08, [1.35, 1, 1]), P.sphere(0.06, 6, '#f2efe8', [-0.22, 0.05, 0], 0.03)];
    head = [P.sphere(0.1, 8, fur, [0.04, 0.06, 0], 0.06, [1.15, 1, 0.95]), P.capsule(0.028, 0.18, '#a89886', [-0.02, 0.24, 0.04], 0.06, 1, [0.15, 0, 0.25]), P.capsule(0.028, 0.18, '#a89886', [-0.02, 0.24, -0.04], 0.06, 1, [-0.15, 0, 0.25]),
      P.sphere(0.018, 5, '#0a0806', [0.1, 0.09, 0.06], 0), P.sphere(0.018, 5, '#0a0806', [0.1, 0.09, -0.06], 0), P.sphere(0.015, 4, '#d88a8a', [0.15, 0.04, 0], 0)];
    leg = [P.cyl(0.03, 0.025, 0.14, 5, '#8a7a68', [0, -0.07, 0], 0.06)];
  } else if (kind === 'snake') {
    body = [P.capsule(0.065, 0.2, '#5a6a2a', [0, 0, 0], 0.1, 1, [0, 0, Math.PI / 2]), P.box(0.12, 0.02, 0.05, '#2a3014', [0, 0.06, 0], 0.1)];
    head = [P.sphere(0.075, 7, '#4e5e24', [0.05, 0, 0], 0.08, [1.5, 0.6, 1.05]), P.sphere(0.016, 4, '#e8c040', [0.09, 0.03, 0.05], 0), P.sphere(0.016, 4, '#e8c040', [0.09, 0.03, -0.05], 0),
      P.box(0.12, 0.006, 0.012, '#c02838', [0.2, -0.01, 0], 0)];
    leg = [P.box(0.01, 0.01, 0.01, '#000000', [0, 0, 0], 0)];
  }
  return (ANIMALS[kind] = { body: mergeParts(body), head: mergeParts(head), leg: mergeParts(leg) });
}
const ADIM = {
  deer: { h: 1.05, lx: 0.4, lz: 0.16, hx: 0.5, hy: 0.15, s: 1.0 },
  boar: { h: 0.6, lx: 0.3, lz: 0.16, hx: 0.42, hy: 0.0, s: 1.0 },
  goat: { h: 0.65, lx: 0.26, lz: 0.12, hx: 0.36, hy: 0.1, s: 0.9 },
  wolf: { h: 0.72, lx: 0.32, lz: 0.13, hx: 0.42, hy: 0.12, s: 1.0 },
  tiger: { h: 0.68, lx: 0.4, lz: 0.17, hx: 0.66, hy: 0.14, s: 1.15 },
  leopard: { h: 0.56, lx: 0.34, lz: 0.14, hx: 0.55, hy: 0.12, s: 1.0 },
  rabbit: { h: 0.2, lx: 0.1, lz: 0.07, hx: 0.19, hy: 0.08, s: 1.0 },
  snake: { h: 0.06, lx: 0, lz: 0, hx: 0.12, hy: 0, s: 1.0 },
};
export class Animal {
  constructor(kind) {
    this.kind = kind;
    const g = animalParts(kind), d = ADIM[kind];
    this.root = new THREE.Group();
    this.bodyG = new THREE.Group(); this.bodyG.position.y = d.h; this.root.add(this.bodyG);
    // thân hướng trục +x của geometry → xoay để hướng trục +z (phía trước của root)
    this.bodyG.rotation.y = -Math.PI / 2;
    const mk = (geo, parent) => { const m = new THREE.Mesh(geo, sharedCharMat); m.castShadow = true; parent.add(m); return m; };
    this.legs = [];
    if (kind === 'snake') {
      // rắn: chuỗi đốt thân uốn lượn
      this.segs = [];
      for (let i = 0; i < 9; i++) { const s = new THREE.Group(); s.scale.setScalar(1 - i * 0.06); this.bodyG.add(s); mk(g.body, s); this.segs.push(s); }
      this.headG = new THREE.Group(); this.bodyG.add(this.headG); mk(g.head, this.headG);
      this.root.scale.setScalar(d.s); this.t = Math.random() * 10; this.anim = 'idle';
      return;
    }
    mk(g.body, this.bodyG);
    this.headG = new THREE.Group(); this.headG.position.set(d.hx, d.hy, 0); this.bodyG.add(this.headG); mk(g.head, this.headG);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const l = new THREE.Group(); l.position.set(sx * d.lx, -0.05, sz * d.lz); this.bodyG.add(l); mk(g.leg, l); this.legs.push(l);
    }
    this.root.scale.setScalar(d.s);
    this.t = Math.random() * 10;
    this.anim = 'idle';
  }
  update(dt, speed) {
    this.t += dt;
    if (this.segs) return this.updateSnake(dt, speed);
    const run = this.anim === 'run' || this.anim === 'walk' || this.anim === 'attack';
    const f = this.anim === 'run' ? 14 : 8, s = Math.sin(this.t * f);
    this.legs.forEach((l, i) => { l.rotation.z = run ? s * (i === 0 || i === 3 ? 1 : -1) * 0.5 : 0; });
    this.headG.rotation.z = this.anim === 'graze' ? -1.0 + Math.sin(this.t * 2) * 0.1 : (run ? 0.1 : Math.sin(this.t * 0.7) * 0.1);
    this.bodyG.position.y = ADIM[this.kind].h + (run ? Math.abs(s) * 0.05 : 0);
    if (this.kind === 'rabbit' && run) { this.bodyG.position.y = ADIM.rabbit.h + Math.abs(Math.sin(this.t * 9)) * 0.22; this.legs.forEach((l, i) => { l.rotation.z = (i < 2 ? -1 : 1) * Math.abs(Math.sin(this.t * 9)) * 0.8; }); }
    if (this.anim === 'attack') { this.bodyG.rotation.z = Math.sin(this.t * 9) * 0.18; this.headG.rotation.z = -0.25; }
    else this.bodyG.rotation.z = 0;
    if (this.anim === 'dead') { this.bodyG.rotation.x = Math.PI / 2; this.bodyG.position.y = 0.3 * ADIM[this.kind].s * (this.kind === 'rabbit' ? 0.4 : 1); }
    else this.bodyG.rotation.x = 0;
  }
  updateSnake(dt, speed) {
    const moving = this.anim === 'walk' || this.anim === 'run' || this.anim === 'attack';
    const ph = this.t * (moving ? 7 : 1.2), amp = moving ? 0.14 : 0.05;
    let px = 0, pz = 0;
    this.segs.forEach((s, i) => {
      const x = -i * 0.2, z = Math.sin(ph - i * 0.9) * amp * (0.4 + i * 0.12);
      s.position.set(x, 0, z);
      const nz = Math.sin(ph - (i + 1) * 0.9) * amp * (0.4 + (i + 1) * 0.12);
      s.rotation.y = Math.atan2(nz - z, 0.2);
      if (i === 0) { px = x; pz = z; }
    });
    const lift = this.anim === 'attack' ? 0.18 + Math.max(0, Math.sin(this.t * 10)) * 0.1 : (moving ? 0 : 0.06 + Math.sin(this.t * 1.5) * 0.02);
    this.headG.position.set(px + 0.14, lift, pz);
    this.headG.rotation.z = lift * 1.2;
    this.bodyG.rotation.x = this.anim === 'dead' ? Math.PI : 0;
  }
}
