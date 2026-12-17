// ==========================================================================
// مولّد رمز QR — مكتوب هنا، بلا مكتبة ولا خدمة خارجية.
//
// السبب: رابط صفحة العميل لا يجوز أن يمرّ على موقع طرف ثالث ليحوّله إلى رمز،
// ولا نريد صورة تحمل علامة أحد. الكود هنا يحوّل النصّ إلى مصفوفة نقاط، ثم
// يرسمها على canvas بالمقاس والهوامش التي نريد.
//
// الوضع: بايت، ومستوى تصحيح M، إصدارات 1 إلى 10 (حتى ٢١٣ بايت، ورابط الصفحة
// نحو ٤٧). كافٍ لرابط، ومكتوب بالكامل حتى يمكن التحقق منه.
// ==========================================================================

const ECC_M = {
  1: { ec: 10, groups: [[1, 16]] },
  2: { ec: 16, groups: [[1, 28]] },
  3: { ec: 26, groups: [[1, 44]] },
  4: { ec: 18, groups: [[2, 32]] },
  5: { ec: 24, groups: [[2, 43]] },
  6: { ec: 16, groups: [[4, 27]] },
  7: { ec: 18, groups: [[4, 31]] },
  8: { ec: 22, groups: [[2, 38], [2, 39]] },
  9: { ec: 22, groups: [[3, 36], [2, 37]] },
  10: { ec: 26, groups: [[4, 43], [1, 44]] },
};

const ALIGN = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
  6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
};

// ---------------------------------------------------------------- حساب GF(256)
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) EXP[i] = EXP[i - 255];
})();

const mul = (a, b) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

const rsGenerator = (degree) => {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= mul(poly[j], EXP[i]);
    }
    poly = next;
  }
  return poly;
};

const rsRemainder = (data, degree) => {
  const gen = rsGenerator(degree);
  const result = new Array(degree).fill(0);
  for (const byte of data) {
    const factor = byte ^ result[0];
    result.shift();
    result.push(0);
    for (let i = 0; i < degree; i += 1) result[i] ^= mul(gen[i + 1], factor);
  }
  return result;
};

// ---------------------------------------------------------------- الترميز
const capacityBytes = (version) => {
  const spec = ECC_M[version];
  let dataCodewords = 0;
  for (const [blocks, size] of spec.groups) dataCodewords += blocks * size;
  // ثلاثة بتات للوضع وأربعة للعدّ (8 بتات حتى الإصدار 9، و16 بعده)
  const countBits = version < 10 ? 8 : 16;
  return Math.floor((dataCodewords * 8 - 4 - countBits) / 8);
};

const pickVersion = (length) => {
  for (let version = 1; version <= 10; version += 1) {
    if (capacityBytes(version) >= length) return version;
  }
  return 0;
};

const buildCodewords = (bytes, version) => {
  const spec = ECC_M[version];
  const countBits = version < 10 ? 8 : 16;
  const bits = [];
  const push = (value, length) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, countBits);
  for (const byte of bytes) push(byte, 8);

  let totalData = 0;
  for (const [blocks, size] of spec.groups) totalData += blocks * size;
  const capacityBits = totalData * 8;
  const terminator = Math.min(4, capacityBits - bits.length);
  for (let i = 0; i < terminator; i += 1) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let value = 0;
    for (let j = 0; j < 8; j += 1) value = (value << 1) | bits[i + j];
    data.push(value);
  }
  const pads = [0xec, 0x11];
  let index = 0;
  while (data.length < totalData) {
    data.push(pads[index % 2]);
    index += 1;
  }

  // تقسيم إلى كتل، ثم حساب التصحيح، ثم التشابك
  const blocks = [];
  let offset = 0;
  for (const [count, size] of spec.groups) {
    for (let i = 0; i < count; i += 1) {
      const chunk = data.slice(offset, offset + size);
      offset += size;
      blocks.push({ data: chunk, ec: rsRemainder(chunk, spec.ec) });
    }
  }
  const out = [];
  const maxData = Math.max(...blocks.map((block) => block.data.length));
  for (let i = 0; i < maxData; i += 1) {
    for (const block of blocks) if (i < block.data.length) out.push(block.data[i]);
  }
  for (let i = 0; i < spec.ec; i += 1) {
    for (const block of blocks) out.push(block.ec[i]);
  }
  return out;
};

// ---------------------------------------------------------------- المصفوفة
const createMatrix = (version) => {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Array(size).fill(null));
  const reserved = Array.from({ length: size }, () => new Array(size).fill(false));

  const set = (row, col, value, reserve = true) => {
    if (row < 0 || col < 0 || row >= size || col >= size) return;
    modules[row][col] = value;
    if (reserve) reserved[row][col] = true;
  };

  // أنماط التثبيت الثلاثة
  const finder = (row, col) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        // المربّع 7×7 وحده، وما حوله فاصل أبيض
        const inside = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const edge = inside && (r === 0 || r === 6 || c === 0 || c === 6);
        const core = inside && r >= 2 && r <= 4 && c >= 2 && c <= 4;
        set(rr, cc, edge || core ? 1 : 0);
      }
    }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);

  // التوقيت
  for (let i = 8; i < size - 8; i += 1) {
    set(6, i, i % 2 === 0 ? 1 : 0);
    set(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // أنماط المحاذاة
  const centers = ALIGN[version];
  for (const row of centers) {
    for (const col of centers) {
      if ((row === 6 && col === 6) || (row === 6 && col === size - 7) || (row === size - 7 && col === 6)) continue;
      for (let r = -2; r <= 2; r += 1) {
        for (let c = -2; c <= 2; c += 1) {
          const edge = Math.abs(r) === 2 || Math.abs(c) === 2;
          const center = r === 0 && c === 0;
          set(row + r, col + c, edge || center ? 1 : 0);
        }
      }
    }
  }

  // المربّع الداكن
  set(size - 8, 8, 1);

  // حجز أماكن معلومات النسخة
  if (version >= 7) {
    for (let i = 0; i < 6; i += 1) {
      for (let j = 0; j < 3; j += 1) {
        reserved[size - 11 + j][i] = true;
        reserved[i][size - 11 + j] = true;
      }
    }
  }
  // حجز أماكن معلومات التنسيق
  for (let i = 0; i < 9; i += 1) {
    if (!reserved[8][i]) { reserved[8][i] = true; modules[8][i] = 0; }
    if (!reserved[i][8]) { reserved[i][8] = true; modules[i][8] = 0; }
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8][size - 1 - i] = true;
    modules[8][size - 1 - i] = 0;
    reserved[size - 1 - i][8] = true;
    modules[size - 1 - i][8] = 0;
  }

  return { modules, reserved, size };
};

const placeData = (matrix, codewords) => {
  const { modules, reserved, size } = matrix;
  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  const bitAt = (index) => (index < totalBits ? (codewords[index >> 3] >> (7 - (index & 7))) & 1 : 0);
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1;
    for (let step = 0; step < size; step += 1) {
      const row = upward ? size - 1 - step : step;
      for (let k = 0; k < 2; k += 1) {
        const c = col - k;
        if (reserved[row][c]) continue;
        modules[row][c] = bitAt(bitIndex);
        bitIndex += 1;
      }
    }
    upward = !upward;
  }
};

const MASKS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

const applyMask = (matrix, maskIndex) => {
  const { modules, reserved, size } = matrix;
  const mask = MASKS[maskIndex];
  const out = modules.map((row) => row.slice());
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (reserved[r][c]) continue;
      if (mask(r, c)) out[r][c] = out[r][c] ? 0 : 1;
    }
  }
  return out;
};

const penalty = (grid) => {
  const size = grid.length;
  let score = 0;
  // 1) خمس وحدات متتالية بنفس اللون
  for (let i = 0; i < size; i += 1) {
    let runRow = 1;
    let runCol = 1;
    for (let j = 1; j < size; j += 1) {
      runRow = grid[i][j] === grid[i][j - 1] ? runRow + 1 : 1;
      runCol = grid[j][i] === grid[j - 1][i] ? runCol + 1 : 1;
      if (runRow === 5) score += 3;
      else if (runRow > 5) score += 1;
      if (runCol === 5) score += 3;
      else if (runCol > 5) score += 1;
    }
  }
  // 2) مربّعات 2×2
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
    }
  }
  // 3) أنماط تشبه أنماط التثبيت
  const pattern = [1, 0, 1, 1, 1, 0, 1];
  const hasPattern = (line, start) => {
    for (let i = 0; i < 7; i += 1) if (line[start + i] !== pattern[i]) return false;
    return true;
  };
  for (let i = 0; i < size; i += 1) {
    const row = grid[i];
    const col = grid.map((r) => r[i]);
    for (let j = 0; j <= size - 7; j += 1) {
      if (hasPattern(row, j)) {
        const before = row.slice(Math.max(0, j - 4), j).every((v) => v === 0);
        const after = row.slice(j + 7, j + 11).every((v) => v === 0);
        if (before || after) score += 40;
      }
      if (hasPattern(col, j)) {
        const before = col.slice(Math.max(0, j - 4), j).every((v) => v === 0);
        const after = col.slice(j + 7, j + 11).every((v) => v === 0);
        if (before || after) score += 40;
      }
    }
  }
  // 4) نسبة السواد
  let dark = 0;
  for (const row of grid) for (const v of row) if (v) dark += 1;
  const ratio = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(ratio - 50) / 5) * 10;
  return score;
};

const formatBits = (maskIndex) => {
  // مستوى M = 00
  const data = (0b00 << 3) | maskIndex;
  let value = data << 10;
  const generator = 0b10100110111;
  let temp = value;
  for (let i = 14; i >= 10; i -= 1) {
    if ((temp >> i) & 1) temp ^= generator << (i - 10);
  }
  return ((data << 10) | temp) ^ 0b101010000010010;
};

const versionBits = (version) => {
  let value = version << 12;
  const generator = 0b1111100100101;
  let temp = value;
  for (let i = 17; i >= 12; i -= 1) {
    if ((temp >> i) & 1) temp ^= generator << (i - 12);
  }
  return (version << 12) | temp;
};

const drawFormat = (grid, maskIndex) => {
  const size = grid.length;
  const bits = formatBits(maskIndex);
  const bit = (i) => (bits >> i) & 1;
  // النسخة الأولى: عمود ٨ صاعدًا، ثم صفّ ٨
  for (let i = 0; i <= 5; i += 1) grid[i][8] = bit(i);
  grid[7][8] = bit(6);
  grid[8][8] = bit(7);
  grid[8][7] = bit(8);
  for (let i = 9; i <= 14; i += 1) grid[8][14 - i] = bit(i);
  // النسخة الثانية: أسفل العمود ٨، ثم آخر الصفّ ٨
  for (let i = 0; i <= 7; i += 1) grid[8][size - 1 - i] = bit(i);
  for (let i = 8; i <= 14; i += 1) grid[size - 15 + i][8] = bit(i);
  grid[size - 8][8] = 1;
};

const drawVersion = (grid, version) => {
  if (version < 7) return;
  const size = grid.length;
  const bits = versionBits(version);
  for (let i = 0; i < 18; i += 1) {
    const value = (bits >> i) & 1;
    const row = Math.floor(i / 3);
    const col = i % 3;
    grid[size - 11 + col][row] = value;
    grid[row][size - 11 + col] = value;
  }
};

// المصفوفة النهائية: 1 أسود، 0 أبيض
export const qrMatrix = (text) => {
  const bytes = Array.from(new TextEncoder().encode(String(text)));
  const version = pickVersion(bytes.length);
  if (!version) throw new Error("too_long");
  const codewords = buildCodewords(bytes, version);
  const base = createMatrix(version);
  placeData(base, codewords);

  let best = null;
  for (let mask = 0; mask < 8; mask += 1) {
    const grid = applyMask(base, mask);
    drawFormat(grid, mask);
    drawVersion(grid, version);
    const score = penalty(grid);
    if (!best || score < best.score) best = { grid, score };
  }
  return best.grid.map((row) => row.map((value) => (value ? 1 : 0)));
};

// ---------------------------------------------------------------- الرسم
export const drawQr = (canvas, text, options = {}) => {
  const grid = qrMatrix(text);
  const modules = grid.length;
  const quiet = options.quiet == null ? 4 : options.quiet;
  const size = options.size || 640;
  const total = modules + quiet * 2;
  const scale = Math.max(1, Math.floor(size / total));
  const pixels = total * scale;

  canvas.width = pixels;
  canvas.height = pixels;
  const context = canvas.getContext("2d");
  context.fillStyle = options.light || "#ffffff";
  context.fillRect(0, 0, pixels, pixels);
  context.fillStyle = options.dark || "#141018";
  for (let r = 0; r < modules; r += 1) {
    for (let c = 0; c < modules; c += 1) {
      if (grid[r][c]) context.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
    }
  }
  return canvas;
};
