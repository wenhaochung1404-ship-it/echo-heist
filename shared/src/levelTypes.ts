export interface GridPoint {
  col: number;
  row: number;
}

export interface LevelLink {
  source: GridPoint;
  target: GridPoint;
}

export interface LevelData {
  id: number;
  name: string;
  tileSize: number;
  parLoops: number;
  grid: string[];
  links: LevelLink[];
}

export interface ParsedLevel {
  data: LevelData;
  rows: number;
  cols: number;
  spawn: GridPoint;
  gemPos: GridPoint;
  exitPos: GridPoint;
  plates: GridPoint[];
  levers: GridPoint[];
  doors: GridPoint[];
  hazards: GridPoint[];
  links: LevelLink[];
}

export function pointKey(pt: GridPoint): string {
  return `${pt.col},${pt.row}`;
}

export function tileCenterPx(col: number, row: number, tileSize: number): { x: number; y: number } {
  return {
    x: col * tileSize + tileSize / 2,
    y: row * tileSize + tileSize / 2,
  };
}

export function parseLevel(data: LevelData): ParsedLevel {
  const rows = data.grid.length;
  const cols = rows > 0 ? data.grid[0].length : 0;

  let spawn: GridPoint = { col: 1, row: 1 };
  let gemPos: GridPoint = { col: 10, row: 3 };
  let exitPos: GridPoint = { col: Math.max(1, cols - 2), row: 3 };
  const plates: GridPoint[] = [];
  const levers: GridPoint[] = [];
  const doors: GridPoint[] = [];
  const hazards: GridPoint[] = [];

  for (let r = 0; r < rows; r++) {
    const line = data.grid[r];
    for (let c = 0; c < line.length; c++) {
      const ch = line[c];
      const pt = { col: c, row: r };
      if (ch === "S") spawn = pt;
      else if (ch === "G") gemPos = pt;
      else if (ch === "E") exitPos = pt;
      else if (ch === "P") plates.push(pt);
      else if (ch === "L") levers.push(pt);
      else if (ch === "D") doors.push(pt);
      else if (ch === "^") hazards.push(pt);
    }
  }

  return {
    data,
    rows,
    cols,
    spawn,
    gemPos,
    exitPos,
    plates,
    levers,
    doors,
    hazards,
    links: data.links ?? [],
  };
}

export function isDoorOpen(
  level: ParsedLevel,
  door: GridPoint,
  activePlateKeys: Set<string>,
  toggledLeverKeys: Set<string>
): boolean {
  const targetKey = pointKey(door);
  const incomingLinks = level.links.filter((lnk) => pointKey(lnk.target) === targetKey);
  if (incomingLinks.length === 0) return false;

  const leverSet = new Set(level.levers.map(pointKey));
  const plateSet = new Set(level.plates.map(pointKey));

  const leverLinks = incomingLinks.filter((lnk) => leverSet.has(pointKey(lnk.source)));
  const plateLinks = incomingLinks.filter((lnk) => plateSet.has(pointKey(lnk.source)));

  const leversOk = leverLinks.every((lnk) => toggledLeverKeys.has(pointKey(lnk.source)));
  const platesOk = plateLinks.every((lnk) => activePlateKeys.has(pointKey(lnk.source)));

  return leversOk && platesOk;
}

export function isBlockedAt(
  level: ParsedLevel,
  col: number,
  row: number,
  openDoorKeys: Set<string>
): boolean {
  if (row < 0 || row >= level.rows || col < 0 || col >= level.cols) {
    return true;
  }
  const ch = level.data.grid[row][col];
  if (ch === "#") {
    return true;
  }
  if (ch === "D") {
    return !openDoorKeys.has(`${col},${row}`);
  }
  return false;
}
