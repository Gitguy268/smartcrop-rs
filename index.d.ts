export interface Crop {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface CropResult {
  topCrop: Crop;
}
export interface CropBoost {
  x: number;
  y: number;
  width: number;
  height: number;
  weight: number;
}
export interface CropOptions {
  minScale?: number;
  width: number;
  height: number;
  boost?: CropBoost[];
  ruleOfThirds?: boolean;
  debug?: boolean;
}
declare const smartcrop: {
  /** Run the analysis in WebAssembly from now on. Takes the bytes or the address of smartcrop.wasm. */
  load(source: BufferSource | string | URL): Promise<typeof smartcrop>;
  crop(image: CanvasImageSource, options: CropOptions): Promise<CropResult>;
};
export default smartcrop;
