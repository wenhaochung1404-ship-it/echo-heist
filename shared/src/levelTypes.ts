export type TileChar = "#" | "." | "S" | "G" | "E" | "P" | "L" | "D";

export interface GridPoint {
  col: number;
  row: number;
}

export interface ObjectLink {
  source: GridPoint;
  target: GridPoint;
}

export interface LevelData {
  id: number;
  name: string;
  parLoops: number;
  tileSize: number;
  grid: string[];
  hints: string[];
  links?: ObjectLink[];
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
  links: ObjectLink[];
}

export function pointKey(pt: GridPoint): string {
  return `${pt.col},${pt.row}`;
}

export function samePoint(a: GridPoint, b: GridPoint): boolean {
  return a.col === b.col && a.row === b.row;
}

export function parseLevel(data: LevelData): ParsedLevel {
  const rows = data.grid.length;
  const cols = rows > 0 ? data.grid[0].length : 0;

  let spawn: GridPoint = { col: 1, row: 1 };
  let gemPos: GridPoint = { col: 1, row: 1 };
  let exitPos: GridPoint = { col: 1, row: 1 };
  const plates: GridPoint[] = [];
  const levers: GridPoint[] = [];
  const doors: GridPoint[] = [];

  for (let row = 0; row < rows; row++) {
    const line = data.grid[row];
    for (let col = 0; col < line.length; col++) {
      const ch = line[col];
      if (ch === "S") {
        spawn = { col, row };
      } else if (ch === "G") {
        gemPos = { col, row };
      } else if (ch === "E") {
        exitPos = { col, row };
      } else if (ch === "P") {
        plates.push({ col, row });
      } else if (ch === "L") {
        levers.push({ col, row });
      } else if (ch === "D") {
        doors.push({ col, row });
      }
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
    links: data.links ?? [],
  };
}

export function isDoorOpen(
  level: ParsedLevel,
  door: GridPoint,
  activePlateKeys: Set<string>,
  toggledLeverKeys: Set<string>
): boolean {
  const matchingLinks = level.links.filter((lnk) => samePoint(lnk.target, door));
  if (matchingLinks.length === 0) {
    return false;
  }

  return matchingLinks.every((lnk) => {
    const key = pointKey(lnk.source);
    return activePlateKeys.has(key) || toggledLeverKeys.has(key);
  });
}

export function isBlockedAt(
  level: ParsedLevel,
  col: number,
  row: number,
  openDoorKeys: Set<string> = new Set()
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

export function tileCenterPx(col: number, row: number, tileSize: number): { x: number; y: number } {
  return {
    x: col * tileSize + tileSize / 2,
    y: row * tileSize + tileSize / 2,
  };
}
