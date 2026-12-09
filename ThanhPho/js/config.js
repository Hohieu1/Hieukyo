// Hằng số dùng chung. Đơn vị: mét, giây, độ cao y hướng lên.

export const SIM_HZ = 60;
export const GRAVITY = 22;                 // gia tốc rơi (m/s²) — hơi mạnh hơn thật cho cảm giác chắc chân

export const PLAYER = {
  radius: 0.35,
  height: 1.8,
  stepHeight: 0.45,                         // bậc cao nhất bước lên được không cần nhảy
  walk: 1.7,                                // tốc độ (m/s)
  run: 4.2,
  sprint: 6.6,
  accel: 14,                                // tăng tốc trên mặt đất
  airAccel: 3,
  turnRate: 10,                             // tốc độ xoay người theo hướng đi
  jumpSpeed: 6.4,
  climbMin: 0.6,                            // leo mép: độ cao mép so với chân
  climbMax: 2.3,
  climbTime: 0.6,
  fallDamageFrom: 7,                        // rơi cao hơn (m) thì mất máu
};

export const STATS = {
  maxHealth: 100,
  healthRegen: 1.2,                         // máu/giây khi không bị đánh 8 giây
  baseStamina: 100,
  sprintDrain: 9,                           // thể lực/giây khi chạy nhanh (giảm theo kỹ năng Thể lực)
  runDrain: 0,                              // chạy thường không tốn sức
  regen: 14,
  jumpCost: 6,
  punchCost: 5,
  kickCost: 9,
  windedUntil: 20,                          // cạn sức thì phải hồi tới mức này mới chạy nhanh tiếp
};

// kỹ năng 0–100, tăng dần khi luyện; mỗi mốc ảnh hưởng chỉ số thật
export const SKILLS = {
  stamina: { name: 'Thể lực', perMeterSprint: 0.004 },   // +thể lực tối đa, chạy nhanh đỡ tốn sức
  strength: { name: 'Sức mạnh', perHit: 0.6 },           // +lực đấm / đá
};

export const TIME = {
  dayMinutes: 24,                           // 1 ngày trong game = 24 phút thật (1 giờ game = 1 phút)
  startHour: 9,
};

export const QUALITY = {
  high: { pixelRatio: 2, shadow: 2048, shadowRange: 70, fogFar: 900 },
  low: { pixelRatio: 1.25, shadow: 1024, shadowRange: 45, fogFar: 650 },
};
