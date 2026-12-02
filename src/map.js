import { size, terrain, canPlace, units } from "./world.js";

export const icons = {
  house: "🏠",
  farm: "🌾",
  wood: "🪓",
  well: "💧",
  stone: "⛏",
  store: "📦",
  bakery: "🥖",
  market: "⚖",
  school: "📖",
  decor: "🌷",
  castle: "🏰",
  barracks: "🛡",
  wall: "▦",
  tower: "🔭",
  smith: "⚒",
  hospital: "✚",
};
const tile = 32;
const random = (x, y, i = 0) =>
  (((Math.imul(x + 311, 374761393) ^
    Math.imul(y + 151, 668265263) ^
    Math.imul(i + 11, 1597334677)) >>>
    0) %
    997) /
  997;
function rect(c, x, y, w, h, color) {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), w, h);
}
function polygon(c, points, color) {
  c.fillStyle = color;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
}
function tree(c, x, y, s) {
  rect(c, x + 3 * s, y + 10 * s, 3 * s, 5 * s, "#625235");
  polygon(
    c,
    [
      [x - 3 * s, y + 12 * s],
      [x + 5 * s, y - 1 * s],
      [x + 13 * s, y + 12 * s],
    ],
    "#315b38",
  );
  polygon(
    c,
    [
      [x - 2 * s, y + 9 * s],
      [x + 5 * s, y - 3 * s],
      [x + 11 * s, y + 9 * s],
    ],
    "#4e7942",
  );
  polygon(
    c,
    [
      [x + 1 * s, y + 6 * s],
      [x + 5 * s, y - 3 * s],
      [x + 7 * s, y + 6 * s],
    ],
    "#628647",
  );
}
function landscape(c, x, y, paintX, paintY) {
  const t = terrain(x, y),
    r = random(x, y);
  const palette = {
    grass: ["#a8b96d", "#a4b66a", "#a9ba70", "#a1b369"],
    forest: ["#829b59", "#849d59"],
    road: ["#c8ae78", "#cbb682"],
    water: ["#6ca7a9", "#70adb0"],
    mountain: ["#9aa680", "#9ca688"],
  }[t];
  rect(c, paintX, paintY, tile, tile, palette[Math.floor(r * palette.length)]);
  if (t === "grass") {
    for (let i = 0; i < 4; i++) {
      const dx = 2 + Math.floor(random(x, y, i + 2) * 26),
        dy = 2 + Math.floor(random(x, y, i + 8) * 26);
      rect(c, paintX + dx, paintY + dy, 2, 1, i === 0 ? "#c3c784" : "#8b9e57");
      if (i === 0 && r > 0.74)
        rect(
          c,
          paintX + dx + 1,
          paintY + dy - 1,
          2,
          2,
          r > 0.9 ? "#f4e4a1" : "#b79281",
        );
    }
  }
  if (t === "road") {
    rect(c, paintX + 5, paintY + 8, 3, 2, "#e0c694");
    rect(c, paintX + 23, paintY + 23, 4, 2, "#ad945e");
    if (y === 8 && x <= 5 && x >= 1)
      for (let i = 1; i < 32; i += 6)
        rect(c, paintX + i, paintY + 3, 2, 26, "#af8956");
  }
  if (t === "water") {
    rect(c, paintX + 4 + r * 12, paintY + 7 + r * 7, 9, 1, "#a9d0c7");
    rect(c, paintX + 8 + r * 10, paintY + 22, 12, 1, "#91c3bf");
  }
  if (t === "forest") {
    tree(c, paintX + 6, paintY + 6, 1.02);
    tree(c, paintX + 17, paintY + 14, 1.08);
    if (r > 0.45) tree(c, paintX + 4, paintY + 20, 0.75);
  }
  if (t === "mountain") {
    const peak = paintX + 12 + r * 7;
    polygon(
      c,
      [
        [paintX + 1, paintY + 29],
        [peak, paintY + 4],
        [paintX + 31, paintY + 29],
      ],
      "#758179",
    );
    polygon(
      c,
      [
        [peak, paintY + 4],
        [peak + 4, paintY + 29],
        [paintX + 1, paintY + 29],
      ],
      "#aeb5a0",
    );
    polygon(
      c,
      [
        [peak, paintY + 4],
        [peak - 6, paintY + 14],
        [peak, paintY + 12],
        [peak + 5, paintY + 15],
      ],
      "#dedccb",
    );
  }
}
const roofs = {
  house: "#a15b49",
  wood: "#855a3b",
  stone: "#6d7770",
  store: "#ae824c",
  bakery: "#b97d46",
  market: "#517984",
  school: "#7274a0",
  barracks: "#9d5e54",
  smith: "#626a73",
  hospital: "#96768d",
};
function building(c, b, time) {
  const x = b.x * tile,
    y = b.y * tile;
  rect(c, x + 3, y + 24, 28, 6, "#738b52");
  if (b.remaining && !b.upgrading) {
    rect(c, x + 4, y + 8, 24, 18, "#c8a66d");
    for (let i = 5; i < 30; i += 7) rect(c, x + i, y + 7, 2, 20, "#805b3b");
    rect(c, x + 4, y + 17, 26, 2, "#805b3b");
    rect(c, x + 4 + (Math.floor(time * 10) % 20), y + 4, 5, 3, "#ecd6a1");
    return;
  }
  switch (b.kind) {
    case "farm":
      rect(c, x + 2, y + 4, 28, 25, "#80633c");
      for (let i = 5; i < 28; i += 6) {
        rect(c, x + i, y + 6, 3, 20, "#bea354");
        for (let j = 7; j < 26; j += 5)
          rect(c, x + i - 1, y + j, 5, 2, "#d7c170");
      }
      break;
    case "decor":
      rect(c, x + 5, y + 7, 22, 19, "#675743");
      for (let i = 0; i < 8; i++) {
        const dx = 8 + (i % 4) * 5,
          dy = i < 4 ? 10 : 17;
        rect(c, x + dx, y + dy + 2, 2, 4, "#699751");
        rect(
          c,
          x + dx - 1,
          y + dy,
          4,
          3,
          ["#df867c", "#f6d483", "#dca9ba"][i % 3],
        );
      }
      break;
    case "well":
      rect(c, x + 7, y + 14, 18, 12, "#aea48d");
      rect(c, x + 9, y + 15, 14, 6, "#527e83");
      rect(c, x + 7, y + 8, 3, 12, "#765837");
      rect(c, x + 22, y + 8, 3, 12, "#765837");
      polygon(
        c,
        [
          [x + 4, y + 11],
          [x + 15, y + 4],
          [x + 28, y + 11],
        ],
        "#835b46",
      );
      break;
    case "wall":
    case "tower":
    case "castle": {
      const top = b.kind === "wall" ? 15 : b.kind === "castle" ? 7 : 5;
      rect(c, x + 4, y + top, 24, 28 - top, "#b5b0a1");
      rect(c, x + 19, y + top, 9, 28 - top, "#899188");
      for (let i = 4; i < 27; i += 7)
        rect(c, x + i, y + top - 3, 4, 4, "#b5b0a1");
      rect(c, x + 13, y + 20, 5, 8, "#5d655e");
      if (b.kind !== "wall") {
        rect(c, x + 15, y + 1, 1, 8, "#696357");
        rect(c, x + 16, y + 1, 8, 4, "#bc6452");
      }
      break;
    }
    default:
      rect(c, x + 5, y + 12, 23, 15, "#e4cf9d");
      rect(c, x + 22, y + 12, 6, 15, "#bb996f");
      polygon(
        c,
        [
          [x + 2, y + 15],
          [x + 14, y + 3],
          [x + 31, y + 15],
        ],
        roofs[b.kind],
      );
      rect(c, x + 13, y + 20, 5, 7, "#795e44");
      rect(c, x + 7, y + 17, 4, 4, "#617e7a");
      rect(c, x + 21, y + 17, 4, 4, "#617e7a");
      if (b.kind === "market")
        for (let i = 4; i < 27; i += 5) rect(c, x + i, y + 14, 3, 5, "#fff0ba");
      if (b.kind === "hospital") {
        rect(c, x + 13, y + 8, 6, 2, "#f4e5cf");
        rect(c, x + 15, y + 6, 2, 6, "#f4e5cf");
      }
  }
  if (b.level > 1)
    for (let i = 0; i < b.level; i++)
      rect(c, x + 4 + i * 4, y + 29, 3, 2, "#f6dc90");
  if (b.upgrading)
    rect(c, x + 3, y + 4, 26 * Math.min(1, b.remaining / 20), 2, "#e5bb65");
}
function person(c, x, y, time, color, type, hit = 0) {
  const step = Math.floor(time * 7 + x) % 2;
  rect(c, x - 4, y + 3, 8, 3, "#657851");
  rect(c, x - 2, y - 5, 5, 5, "#e5b383");
  rect(c, x - 3, y - 1, 7, 5, color);
  rect(c, x - 3, y + 3 + step, 2, 3, "#614e41");
  rect(c, x + 2, y + 4 - step, 2, 3, "#614e41");
  if (type) {
    rect(c, x - 4, y - 6, 8, 2, "#646e69");
    rect(c, x + 4, y - 1, 2, 5, type === "弓兵" ? "#a5734a" : "#d7d8c2");
  } else rect(c, x + 4, y, 3, 4, "#b29057");
  if (hit > 0.65) rect(c, x + 5, y - 7, 3, 3, "#f9e3a0");
}
export function mountMap(canvas, state, onSelect) {
  const c = canvas.getContext("2d", { alpha: false });
  const camera = { x: 12.5, y: 8.5, z: 1 };
  let cursor = { x: 12, y: 9 },
    hovered = null,
    view,
    lastState;
  const pointers = new Map();
  let moved = false;
  function bounds() {
    const box = canvas.getBoundingClientRect();
    return {
      w: box.width,
      h: box.height,
      box,
      dpr: Math.min(2, devicePixelRatio || 1),
    };
  }
  function zoom(by) {
    camera.z = Math.max(0.5, Math.min(2.75, camera.z * by));
  }
  function constrain() {
    const { w, h } = size(state().world);
    camera.x = Math.max(0, Math.min(w, camera.x));
    camera.y = Math.max(0, Math.min(h, camera.y));
  }
  function pick(e) {
    const { box, w, h } = bounds();
    return {
      x: Math.floor(
        camera.x + (e.clientX - box.left - w / 2) / (tile * camera.z),
      ),
      y: Math.floor(
        camera.y + (e.clientY - box.top - h / 2) / (tile * camera.z),
      ),
    };
  }
  canvas.addEventListener("pointerdown", (e) => {
    if (!pointers.size) moved = false;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size > 1) moved = true;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    hovered = pick(e);
    const old = pointers.get(e.pointerId);
    if (!old) return;
    const other = [...pointers.entries()].find(
      ([id]) => id !== e.pointerId,
    )?.[1];
    const dx = e.clientX - old.x,
      dy = e.clientY - old.y;
    if (other) {
      const before = Math.hypot(old.x - other.x, old.y - other.y);
      if (before > 8)
        zoom(Math.hypot(e.clientX - other.x, e.clientY - other.y) / before);
    } else if (moved || Math.hypot(dx, dy) > 2) {
      moved = true;
      camera.x -= dx / (tile * camera.z);
      camera.y -= dy / (tile * camera.z);
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    constrain();
  });
  canvas.addEventListener("pointerup", (e) => {
    if (pointers.size === 1 && !moved) {
      cursor = pick(e);
      onSelect(cursor.x, cursor.y);
    }
    pointers.delete(e.pointerId);
  });
  for (const name of ["pointercancel", "lostpointercapture"])
    canvas.addEventListener(name, (e) => pointers.delete(e.pointerId));
  canvas.addEventListener("pointerleave", () => (hovered = null));
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    },
    { passive: false },
  );
  canvas.addEventListener("keydown", (e) => {
    const d = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    }[e.key];
    if (d) {
      const { w, h } = size(state().world);
      cursor = {
        x: Math.max(0, Math.min(w - 1, cursor.x + d[0])),
        y: Math.max(0, Math.min(h - 1, cursor.y + d[1])),
      };
      hovered = null;
      if (
        Math.abs(cursor.x - camera.x) > 4 ||
        Math.abs(cursor.y - camera.y) > 3
      ) {
        camera.x = cursor.x;
        camera.y = cursor.y;
      }
    } else if (e.key === "Enter" || e.key === " ") {
      onSelect(cursor.x, cursor.y);
    } else if (e.key === "+" || e.key === "=") zoom(1.2);
    else if (e.key === "-") zoom(1 / 1.2);
    else return;
    e.preventDefault();
  });
  const land = document.createElement("canvas");
  function draw() {
    const { world: s, placing, selected } = state(),
      { w, h, dpr } = bounds(),
      worldSize = size(s);
    const width = Math.floor(w * dpr),
      height = Math.floor(h * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    if (!view || lastState !== s.stage) {
      land.width = worldSize.w * tile;
      land.height = worldSize.h * tile;
      const paint = land.getContext("2d");
      for (let y = 0; y < worldSize.h; y++)
        for (let x = 0; x < worldSize.w; x++)
          landscape(paint, x, y, x * tile, y * tile);
      lastState = s.stage;
      view = true;
    }
    const z = camera.z * dpr;
    c.setTransform(
      z,
      0,
      0,
      z,
      Math.round(width / 2 - camera.x * tile * z),
      Math.round(height / 2 - camera.y * tile * z),
    );
    c.imageSmoothingEnabled = false;
    c.fillStyle = "#344b38";
    c.fillRect(-4096, -4096, 8192, 8192);
    c.drawImage(land, 0, 0);
    // A village square and banner identify the center at every scale.
    rect(c, 12 * tile - 12, 8 * tile + 24, 22, 29, "#bcb27c");
    rect(c, 12 * tile - 4, 8 * tile + 17, 2, 27, "#715b3e");
    rect(c, 12 * tile - 2, 8 * tile + 17, 10, 9, "#e0bf73");
    for (const b of s.buildings) building(c, b, s.seconds);
    if (placing) {
      for (let y = 0; y < worldSize.h; y++)
        for (let x = 0; x < worldSize.w; x++) {
          if (canPlace(s, placing, x, y))
            rect(c, x * tile + 14, y * tile + 14, 4, 4, "#e5f1ae");
        }
    }
    for (let i = 0; i < Math.min(s.pop, 26); i++) {
      const base = s.buildings[i % s.buildings.length];
      const center = base
        ? [base.x * tile + 15, base.y * tile + 23]
        : [400 + i * 13, 275];
      const phase = s.seconds * (0.5 + (i % 3) * 0.09) + i * 1.67;
      person(
        c,
        center[0] + Math.cos(phase) * (15 + (i % 4) * 5),
        center[1] + Math.sin(phase) * 12,
        s.seconds,
        ["#c3a055", "#587e87", "#ae7065", "#6e834a"][i % 4],
      );
    }
    for (const [group, color] of [
      [s.army, "#466d9f"],
      [s.enemies, "#a24f49"],
    ])
      for (const a of group) {
        const x = a.x * tile + 16,
          y = a.y * tile + 16;
        person(c, x, y, s.seconds, color, a.type, a.hit);
        rect(c, x - 5, y - 10, 10, 2, "#544440");
        rect(
          c,
          x - 5,
          y - 10,
          Math.max(1, Math.ceil((10 * a.hp) / units[a.type][0])),
          2,
          "#e0dbaa",
        );
      }
    const p = hovered ?? selected ?? cursor;
    c.lineWidth = 2;
    c.strokeStyle = placing
      ? canPlace(s, placing, p.x, p.y)
        ? "#f6f8bb"
        : "#bb554b"
      : "#f7e8af";
    c.strokeRect(p.x * tile + 1, p.y * tile + 1, 30, 30);
    return p;
  }
  return {
    draw,
    zoom,
    home() {
      camera.x = 12.5;
      camera.y = 8.5;
      camera.z = 1;
    },
    east() {
      camera.x = size(state().world).w - 5;
      camera.y = 8.5;
      camera.z = 1;
    },
  };
}
