// Chỉ số nhân vật: máu, thể lực, kỹ năng (tăng khi luyện) và tiền.
import { STATS, SKILLS } from '../config.js';

export class Stats {
  constructor(bus) {
    this.bus = bus;
    this.health = STATS.maxHealth;
    this.stamina = STATS.baseStamina;
    this.skills = { stamina: 0, strength: 0 };
    this.money = 500000;            // tiền mặt (đồng)
    this.bank = 2000000;            // tài khoản ngân hàng
    this.food = 80;                 // no / đói (0–100): giảm dần, ăn ở quán để tăng
    this.hungryTold = false;
    this.winded = false;
    this.sinceHurt = 99;
  }

  get maxHealth() { return STATS.maxHealth; }
  get maxStamina() { return STATS.baseStamina + this.skills.stamina * 0.8; }   // tối đa 180 khi kỹ năng 100
  get strength() { return 1 + this.skills.strength / 100; }                    // nhân lực đánh, tối đa x2
  get alive() { return this.health > 0; }

  canSprint() { return !this.winded && this.stamina > 0; }

  // sprinting: đang chạy nhanh; meters: quãng vừa chạy nhanh (để luyện kỹ năng)
  update(dt, { sprinting, moving, meters }) {
    if (!this.alive) return;
    const ms = this.maxStamina;
    if (sprinting) {
      // kỹ năng Thể lực giảm mức tiêu hao tới 45%
      this.stamina -= STATS.sprintDrain * (1 - this.skills.stamina * 0.0045) * dt;
      this.train('stamina', meters * SKILLS.stamina.perMeterSprint);
    } else {
      this.stamina += STATS.regen * (moving ? 0.7 : 1) * (this.food < 15 ? 0.45 : 1) * dt;
    }
    if (this.stamina <= 0) { this.stamina = 0; this.winded = true; }
    if (this.winded && this.stamina >= STATS.windedUntil) this.winded = false;
    this.stamina = Math.min(ms, this.stamina);
    // đói dần: no → đói sau khoảng 25 phút chơi; đói lả thì mất máu chậm
    this.food = Math.max(0, this.food - dt / 15);
    if (this.food < 15 && !this.hungryTold) { this.hungryTold = true; this.bus?.emit('hungry', {}); }
    if (this.food > 30) this.hungryTold = false;
    if (this.food <= 0) this.health = Math.max(1, this.health - 0.15 * dt);
    this.sinceHurt += dt;
    if (this.sinceHurt > 8 && this.food > 0 && this.health < this.maxHealth) this.health = Math.min(this.maxHealth, this.health + STATS.healthRegen * dt);
  }

  spend(n) { if (this.stamina < n * 0.5) return false; this.stamina = Math.max(0, this.stamina - n); return true; }

  hurt(n, why) {
    if (!this.alive || n <= 0) return;
    this.health = Math.max(0, this.health - n);
    this.sinceHurt = 0;
    this.bus?.emit('hurt', { amount: n, why });
    if (!this.alive) this.bus?.emit('died', { why });
  }

  train(k, amt) {
    const before = Math.floor(this.skills[k]);
    this.skills[k] = Math.min(100, this.skills[k] + amt);
    const after = Math.floor(this.skills[k]);
    if (after > before && after % 5 === 0) this.bus?.emit('skill', { key: k, name: SKILLS[k].name, level: after });
  }

  revive() { this.health = this.maxHealth * 0.6; this.stamina = this.maxStamina; this.winded = false; this.sinceHurt = 0; }

  // ăn / uống: food (no), hp (máu), st (thể lực)
  eat({ food = 0, hp = 0, st = 0 }) {
    this.food = Math.min(100, this.food + food);
    this.health = Math.min(this.maxHealth, this.health + hp);
    this.stamina = Math.min(this.maxStamina, this.stamina + st);
    if (st > 0) this.winded = false;
  }

  pay(n) { if (!(n >= 0) || this.money < n) return false; this.money -= n; return true; }

  toJSON() { return { health: this.health, stamina: this.stamina, skills: this.skills, money: this.money, bank: this.bank, food: this.food }; }
  load(d) {
    if (!d) return;
    if (Number.isFinite(d.health)) this.health = Math.max(1, d.health);
    if (Number.isFinite(d.stamina)) this.stamina = d.stamina;
    if (d.skills) for (const k of Object.keys(this.skills)) if (Number.isFinite(d.skills[k])) this.skills[k] = Math.min(100, Math.max(0, d.skills[k]));
    if (Number.isFinite(d.money)) this.money = d.money;
    if (Number.isFinite(d.bank)) this.bank = d.bank;
    if (Number.isFinite(d.food)) this.food = d.food;
  }
}
