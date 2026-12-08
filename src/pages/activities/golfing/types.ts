export interface CourseData {
  holes?: number;
  pars?: number[]; // pars[i] = par for hole i+1, length === holes
}

export interface ShotPoint {
  lat: number;
  lon: number;
  accuracy?: number;
  club?: string;
  penalty?: boolean; // out-of-bounds drop spot rather than a struck shot
  takenAt: string; // ISO timestamp
}

export interface HoleScore {
  hole: number;
  par?: number;
  strokes: number;
  shots?: ShotPoint[];
}
