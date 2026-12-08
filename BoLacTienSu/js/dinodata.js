// Tự sinh bởi tools/dinobuild/gamedata.py — không sửa tay.
// length: chiều dài thật (m); scale: nhân vào mô hình GLB để ra kích thước thật; hip: chiều cao hông ở cỡ dựng.
export const DINOS = {
  raptor: {"name": "Raptor", "family": "theropod", "diet": "thịt", "plan": "biped", "length": 3.1, "scale": 1.0, "hip": 0.9, "clips": ["idle", "walk", "run", "bite", "pounce", "eat", "roar", "hurt", "sleep", "dead"]},
  trex: {"name": "Khủng long bạo chúa", "family": "theropod", "diet": "thịt", "plan": "biped", "length": 12.3, "scale": 4.1375, "hip": 1.0, "clips": ["bite", "dead", "eat", "hurt", "idle", "pounce", "roar", "run", "sleep", "walk"]},
  spinosaurus: {"name": "Spinosaurus", "family": "theropod", "diet": "cá", "plan": "biped", "length": 15, "scale": 3.6355, "hip": 1.0, "clips": ["bite", "dead", "eat", "hurt", "idle", "pounce", "roar", "run", "sleep", "walk"]},
  parasaurolophus: {"name": "Parasaurolophus", "family": "hadrosaur", "diet": "cỏ", "plan": "biped", "length": 9.5, "scale": 2.7576, "hip": 1.0, "clips": ["bite", "dead", "eat", "hurt", "idle", "pounce", "roar", "run", "sleep", "walk"]},
  triceratops: {"name": "Triceratops", "family": "ceratopsian", "diet": "cỏ", "plan": "quad", "length": 9, "scale": 3.0847, "hip": 1.0, "clips": ["attack", "dead", "eat", "hurt", "idle", "roar", "run", "sleep", "walk"], "attack": "horns"},
  stegosaurus: {"name": "Stegosaurus", "family": "stegosaur", "diet": "cỏ", "plan": "quad", "length": 9, "scale": 2.5681, "hip": 1.0, "clips": ["attack", "dead", "eat", "hurt", "idle", "roar", "run", "sleep", "walk"], "attack": "tail"},
  ankylosaurus: {"name": "Ankylosaurus", "family": "ankylosaur", "diet": "cỏ", "plan": "quad", "length": 7, "scale": 1.798, "hip": 1.0, "clips": ["attack", "dead", "eat", "hurt", "idle", "roar", "run", "sleep", "walk"], "attack": "tail"},
  brachiosaurus: {"name": "Brachiosaurus", "family": "sauropod", "diet": "cỏ", "plan": "quad", "length": 22, "scale": 5.4241, "hip": 1.0, "clips": ["attack", "dead", "eat", "hurt", "idle", "roar", "run", "sleep", "walk"], "attack": "stomp"},
  pteranodon: {"name": "Pteranodon", "family": "pterosaur", "diet": "cá", "plan": "ptero", "length": 1.8, "scale": 1.9118, "hip": 0.42, "clips": ["dead", "eat", "fly", "glide", "hurt", "idle", "roar", "sleep", "walk"], "span": 6.5},
  velociraptor: {"name": "Velociraptor", "family": "theropod", "diet": "thịt", "plan": "biped", "length": 2.0, "scale": 0.6489, "hip": 1.0, "clips": ["bite", "dead", "eat", "hurt", "idle", "pounce", "roar", "run", "sleep", "walk"]},
  deinonychus: {"name": "Deinonychus", "family": "theropod", "diet": "thịt", "plan": "biped", "length": 3.4, "scale": 1.0333, "hip": 1.0, "clips": ["bite", "dead", "eat", "hurt", "idle", "pounce", "roar", "run", "sleep", "walk"]},
  troodon: {"name": "Troodon", "family": "theropod", "diet": "thịt", "plan": "biped", "length": 2.4, "scale": 0.7975, "hip": 1.0, "clips": ["bite", "dead", "eat", "hurt", "idle", "pounce", "roar", "run", "sleep", "walk"]},
  compsognathus: {"name": "Compsognathus", "family": "theropod", "diet": "thịt", "plan": "biped", "length": 1.0, "scale": 0.2995, "hip": 1.0, "clips": ["bite", "dead", "eat", "hurt", "idle", "pounce", "roar", "run", "sleep", "walk"]},
};
