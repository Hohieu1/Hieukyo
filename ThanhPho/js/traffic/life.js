// Đời sống NPC: lịch sinh hoạt theo giờ và theo nhóm người, nhóm bạn đi cùng nhau, dừng xem điện thoại / ngó hàng,
// cảm xúc (bình thường, vui, sợ, giận, hoảng loạn) và phản ứng với người chơi (va phải, bị đánh, chứng kiến ẩu đả).
// Chỉ người đi bộ gần người chơi mới có AI chi tiết (PedSystem đã giới hạn bán kính); xa thì bị gỡ khỏi cảnh.
import * as THREE from 'three';

// lịch theo nhóm người: [giờ bắt đầu, giờ kết thúc, mức có mặt ngoài phố 0–1, hoạt động]
export const SCHED = {
  hoc_sinh: [[6.2, 7.4, 1, 'commute'], [7.4, 11, 0.08, 'stroll'], [11, 12.6, 0.8, 'commute'], [12.6, 16.3, 0.15, 'hangout'], [16.3, 18.2, 1, 'hangout'], [18.2, 21, 0.35, 'stroll']],
  van_phong: [[6.8, 8.6, 1, 'commute'], [8.6, 11.3, 0.15, 'errand'], [11.3, 13.2, 0.9, 'eat'], [13.2, 16.8, 0.15, 'errand'], [16.8, 19, 1, 'commute'], [19, 22.5, 0.45, 'hangout']],
  cao_tuoi: [[4.8, 7, 1, 'exercise'], [7, 10.5, 0.7, 'stroll'], [10.5, 15, 0.25, 'errand'], [15, 18.5, 0.8, 'exercise'], [18.5, 21, 0.35, 'stroll']],
  lao_dong: [[5.5, 8, 0.9, 'commute'], [8, 11.5, 0.55, 'errand'], [11.5, 13, 0.8, 'eat'], [13, 17, 0.55, 'errand'], [17, 19, 0.8, 'commute'], [19, 22, 0.3, 'hangout']],
  thanh_nien: [[7, 9, 0.5, 'commute'], [9, 16, 0.35, 'stroll'], [16, 19, 0.6, 'hangout'], [19, 23.5, 1, 'hangout'], [23.5, 24, 0.3, 'hangout'], [0, 1, 0.25, 'hangout']],
  nguoi_lon: [[6, 8.5, 0.6, 'commute'], [8.5, 11, 0.5, 'errand'], [11, 13, 0.55, 'eat'], [13, 17, 0.4, 'errand'], [17, 19.5, 0.8, 'commute'], [19.5, 22, 0.5, 'stroll']],
  trung_nien: [[5.5, 7.5, 0.6, 'exercise'], [7.5, 11, 0.6, 'errand'], [11, 13, 0.5, 'eat'], [13, 17, 0.4, 'errand'], [17, 21, 0.6, 'stroll']],
  tu_do: [[8, 11, 0.6, 'errand'], [11, 14, 0.6, 'eat'], [14, 18, 0.6, 'stroll'], [18, 23, 0.7, 'hangout']],
};
// pace: nhân tốc độ đi; pause: xác suất dừng lại mỗi 10 s; join: xác suất ghé quán / điểm hoạt động; group: xác suất đi theo nhóm
export const ACT = {
  commute: { pace: 1.15, pause: 0.05, join: 0.1, group: 0.15, stop: ['phone', 'look'], label: 'đi làm / đi học' },
  stroll: { pace: 0.82, pause: 0.25, join: 0.4, group: 0.3, stop: ['look', 'phone', 'idle'], label: 'đi dạo' },
  errand: { pace: 1, pause: 0.15, join: 0.55, group: 0.1, stop: ['phone', 'look'], label: 'đi việc' },
  eat: { pace: 1, pause: 0.05, join: 0.95, group: 0.35, stop: ['phone'], label: 'đi ăn' },
  exercise: { pace: 1.2, pause: 0.04, join: 0.12, group: 0.35, stop: ['idle'], label: 'tập thể dục' },
  hangout: { pace: 0.9, pause: 0.3, join: 0.6, group: 0.6, stop: ['phone', 'look'], label: 'đi chơi' },
};
const SAY = {
  bumpAngry: ['Đi đứng kiểu gì thế hả!', 'Mắt để đâu đấy?', 'Này! Cẩn thận chứ!', 'Huých người ta thế à?'],
  bumpMild: ['Ối!', 'Ơ kìa…', 'Xin lỗi, xin lỗi', 'Từ từ thôi em'],
  hitAngry: ['Sao đánh người ta?!', 'Mày thích gây sự à?', 'Đứng lại đấy!'],
  hitAfraid: ['Á! Đừng đánh!', 'Cứu với!', 'Ối giời ơi!'],
  fight: ['Mày chết với tao!', 'Thích thì nhào vô!', 'Đánh à? Đây!', 'Hôm nay tao cho mày biết tay!', 'Mày thích ăn đòn à?', 'Láo này!',
    'Đồ mất dạy!', 'Thằng điên này!', 'Ra đây! Ra đây!', 'Mày ngon thì vào đây!', 'Biết tao là ai không hả?', 'Tránh ra không tao đánh!'],
  fightHit: ['Á à, dám đánh à!', 'Mày được lắm!', 'Đau à? Tao chưa xong đâu!', 'Ối! Mày nhớ mặt tao đấy!', 'Còn nữa à?'],
  fightTaunt: ['Sao? Sợ rồi à?', 'Đứng dậy đi!', 'Chạy đâu cho thoát!', 'Hết đường chạy rồi nhé!'],
  jacked: ['Cướp xe! Cướp xe!', 'Xe của tôi! Trả đây!', 'Bắt lấy nó!', 'Ối giời ơi, cướp!'],
  jackedAngry: ['Thằng kia! Trả xe đây!', 'Mày cướp xe tao à?!', 'Đứng lại!'],
  runOver: ['Á!', 'Ối!', 'Đâm người rồi!'],
  carWitness: ['Đâm người kìa!', 'Lái kiểu gì thế!', 'Gọi cấp cứu đi!'],
  giveUp: ['Thôi… thôi, tha cho tôi', 'Được rồi, tôi chịu', 'Đừng đánh nữa!'],
  witness: ['Đánh nhau kìa!', 'Gọi công an đi!', 'Trời ơi, chạy đi!', 'Ghê quá!'],
  film: ['(quay video)', 'Quay lại đi, quay lại!'],
  chat: ['Hôm nay trời đẹp nhỉ', 'Tí nữa đi trà đá không?', 'Haha, thật à?', 'Thôi đi về đi', 'Ăn gì chưa?'],
};
const TONE = { normal: '#222', happy: '#1a7a3a', afraid: '#2456a8', angry: '#c0281e', panic: '#8a2be2' };
const pick = (a, r) => a[Math.floor(r() * a.length)];

// ------------------------------------------------------------ bong bóng lời nói trên đầu (tái sử dụng, tối đa 8)
export class Bubbles {
  constructor(scene, max = 8) {
    this.pool = [];
    for (let i = 0; i < max; i++) {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 96;
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
      sp.visible = false; sp.renderOrder = 10; scene.add(sp);
      this.pool.push({ sp, cv, tex, t: 0, P: null });
    }
    this.count = 0;
  }

  show(P, text, secs = 2.6, mood = 'normal') {
    if (!P || !P.body) return;
    let b = this.pool.find((q) => q.P === P) || this.pool.find((q) => q.t <= 0) || this.pool.reduce((a, q) => (q.t < a.t ? q : a));
    const g = b.cv.getContext('2d');
    g.clearRect(0, 0, 512, 96);
    g.font = 'bold 34px system-ui, sans-serif';
    const w = Math.min(500, g.measureText(text).width + 36);
    const x = (512 - w) / 2;
    g.fillStyle = 'rgba(255,255,255,0.93)'; g.strokeStyle = TONE[mood] || '#222'; g.lineWidth = 5;
    g.beginPath(); g.roundRect(x, 6, w, 70, 18); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(246, 76); g.lineTo(256, 92); g.lineTo(266, 76); g.fill();
    g.fillStyle = TONE[mood] || '#222'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 256, 42, 480);
    b.tex.needsUpdate = true;
    b.sp.scale.set(2.4, 0.45, 1);
    b.t = secs; b.P = P; b.sp.visible = true;
    this.count++;
  }

  update(dt, camX, camZ) {
    for (const b of this.pool) {
      if (b.t <= 0) continue;
      b.t -= dt;
      const P = b.P;
      if (b.t <= 0 || !P || P.dead || !P.body) { b.sp.visible = false; b.t = 0; b.P = null; continue; }
      const h = (P.body.info?.height || 1.65) * (P.mode === 'down' ? 0.3 : P.mode === 'cower' ? 0.75 : 1);
      b.sp.position.set(P.x, P.y + h + 0.38, P.z);
      b.sp.visible = P.body.root.visible && Math.hypot(P.x - camX, P.z - camZ) < 45;
      b.sp.material.opacity = Math.min(1, b.t * 3);
    }
  }
}

// ------------------------------------------------------------ AI đời sống
export class Life {
  constructor(peds) {
    this.peds = peds;
    this.ctx = peds.ctx;
    this.bub = new Bubbles(this.ctx.scene);
    this.stats = { bumps: 0, hits: 0, downs: 0, flee: 0, argue: 0, film: 0, chats: 0, pauses: 0, groups: 0, fights: 0, npcPunches: 0, npcHitsLanded: 0, jacked: 0, runOver: 0 };
    this.player = { x: 1e9, z: 1e9, speed: 0 };
    this.lastToast = -99;
  }

  // nhóm người hay ra phố lúc này (trọng số theo lịch)
  pickCat(hour) {
    const r = this.ctx.rng;
    let tot = 0;
    const W = [];
    for (const [cat, S] of Object.entries(SCHED)) {
      const e = S.find(([a, b]) => hour >= a && hour < b);
      const w = e ? e[2] : 0.03;
      W.push([cat, w]); tot += w;
    }
    let x = r() * tot;
    for (const [cat, w] of W) { x -= w; if (x <= 0) return cat; }
    return W[0][0];
  }

  activity(cat, hour) {
    const e = (SCHED[cat] || SCHED.tu_do).find(([a, b]) => hour >= a && hour < b);
    return e ? e[3] : 'stroll';
  }

  // gán tính cách + hoạt động theo lịch
  assign(P, hour) {
    const r = this.ctx.rng;
    const info = this.ctx.cast.info(P.body.id) || {};
    P.cat = info.cat || 'tu_do';
    P.act = this.activity(P.cat, hour);
    const A = ACT[P.act];
    P.pace = A.pace * (0.92 + r() * 0.16);
    // tính nóng: thanh niên / lao động nam dễ nóng; người già, học sinh dễ sợ
    let tmp = r();
    if (info.gender === 'M') tmp += 0.15;
    if (P.cat === 'thanh_nien' || P.cat === 'lao_dong') tmp += 0.2;
    if (P.cat === 'cao_tuoi' || P.cat === 'hoc_sinh') tmp -= 0.3;
    P.temper = Math.max(0, Math.min(1, tmp));
    P.mood = 'normal'; P.moodT = 0; P.hp = 100; P.bumpCd = 0; P.pauseCd = 4 + r() * 8;
    P.actT = 60 + r() * 60;
  }

  setMood(P, m, secs = 8) { P.mood = m; P.moodT = secs; }

  // tìm lại vỉa hè rồi đi tiếp (sau khi chạy trốn / cãi nhau / ngã)
  resume(P) {
    const b = this.peds.sidewalkNear(P.x, P.z, 30);
    if (!b) { this.peds.removePed(P); return; }
    P.mode = 'path'; P.path = [[b.x, b.z]]; P.after = { W: b.W, s: b.s, dirW: this.ctx.rng() < 0.5 ? 1 : -1 };
    P.speedMul = P.mood === 'panic' || P.mood === 'afraid' ? 1.5 : 1;
    P.body.play(P.speedMul > 1 ? 'run' : P.clip, 0.3, P.speedMul > 1 ? 1 : P.speed / 1.3);
  }

  face(P, x, z) { P.yaw = Math.atan2(x - P.x, z - P.z); }

  say(P, list, mood, toast = false) {
    const t = typeof list === 'string' ? list : pick(list, this.ctx.rng);
    this.bub.show(P, t, 2.8, mood);
    this.ctx.onSay?.(P, t, mood);
    if (toast && this.peds.t - this.lastToast > 4) { this.lastToast = this.peds.t; this.ctx.say?.(t); }
  }

  // ---- nhóm bạn: người dẫn + 1–2 người đi cạnh
  makeGroup(L, members) {
    const G = { leader: L, members: [L, ...members] };
    L.grp = G;
    members.forEach((M, k) => { M.grp = G; M.mode = 'follow'; M.side = k ? -0.75 : 0.75; M.back = 0.15 + k * 0.35; });
    this.stats.groups++;
    return G;
  }

  // ---- mỗi khung: trả true nếu Life đã điều khiển người này
  control(P, dt) {
    const r = this.ctx.rng;
    if (P.temper === undefined) { const keep = P.act; this.assign(P, this.peds.hour); if (P.slot) P.act = keep || 'eat'; }
    if (P.moodT > 0) { P.moodT -= dt; if (P.moodT <= 0 && P.mood !== 'normal') P.mood = 'normal'; }
    P.bumpCd -= dt;
    const pl = this.player;
    // va chạm với người chơi đang đi nhanh
    const dpx = P.x - pl.x, dpz = P.z - pl.z, dp = Math.hypot(dpx, dpz);
    if (dp < 0.62 && pl.speed > 1.4 && !pl.inCar && P.bumpCd <= 0 && !P.slot && P.mode !== 'down' && P.mode !== 'fight' && !P.board && !P.toDriver) this.bumped(P, dpx / (dp || 1), dpz / (dp || 1));
    switch (P.mode) {
      case 'react': {
        P.timer -= dt;
        if (P.timer <= 0) {
          if (P.next === 'fight') this.startFight(P);
          else if (P.next === 'argue') { P.mode = 'argue'; P.timer = 3 + r() * 2.5; P.body.play('argue', 0.25); this.stats.argue++; }
          else if (P.next === 'flee') this.flee(P, P.tx, P.tz);
          else this.resume(P);
        }
        return true;
      }
      case 'argue':
        P.timer -= dt; this.face(P, pl.x, pl.z);
        if (P.timer <= 0 && dp < 6 && !pl.inCar && P.temper > 0.82 && P.hp > 40 && r() < 0.6) { this.startFight(P); return true; }
        if (P.timer <= 0 || dp > 8) { this.setMood(P, 'angry', 6); this.resume(P); }
        return true;
      case 'fight': return this.fight(P, dt, dp);
      case 'cower':
        P.timer -= dt;
        if (P.timer <= 0) this.flee(P, P.tx, P.tz);
        return true;
      case 'film':
        P.timer -= dt; this.face(P, P.tx, P.tz);
        if (P.timer <= 0) this.resume(P);
        return true;
      case 'stare':
        P.timer -= dt; this.face(P, P.tx, P.tz);
        if (P.timer <= 0) this.resume(P);
        return true;
      case 'down':
        P.timer -= dt;
        if (P.timer <= 0) {
          P.hp = Math.max(P.hp, 60);
          if (P.revenge && !pl.inCar && dp < 14) { P.revenge = false; P.body.play('idle', 0.3); this.startFight(P); }
          else { this.setMood(P, 'afraid', 10); this.flee(P, pl.x, pl.z); }
        }
        return true;
      case 'flee': {
        P.timer -= dt;
        let dx = P.x - P.tx, dz = P.z - P.tz; const d = Math.hypot(dx, dz) || 1;
        dx /= d; dz /= d;
        // né xe đang chạy tới
        const v = P.runV;
        P.x += (dx + P.wob * -dz) * v * dt; P.z += (dz + P.wob * dx) * v * dt;
        P.yaw = Math.atan2(dx + P.wob * -dz, dz + P.wob * dx);
        const q = this.ctx.col.pushOut(P.x, P.z, 0.28, P.y + 0.2, P.y + 1.5);
        if (Math.hypot(q.x - P.x, q.z - P.z) > 0.01) P.wob = -P.wob * 1.2 || 0.8;    // vướng tường: chạy chếch
        P.x = q.x; P.z = q.z;
        if (P.timer <= 0 || d > 30) { this.setMood(P, 'afraid', 6); this.resume(P); }
        return true;
      }
      case 'pause':
        P.timer -= dt;
        // người dẫn nhóm quay sang nói chuyện với bạn
        if (P.grp?.leader === P) { const M = P.grp.members.find((m) => m !== P && m.mode === 'chat'); if (M) this.face(P, M.x, M.z); }
        if (P.timer <= 0) { P.mode = 'walk'; P.body.play(P.clip, 0.3, P.speed / 1.3); if (P.grp?.leader === P) for (const M of P.grp.members) if (M !== P && M.mode === 'chat') M.mode = 'follow'; }
        return true;
      case 'chat':
        if (P.grp?.leader && P.grp.leader.mode !== 'pause') P.mode = 'follow';
        else { const L = P.grp?.leader; if (L) this.face(P, L.x, L.z); return true; }
      // rơi xuống follow
      case 'follow': return this.follow(P, dt);
    }
    // đi bộ bình thường: thỉnh thoảng dừng lại xem điện thoại / ngó hàng / nói chuyện với bạn đi cùng
    if (P.mode === 'walk') {
      P.pauseCd -= dt;
      if (P.pauseCd <= 0) {
        P.pauseCd = 10;
        const A = ACT[P.act] || ACT.stroll;
        if (r() < A.pause * (P.grp ? 1.6 : 1)) this.pause(P);
      }
      P.actT -= dt;
      if (P.actT <= 0) { P.actT = 90; P.act = this.activity(P.cat, this.peds.hour); P.pace = (ACT[P.act] || ACT.stroll).pace; }
    }
    return false;
  }

  pause(P) {
    const r = this.ctx.rng, A = ACT[P.act] || ACT.stroll;
    P.mode = 'pause'; this.stats.pauses++;
    if (P.grp && P.grp.leader === P) {
      // cả nhóm đứng lại nói chuyện, cười đùa
      P.timer = 6 + r() * 8;
      P.body.play('talk', 0.3);
      if (r() < 0.5) this.say(P, SAY.chat, 'happy');
      this.stats.chats++;
      for (const M of P.grp.members) {
        if (M === P || M.mode !== 'follow') continue;
        M.mode = 'chat';
        const hangout = P.act === 'hangout' || P.cat === 'hoc_sinh' || P.cat === 'thanh_nien';
        M.body.play(hangout && r() < 0.5 ? 'laugh' : r() < 0.5 ? 'talk' : 'idle', 0.3);
        this.setMood(M, 'happy', 10);
      }
      this.setMood(P, 'happy', 10);
      return;
    }
    const c = pick(A.stop, r);
    P.timer = c === 'phone' ? 4 + r() * 7 : 2.5 + r() * 4;
    P.body.play(c, 0.3);
  }

  // người đi theo nhóm: giữ vị trí cạnh người dẫn
  follow(P, dt) {
    const G = P.grp, L = G?.leader;
    if (!L || L.dead || L === P) { P.grp = null; this.resume(P); return true; }
    if (L.mode === 'act' || L.board || L.toDriver) {
      // người dẫn đã ngồi quán / lên xe: tự ghé chỗ trống gần đó hoặc tách nhóm
      P.grp = null; G.members = G.members.filter((m) => m !== P);
      P.mode = 'walk'; this.resume(P); this.peds.maybeJoin(P, 1);
      return true;
    }
    const fx = Math.sin(L.yaw), fz = Math.cos(L.yaw);
    const tx = L.x - fz * P.side - fx * P.back, tz = L.z + fx * P.side - fz * P.back;
    const dx = tx - P.x, dz = tz - P.z, d = Math.hypot(dx, dz);
    if (d > 30) { P.grp = null; this.resume(P); return true; }
    const lv = L.mode === 'walk' || L.mode === 'path' ? L.speed * (L.speedMul || 1) * (L.pace || 1) : 0;
    const v = d < 0.12 ? 0 : Math.min(d > 2.5 ? 3.2 : lv * 1.3 + 0.3, d / Math.max(dt, 1e-3));
    if (v > 0.05) {
      P.x += dx / d * v * dt; P.z += dz / d * v * dt;
      P.yaw = d > 0.4 ? Math.atan2(dx, dz) : L.yaw;
      const q = this.ctx.col.pushOut(P.x, P.z, 0.26, P.y + 0.2, P.y + 1.5); P.x = q.x; P.z = q.z;
      P.body.play(v > 2.3 ? 'run' : P.clip, 0.25, v > 2.3 ? 1 : Math.max(0.5, v / 1.3));
    } else {
      P.yaw = L.yaw;
      if (L.mode === 'waitCross') P.body.play('look', 0.3); else P.body.play('idle', 0.3);
    }
    P.crossing = L.crossing;
    return true;
  }

  // ---- phản ứng
  bumped(P, nx, nz) {
    const r = this.ctx.rng;
    this.stats.bumps++;
    P.bumpCd = 4;
    P.x += nx * 0.35; P.z += nz * 0.35;
    P.mode = 'react'; P.timer = 0.6; P.body.play('hit', 0.08);
    this.face(P, this.player.x, this.player.z);
    if (P.temper > 0.55) { P.next = 'argue'; this.setMood(P, 'angry', 10); this.say(P, SAY.bumpAngry, 'angry', true); }
    else { P.next = 'resume'; this.setMood(P, 'afraid', 5); this.say(P, SAY.bumpMild, 'afraid'); }
  }

  flee(P, fx, fz, panic = true) {
    const r = this.ctx.rng;
    P.slot && this.peds.leaveSlotNow?.(P);
    P.mode = 'flee'; P.tx = fx; P.tz = fz; P.timer = 5 + r() * 4; P.runV = 3.4 + r() * 1.2; P.wob = (r() - 0.5) * 0.6;
    P.crossing = false;
    if (P.grp) { const G = P.grp; G.members = G.members.filter((m) => m !== P); if (G.leader === P) for (const M of G.members) { M.grp = null; if (M.mode === 'follow' || M.mode === 'chat') this.flee(M, fx, fz, panic); } P.grp = null; }
    P.body.play('run', 0.15);
    this.setMood(P, panic ? 'panic' : 'afraid', 12);
    this.stats.flee++;
  }

  // đòn đánh của người chơi tại (x, z)
  strike({ x, z, power = 11, kind = 'punch' }) {
    const r = this.ctx.rng, pl = this.player;
    let victim = null, best = 1.15;
    for (const P of this.peds.list) {
      if (P.loading || P.dead || P.board || P.mode === 'down') continue;
      const d = Math.hypot(P.x - x, P.z - z);
      if (d < best) { best = d; victim = P; }
    }
    if (victim) {
      const P = victim;
      this.stats.hits++;
      P.slot && this.peds.leaveSlotNow?.(P);
      const guarded = P.mode === 'fight' && P.atkT <= 0 && r() < 0.3;
      this.ctx.onSfx?.('hit', P, kind, guarded);
      P.hp -= power * 2.2 * (guarded ? 0.35 : 1);
      const nx = P.x - pl.x, nz = P.z - pl.z, n = Math.hypot(nx, nz) || 1;
      P.x += nx / n * 0.45; P.z += nz / n * 0.45;
      this.face(P, pl.x, pl.z);
      if (P.grp) { const G = P.grp; G.members = G.members.filter((m) => m !== P); P.grp = null; for (const M of G.members) { if (M.grp === G) M.grp = null; this.react(M, x, z, 3); } }
      if (P.hp <= 0) {
        P.mode = 'down'; P.timer = 7 + r() * 4; P.body.play('down', 0.1); this.stats.downs++;
        this.setMood(P, 'afraid', 20); this.say(P, 'Ối…', 'afraid');
      } else {
        P.mode = 'react'; P.timer = 0.55; P.body.play('hit', 0.06); P.tx = pl.x; P.tz = pl.z;
        // người nóng tính đứng lại chửi (đánh trả ở hệ thống ẩu đả), người khác bỏ chạy
        if (P.mode === 'fight' || (P.temper > 0.72 && P.hp > 45 && r() < 0.7)) { P.next = 'fight'; this.setMood(P, 'angry', 20); if (P.mode !== 'fight') this.say(P, SAY.fight, 'angry', true); else if (r() < 0.55) this.say(P, SAY.fightHit, 'angry'); }
        else if (P.temper > 0.7 && P.hp > 50) { P.next = 'argue'; this.setMood(P, 'angry', 15); this.say(P, SAY.hitAngry, 'angry', true); }
        else { P.next = 'flee'; this.setMood(P, 'panic', 15); this.say(P, SAY.hitAfraid, 'panic', true); }
      }
    }
    // người xung quanh chứng kiến
    for (const Q of this.peds.list) {
      if (Q === victim || Q.loading || Q.dead || Q.board || Q.mode === 'down') continue;
      const d = Math.hypot(Q.x - x, Q.z - z);
      if (d > (victim ? 18 : 6)) continue;
      this.react(Q, x, z, d);
    }
    return victim;
  }

  // ---- ẩu đả: người nóng tính lao vào đánh trả người chơi
  startFight(P) {
    const r = this.ctx.rng;
    P.slot && this.peds.leaveSlotNow?.(P);
    if (P.grp) { const G = P.grp; G.members = G.members.filter((m) => m !== P); P.grp = null; }
    P.mode = 'fight'; P.timer = 14 + r() * 8; P.atkCd = 0.6 + r() * 0.5; P.atkT = 0; P.crossing = false;
    P.body.play('guard', 0.2);
    this.setMood(P, 'angry', 25);
    this.stats.fights++;
  }

  fight(P, dt, dp) {
    const r = this.ctx.rng, pl = this.player;
    P.timer -= dt; P.atkCd -= dt;
    // bỏ cuộc: đánh lâu, bị đánh đau, người chơi lên xe / chạy xa / bất tỉnh
    if (P.hp < 28 || pl.dead) { this.say(P, SAY.giveUp, 'afraid'); this.flee(P, pl.x, pl.z); return true; }
    if (P.timer <= 0 || dp > 18 || pl.inCar) { this.setMood(P, 'angry', 8); this.resume(P); return true; }
    this.face(P, pl.x, pl.z);
    if (P.atkT > 0) {
      // đang ra đòn: trúng ở giữa động tác nếu người chơi còn trong tầm
      const t0 = P.atkT; P.atkT -= dt;
      if (t0 > 0.3 && P.atkT <= 0.3 && dp < 1.25) {
        const kick = P.atk === 'kick';
        this.stats.npcHitsLanded++;
        this.ctx.hitPlayer?.({ amount: (kick ? 9 : 6) * (0.8 + r() * 0.5), x: P.x, z: P.z, kind: P.atk });
      }
      if (P.atkT <= 0) P.body.play('guard', 0.15);
      return true;
    }
    if (dp > 1.05) {
      // áp sát: chạy khi xa, bước khi gần
      const v = dp > 3 ? 3.4 : 1.6, dx = (pl.x - P.x) / dp, dz = (pl.z - P.z) / dp;
      P.x += dx * v * dt; P.z += dz * v * dt;
      const q = this.ctx.col.pushOut(P.x, P.z, 0.28, P.y + 0.2, P.y + 1.5); P.x = q.x; P.z = q.z;
      P.body.play(dp > 3 ? 'run' : 'walk', 0.2, dp > 3 ? 1 : 1.2);
      P.tauntT = (P.tauntT ?? 1.5) - dt;
      if (P.tauntT <= 0) { P.tauntT = 3 + r() * 3; this.say(P, dp > 6 ? SAY.fightTaunt : SAY.fight, 'angry'); }
    } else if (P.atkCd <= 0) {
      P.atk = r() < 0.65 ? 'punch' : 'kick';
      P.body.play(P.atk, 0.08);
      this.ctx.onSfx?.('swing', P, P.atk);
      P.atkT = P.atk === 'kick' ? 0.75 : 0.6; P.atkCd = 1.0 + r() * 0.9;
      this.stats.npcPunches++;
      if (r() < 0.3) this.say(P, pl.speed > 2.5 ? SAY.fightTaunt : SAY.fight, 'angry');
    } else P.body.play('guard', 0.2);
    return true;
  }

  // bị lôi khỏi xe (cướp xe): ngã, rồi chạy kêu cứu hoặc lao vào đánh lại
  jacked(P, fromX, fromZ) {
    const r = this.ctx.rng;
    this.stats.jacked++;
    P.mode = 'down'; P.timer = 1.4 + r() * 1.2; P.body.play('down', 0.1);
    P.revenge = P.temper > 0.6 && r() < 0.75;
    this.setMood(P, P.revenge ? 'angry' : 'panic', 20);
    this.say(P, P.revenge ? SAY.jackedAngry : SAY.jacked, P.revenge ? 'angry' : 'panic', true);
    for (const Q of this.peds.list) {
      if (Q === P || Q.loading || Q.dead || Q.board || Q.mode === 'down') continue;
      const d = Math.hypot(Q.x - fromX, Q.z - fromZ);
      if (d < 16) this.react(Q, fromX, fromZ, d);
    }
  }

  // bị xe người chơi đâm: (nx, nz) hướng văng, v tốc độ xe (m/s)
  carHit(P, nx, nz, v) {
    const r = this.ctx.rng;
    P.slot && this.peds.leaveSlotNow?.(P);
    if (P.grp) { const G = P.grp; G.members = G.members.filter((m) => m !== P); P.grp = null; for (const M of G.members) if (M.grp === G) M.grp = null; }
    this.stats.runOver++;
    this.ctx.onSfx?.('hit', P, 'car', false);
    const k = Math.min(3.5, 0.4 + v * 0.22);
    P.x += nx * k; P.z += nz * k;
    const q = this.ctx.col.pushOut(P.x, P.z, 0.3, P.y + 0.2, P.y + 1.5); P.x = q.x; P.z = q.z;
    P.hp -= v * 9;
    if (v > 3.5 || P.hp <= 0) {
      P.mode = 'down'; P.timer = 5 + r() * 5 + v * 0.3; P.body.play('down', 0.06); this.stats.downs++;
      P.revenge = v < 6 && P.temper > 0.75 && P.hp > 30;
      this.setMood(P, 'afraid', 20); this.say(P, SAY.runOver, 'panic');
    } else {
      // quệt nhẹ: lảo đảo rồi chửi / bỏ đi
      P.mode = 'react'; P.timer = 0.6; P.body.play('hit', 0.06); this.face(P, P.x - nx, P.z - nz);
      P.next = P.temper > 0.55 ? 'argue' : 'flee'; P.tx = P.x - nx; P.tz = P.z - nz;
      this.setMood(P, P.next === 'argue' ? 'angry' : 'afraid', 10); this.say(P, P.next === 'argue' ? SAY.bumpAngry : SAY.bumpMild, P.next === 'argue' ? 'angry' : 'afraid');
    }
    for (const Q of this.peds.list) {
      if (Q === P || Q.loading || Q.dead || Q.board || Q.mode === 'down' || Q.mode === 'fight') continue;
      const d = Math.hypot(Q.x - P.x, Q.z - P.z);
      if (d < (v > 3.5 ? 20 : 7)) { this.react(Q, P.x, P.z, d); if (v > 3.5 && r() < 0.15) this.say(Q, SAY.carWitness, 'panic'); }
    }
  }

  // phản ứng của người chứng kiến: gần thì sợ co người rồi chạy, xa thì chạy / quay video / đứng nhìn
  react(Q, x, z, d) {
    const r = this.ctx.rng;
    if (Q.mode === 'flee' || Q.mode === 'cower' || Q.mode === 'react' || Q.mode === 'argue' || Q.mode === 'fight') return;
    if (Q.slot && Q.slot.vendor) { Q.body.play('look', 0.3); Q.yaw = Math.atan2(x - Q.x, z - Q.z); this.setMood(Q, 'afraid', 8); return; }
    Q.slot && this.peds.leaveSlotNow?.(Q);
    Q.tx = x; Q.tz = z;
    const u = r();
    if (d < 4.5) { Q.mode = 'cower'; Q.timer = 1.2 + r() * 1.5; Q.body.play('cower', 0.15); this.setMood(Q, 'afraid', 12); if (u < 0.4) this.say(Q, SAY.hitAfraid, 'afraid'); }
    else if (u < 0.45) { this.flee(Q, x, z, true); if (r() < 0.3) this.say(Q, SAY.witness, 'panic'); }
    else if (u < 0.7 && Q.temper < 0.8) { Q.mode = 'film'; Q.timer = 5 + r() * 5; Q.body.play('phone', 0.3); this.face(Q, x, z); this.stats.film++; this.setMood(Q, 'normal', 1); if (r() < 0.3) this.say(Q, SAY.film, 'normal'); }
    else { Q.mode = 'stare'; Q.timer = 3 + r() * 4; Q.body.play('look', 0.3); this.face(Q, x, z); this.setMood(Q, 'afraid', 8); if (r() < 0.3) this.say(Q, SAY.witness, 'afraid'); }
  }

  report() {
    const by = { act: {}, mode: {}, mood: {}, cat: {} };
    for (const P of this.peds.list) {
      if (P.loading || P.dead) continue;
      for (const [k, v] of [['act', P.act], ['mode', P.mode], ['mood', P.mood], ['cat', P.cat]]) if (v) by[k][v] = (by[k][v] || 0) + 1;
    }
    return { ...by, stats: this.stats, groupsNow: new Set(this.peds.list.filter((P) => P.grp && !P.dead).map((P) => P.grp)).size };
  }
}
