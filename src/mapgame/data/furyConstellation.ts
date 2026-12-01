// The FURY constellation in the space background (plan 6.5 item 6, 11.4).
// Star centres in assets/mapgame/space-bg.png pixels (1440 x 3120), worked
// out from planning/map-game/add_fury_constellation.py (seed 7, the
// "medium" image); all 36 sit on the stars that script added to the image.
// strokes lists, per letter stroke, the stars it joins in order: F (2), U,
// R (2), Y (2).

export const FURY_IMAGE_SIZE = { width: 1440, height: 3120 };

export const FURY_STARS: readonly (readonly [number, number])[] = [
  [605.0, 932.3],
  [605.2, 894.4],
  [601.0, 860.7],
  [592.9, 825.8],
  [589.4, 788.3],
  [624.1, 779.6],
  [665.3, 783.8],
  [649.9, 850.9],
  [742.1, 778.3],
  [744.4, 811.4],
  [751.7, 846.1],
  [759.5, 886.0],
  [774.9, 912.1],
  [814.8, 916.0],
  [831.2, 882.8],
  [838.0, 842.0],
  [833.4, 800.1],
  [825.0, 763.3],
  [901.4, 909.3],
  [894.4, 873.3],
  [892.3, 832.3],
  [892.9, 798.3],
  [886.4, 761.9],
  [927.6, 763.5],
  [960.8, 772.5],
  [961.6, 802.1],
  [929.9, 830.0],
  [953.9, 866.2],
  [980.0, 904.9],
  [1035.6, 748.7],
  [1062.2, 781.3],
  [1086.2, 819.7],
  [1123.1, 739.8],
  [1108.5, 781.2],
  [1086.9, 854.8],
  [1086.2, 896.0],
];

export const FURY_STROKES: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4, 5, 6],
  [2, 7],
  [8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
  [18, 19, 20, 21, 22, 23, 24, 25, 26, 20],
  [26, 27, 28],
  [29, 30, 31],
  [32, 33, 31, 34, 35],
];
