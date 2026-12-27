export type TileChar = "#" | "." | "S" | "G" | "E";

export interface GridPoint {
  col: number;
  row: number;
}

export interface LevelData {
  id: number;
  name: string;
  parLoops: number;
  tileSize: number;
  grid: string[];
  hints: string[];
}

export interface ParsedLevel {
  data: LevelData;
  rows: number;
  cols: number;
  spawn: GridPoint;
  gemPos: GridPoint;
  exitPos: GridPoint;
}

export function parseLevel(data: LevelData): ParsedLevel {
  const rows = data.grid.length;
  const cols = rows > 0 ? data.grid[0].length : 0;

  let spawn: GridPoint = { col: 1, row: 1 };
  let gemPos: GridPoint = { col: 1, row: 1 };
  let exitPos: GridPoint = { col: 1, row: 1 };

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
      }
    }
  }

  return { data, rows, cols, spawn, gemPos, exitPos };
}

export function isWallAt(level: ParsedLevel, col: number, row: number): boolean {
  if (row < 0 || row >= level.rows || col < 0 || col >= level.cols) {
    return true;
  }
  return level.data.grid[row][col] === "#";
}

export function tileCenterPx(col: number, row: number, tileSize: number): { x: number; y: number } {
  return {
    x: col * tileSize + tileSize / 2,
    y: row * tileSize + tileSize / 2,
  };
}
