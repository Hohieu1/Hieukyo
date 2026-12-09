// Kích thước thế giới dùng chung cho mọi module (tách riêng để tránh vòng lặp import).
export const WORLD = 1792;      // cạnh bản đồ (đơn vị): 1,8 km × 1,8 km
export const HALF = WORLD / 2;
export const CS = 2;            // khoảng cách lưới độ cao
export const CHUNK = 128;       // kích thước một vùng (địa hình, cây, đá…) để cắt bớt phần không nhìn thấy
