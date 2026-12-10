// SPDX-License-Identifier: AGPL-3.0-only

export const APP_NAME = "Hưng Trí Design";
export const FORMAT_VERSION = 1;
export const ELEMENT_TYPES = ["wall", "door", "window", "room", "slab", "column", "beam", "pipe", "duct", "note"];

export function uid(prefix = "el") {
  const seed = globalThis.crypto?.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${seed}`;
}

export function createProject(name = "Dự án mới") {
  return {
    format: "htd",
    version: FORMAT_VERSION,
    name,
    units: "mm",
    author: "Hưng Trí Design",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    activeLevelId: "level-1",
    levels: [
      { id: "level-1", name: "Tầng 1", elevation: 0, height: 3300 },
      { id: "level-2", name: "Tầng 2", elevation: 3300, height: 3300 }
    ],
    elements: [],
    history: []
  };
}

export function sanitizeProject(input) {
  if (!input || input.format !== "htd" || !Array.isArray(input.elements) || !Array.isArray(input.levels)) {
    throw new Error("Tệp không phải định dạng dự án Hưng Trí Design hợp lệ.");
  }
  const project = structuredClone(input);
  project.version = Number(project.version || 1);
  project.name = String(project.name || "Dự án chưa đặt tên");
  project.units = "mm";
  project.levels = project.levels.map((l, i) => ({
    id: String(l.id || `level-${i + 1}`),
    name: String(l.name || `Tầng ${i + 1}`),
    elevation: finite(l.elevation),
    height: Math.max(100, finite(l.height, 3300))
  }));
  if (!project.levels.length) project.levels.push({ id: "level-1", name: "Tầng 1", elevation: 0, height: 3300 });
  if (!project.levels.some(l => l.id === project.activeLevelId)) project.activeLevelId = project.levels[0].id;
  project.elements = project.elements
    .filter(e => e && ELEMENT_TYPES.includes(e.type))
    .map(e => normalizeElement(e, project.activeLevelId));
  project.history = Array.isArray(project.history) ? project.history.slice(-100) : [];
  return project;
}

function finite(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function normalizeElement(element, defaultLevelId = "level-1") {
  const e = structuredClone(element);
  e.id = String(e.id || uid(e.type || "el"));
  e.type = ELEMENT_TYPES.includes(e.type) ? e.type : "note";
  e.levelId = String(e.levelId || defaultLevelId);
  e.name = String(e.name || typeLabel(e.type));
  e.x1 = finite(e.x1 ?? e.x);
  e.y1 = finite(e.y1 ?? e.y);
  e.x2 = finite(e.x2 ?? e.x1 ?? e.x);
  e.y2 = finite(e.y2 ?? e.y1 ?? e.y);
  e.width = Math.max(1, finite(e.width, defaultWidth(e.type)));
  e.height = Math.max(1, finite(e.height, defaultHeight(e.type)));
  e.thickness = Math.max(1, finite(e.thickness, defaultThickness(e.type)));
  e.rotation = finite(e.rotation);
  e.material = String(e.material || defaultMaterial(e.type));
  e.tag = String(e.tag || "");
  e.notes = String(e.notes || "");
  return e;
}

export function createElement(type, data = {}, levelId = "level-1") {
  if (!ELEMENT_TYPES.includes(type)) throw new Error(`Loại cấu kiện không hỗ trợ: ${type}`);
  return normalizeElement({ id: uid(type), type, levelId, ...data }, levelId);
}

export function typeLabel(type) {
  return ({
    wall: "Tường", door: "Cửa đi", window: "Cửa sổ", room: "Phòng", slab: "Sàn",
    column: "Cột", beam: "Dầm", pipe: "Ống", duct: "Ống gió", note: "Ghi chú"
  })[type] || "Cấu kiện";
}

function defaultWidth(type) {
  return ({ wall: 200, door: 900, window: 1200, room: 4000, slab: 4000, column: 400, beam: 300, pipe: 100, duct: 400, note: 200 })[type] || 200;
}
function defaultHeight(type) {
  return ({ wall: 3000, door: 2200, window: 1500, room: 3000, slab: 150, column: 3000, beam: 500, pipe: 100, duct: 300, note: 200 })[type] || 1000;
}
function defaultThickness(type) {
  return ({ wall: 200, slab: 150, beam: 300, pipe: 100, duct: 300 })[type] || 100;
}
function defaultMaterial(type) {
  return ({ wall: "Gạch xây", door: "Gỗ", window: "Kính", room: "Hoàn thiện tiêu chuẩn", slab: "Bê tông", column: "Bê tông", beam: "Bê tông", pipe: "uPVC", duct: "Tôn mạ kẽm", note: "" })[type] || "";
}

export function elementLength(e) {
  return Math.hypot((e.x2 ?? e.x1) - e.x1, (e.y2 ?? e.y1) - e.y1);
}

export function elementArea(e) {
  if (["room", "slab"].includes(e.type)) return Math.abs((e.x2 - e.x1) * (e.y2 - e.y1));
  if (e.type === "wall") return elementLength(e) * e.height;
  return 0;
}

export function projectStats(project) {
  const byType = {};
  let wallLength = 0;
  let floorArea = 0;
  for (const e of project.elements) {
    byType[e.type] = (byType[e.type] || 0) + 1;
    if (e.type === "wall") wallLength += elementLength(e);
    if (e.type === "room") floorArea += elementArea(e);
  }
  return { total: project.elements.length, byType, wallLength, floorArea };
}

export function createRectRoom(project, { x = 0, y = 0, width = 6000, depth = 4000, name = "Phòng mới", levelId = project.activeLevelId } = {}) {
  const t = 200;
  const h = project.levels.find(l => l.id === levelId)?.height || 3300;
  const elements = [
    createElement("room", { name, x1: x + t, y1: y + t, x2: x + width - t, y2: y + depth - t }, levelId),
    createElement("wall", { name: "Tường Bắc", x1: x, y1: y, x2: x + width, y2: y, height: h, thickness: t }, levelId),
    createElement("wall", { name: "Tường Đông", x1: x + width, y1: y, x2: x + width, y2: y + depth, height: h, thickness: t }, levelId),
    createElement("wall", { name: "Tường Nam", x1: x + width, y1: y + depth, x2: x, y2: y + depth, height: h, thickness: t }, levelId),
    createElement("wall", { name: "Tường Tây", x1: x, y1: y + depth, x2: x, y2: y, height: h, thickness: t }, levelId)
  ];
  return elements;
}

export function createDemoProject() {
  const p = createProject("Nhà phố Hưng Trí");
  const level = p.activeLevelId;
  p.elements.push(...createRectRoom(p, { x: 0, y: 0, width: 9000, depth: 6000, name: "Không gian chính" }));
  p.elements.push(createElement("wall", { name: "Tường ngăn", x1: 5500, y1: 0, x2: 5500, y2: 6000 }, level));
  p.elements.push(createElement("door", { name: "Cửa chính D01", x1: 4100, y1: 0, x2: 5000, y2: 0, tag: "D01" }, level));
  p.elements.push(createElement("door", { name: "Cửa phòng D02", x1: 5500, y1: 2800, x2: 5500, y2: 3700, tag: "D02" }, level));
  p.elements.push(createElement("window", { name: "Cửa sổ W01", x1: 1200, y1: 0, x2: 3000, y2: 0, tag: "W01" }, level));
  p.elements.push(createElement("window", { name: "Cửa sổ W02", x1: 9000, y1: 1600, x2: 9000, y2: 3400, tag: "W02" }, level));
  p.elements.push(createElement("column", { name: "Cột C01", x1: 4500, y1: 3000, x2: 4500, y2: 3000, width: 350, thickness: 350, tag: "C01" }, level));
  p.elements.push(createElement("slab", { name: "Sàn tầng 1", x1: 0, y1: 0, x2: 9000, y2: 6000, thickness: 150 }, level));
  p.updatedAt = new Date().toISOString();
  return p;
}

export function parseAssistantCommand(text, project) {
  const raw = String(text || "").trim();
  const normalized = raw.toLowerCase().replace(/,/g, ".");
  const numbers = [...normalized.matchAll(/(\d+(?:\.\d+)?)\s*(mm|cm|m)?/g)].map(m => {
    const n = Number(m[1]);
    return m[2] === "m" ? n * 1000 : m[2] === "cm" ? n * 10 : n;
  });
  if (/(phòng|room|khối nhà|nhà)/.test(normalized)) {
    const width = Math.max(1000, numbers[0] || 6000);
    const depth = Math.max(1000, numbers[1] || 4000);
    const offset = project.elements.length ? 1000 : 0;
    const nameMatch = raw.match(/(?:tên|name)\s*[:=]?\s*["“]?([^"”]+)["”]?/i);
    const elements = createRectRoom(project, { x: offset, y: offset, width, depth, name: nameMatch?.[1]?.trim() || "Phòng AI" });
    return { title: `Tạo phòng ${Math.round(width)} × ${Math.round(depth)} mm`, elements, message: `Bản nháp gồm 4 tường và 1 vùng phòng. Kiểm tra phần tô xanh trước khi áp dụng.` };
  }
  if (/(cột|column)/.test(normalized)) {
    const size = Math.max(100, numbers[0] || 400);
    const x = numbers[1] || 3000;
    const y = numbers[2] || 3000;
    return { title: `Tạo cột ${size} × ${size} mm`, elements: [createElement("column", { x1: x, y1: y, x2: x, y2: y, width: size, thickness: size, name: "Cột AI" }, project.activeLevelId)], message: "Cột được đặt trong bản nháp." };
  }
  if (/(tường|wall)/.test(normalized)) {
    const length = Math.max(500, numbers[0] || 5000);
    return { title: `Tạo tường dài ${length} mm`, elements: [createElement("wall", { x1: 1000, y1: 1000, x2: 1000 + length, y2: 1000, name: "Tường AI" }, project.activeLevelId)], message: "Tường được đặt trong bản nháp." };
  }
  throw new Error("Tôi hiểu các lệnh tạo phòng, tường hoặc cột. Ví dụ: “Tạo phòng 6m x 4m tên Phòng khách”.");
}

export function serializeProject(project) {
  const copy = structuredClone(project);
  copy.updatedAt = new Date().toISOString();
  return JSON.stringify(copy, null, 2);
}
