// Kích thước thế giới dùng chung cho mọi module (tách riêng để tránh vòng lặp import).
export const WORLD = 1152;      // cạnh bản đồ (đơn vị) — diện tích gấp ~20 lần bản đồ cũ 256×256
export const HALF = WORLD / 2;
export const CS = 2;            // khoảng cách lưới độ cao
export const CHUNK = 128;       // kích thước một vùng (địa hình, cây, đá…) để cắt bớt phần không nhìn thấy
