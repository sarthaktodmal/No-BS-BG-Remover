export type EditorTool = 'erase' | 'restore' | 'smooth' | 'drop' | 'crop';

export type CropAspect = 'original' | 'free' | '1:1' | '4:3' | '16:9';

export interface PixelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HistorySnapshot {
  width: number;
  height: number;
  mask: Uint8Array;
  workData: ImageData;
  sourceData: ImageData;
}
