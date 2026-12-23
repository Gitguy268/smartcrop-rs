//! The analysis step of smartcrop.js, ported to give the same numbers bit for bit.
//! Copyright (C) 2018 Jonas Wagner (smartcrop.js, MIT), Rust port 2026 Lucas Van De Weerd.
//!
//! Sums are added up in the same order as in JavaScript and results are rounded like a
//! Uint8ClampedArray does, so do not reorder the arithmetic to make it shorter.

/// The numeric options of smartcrop.js, in the order `smartcrop.js` sends them.
#[repr(C)]
pub struct Options {
    crop_width: f64,
    crop_height: f64,
    detail_weight: f64,
    skin_color: [f64; 3],
    skin_bias: f64,
    skin_brightness_min: f64,
    skin_brightness_max: f64,
    skin_threshold: f64,
    skin_weight: f64,
    saturation_brightness_min: f64,
    saturation_brightness_max: f64,
    saturation_threshold: f64,
    saturation_bias: f64,
    saturation_weight: f64,
    score_down_sample: f64,
    step: f64,
    scale_step: f64,
    min_scale: f64,
    max_scale: f64,
    edge_radius: f64,
    edge_weight: f64,
    outside_importance: f64,
    boost_weight: f64,
    rule_of_thirds: f64,
}

/// A boosted area: left, right, top, bottom, weight.
type Boost = [f64; 5];

#[derive(Clone, Copy)]
struct Crop {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Clone, Copy, Default)]
struct Score {
    detail: f64,
    saturation: f64,
    skin: f64,
    boost: f64,
    total: f64,
}

type Rgba = [u8; 4];

/// Store a number the way a Uint8ClampedArray does: halves go to the even neighbour, NaN becomes 0.
fn clamped(v: f64) -> u8 {
    v.round_ties_even() as u8
}

fn cie([r, g, b, _]: Rgba) -> f64 {
    0.5126 * f64::from(b) + 0.7152 * f64::from(g) + 0.0722 * f64::from(r)
}

fn saturation([r, g, b, _]: Rgba) -> f64 {
    let maximum = f64::from(r.max(g).max(b)) / 255.0;
    let minimum = f64::from(r.min(g).min(b)) / 255.0;
    if maximum == minimum {
        return 0.0;
    }
    let l = (maximum + minimum) / 2.0;
    let d = maximum - minimum;
    if l > 0.5 {
        d / (2.0 - maximum - minimum)
    } else {
        d / (maximum + minimum)
    }
}

impl Options {
    fn skin(&self, [r, g, b, _]: Rgba) -> f64 {
        let (r, g, b) = (f64::from(r), f64::from(g), f64::from(b));
        let mag = (r * r + g * g + b * b).sqrt();
        let rd = r / mag - self.skin_color[0];
        let gd = g / mag - self.skin_color[1];
        let bd = b / mag - self.skin_color[2];
        1.0 - (rd * rd + gd * gd + bd * bd).sqrt()
    }

    /// Per pixel: skin, edges, saturation and boost.
    fn features(&self, image: &[Rgba], w: usize, h: usize, boosts: &[Boost]) -> Vec<Rgba> {
        let light: Vec<f64> = image.iter().map(|&p| cie(p)).collect();
        let skin_scale = 255.0 / (1.0 - self.skin_threshold);
        let saturation_scale = 255.0 / (1.0 - self.saturation_threshold);
        let mut out = Vec::with_capacity(image.len());
        for y in 0..h {
            for x in 0..w {
                let i = y * w + x;
                let edge = if x == 0 || x >= w - 1 || y == 0 || y >= h - 1 {
                    light[i]
                } else {
                    light[i] * 4.0 - light[i - w] - light[i - 1] - light[i + 1] - light[i + w]
                };
                let lightness = light[i] / 255.0;
                let mut skin = 0.0;
                if lightness >= self.skin_brightness_min && lightness <= self.skin_brightness_max {
                    let s = self.skin(image[i]);
                    if s > self.skin_threshold {
                        skin = (s - self.skin_threshold) * skin_scale;
                    }
                }
                let mut colour = 0.0;
                if lightness >= self.saturation_brightness_min && lightness <= self.saturation_brightness_max {
                    let s = saturation(image[i]);
                    if s > self.saturation_threshold {
                        colour = (s - self.saturation_threshold) * saturation_scale;
                    }
                }
                out.push([clamped(skin), clamped(edge), clamped(colour), 0]);
            }
        }
        for &[x0, x1, y0, y1, weight] in boosts {
            let weight = weight * 255.0;
            for y in y0 as i64..y1 as i64 {
                for x in x0 as i64..x1 as i64 {
                    // As in JavaScript, x past the edge lands on the next row and only the array's ends stop it.
                    let at = usize::try_from(y * w as i64 + x).ok();
                    if let Some(p) = at.and_then(|i| out.get_mut(i)) {
                        p[3] = clamped(f64::from(p[3]) + weight);
                    }
                }
            }
        }
        out
    }

    fn score(&self, cells: &Cells, crop: Crop) -> Score {
        let columns: Vec<Option<Place>> = cells.xs.iter().map(|&x| self.place(x, crop.x, crop.width)).collect();
        let mut sum = Score::default();
        for (&y, row) in cells.ys.iter().zip(&cells.rows) {
            let row_place = self.place(y, crop.y, crop.height);
            for (cell, column) in row.iter().zip(&columns) {
                let i = match (column, &row_place) {
                    (Some(x), Some(y)) => {
                        let d = (x.edge + y.edge) * self.edge_weight;
                        let mut s = 1.41 - (x.square + y.square).sqrt();
                        if self.rule_of_thirds != 0.0 {
                            s += f64::max(0.0, s + d + 0.5) * 1.2 * (x.thirds + y.thirds);
                        }
                        s + d
                    }
                    _ => self.outside_importance,
                };
                sum.skin += cell.skin * i;
                sum.detail += cell.detail * i;
                sum.saturation += cell.saturation * i;
                sum.boost += cell.boost * i;
            }
        }
        sum.total = (sum.detail * self.detail_weight
            + sum.skin * self.skin_weight
            + sum.saturation * self.saturation_weight
            + sum.boost * self.boost_weight)
            / (crop.width * crop.height);
        sum
    }

    /// What `importance` needs to know about one axis, or None outside the crop.
    fn place(&self, at: f64, start: f64, size: f64) -> Option<Place> {
        if start > at || at >= start + size {
            return None;
        }
        let p = (0.5 - (at - start) / size).abs() * 2.0;
        let edge = f64::max(p - 1.0 + self.edge_radius, 0.0);
        Some(Place {
            square: p * p,
            edge: edge * edge,
            thirds: thirds(p),
        })
    }

    fn best(&self, cells: &Cells, w: f64, h: f64) -> Option<(Crop, Score)> {
        let or_smallest = |v: f64| if v == 0.0 || v.is_nan() { w.min(h) } else { v };
        let (crop_width, crop_height) = (or_smallest(self.crop_width), or_smallest(self.crop_height));
        let mut best = None;
        let mut top = f64::NEG_INFINITY;
        let mut scale = self.max_scale;
        while scale >= self.min_scale {
            let (width, height) = (crop_width * scale, crop_height * scale);
            let mut y = 0.0;
            while y + height <= h {
                let mut x = 0.0;
                while x + width <= w {
                    let crop = Crop { x, y, width, height };
                    let score = self.score(cells, crop);
                    if score.total > top {
                        top = score.total;
                        best = Some((crop, score));
                    }
                    x += self.step;
                }
                y += self.step;
            }
            scale -= self.scale_step;
        }
        best
    }
}

struct Place {
    square: f64,
    edge: f64,
    thirds: f64,
}

fn thirds(x: f64) -> f64 {
    let x = (((x - 1.0 / 3.0 + 1.0) % 2.0) * 0.5 - 0.5) * 16.0;
    f64::max(1.0 - x * x, 0.0)
}

/// The features in blocks, with everything that does not depend on the crop worked out.
struct Cells {
    xs: Vec<f64>,
    ys: Vec<f64>,
    rows: Vec<Vec<Cell>>,
}

#[derive(Clone, Copy)]
struct Cell {
    detail: f64,
    saturation: f64,
    skin: f64,
    boost: f64,
}

impl Cells {
    fn new(features: &[Rgba], w: usize, h: usize, options: &Options) -> Self {
        let factor = options.score_down_sample as usize;
        let (width, height) = (w / factor, h / factor);
        let small = down_sample(features, w, width, height, factor);
        let inverse = 1.0 / factor as f64;
        let places = |n: usize| (0..n).map(|i| (i * factor) as f64).collect::<Vec<_>>();
        let (xs, ys) = (places(width), places(height));
        let rows = ys.iter().map(|y| {
            // For some block sizes this rounds down to the block before. JavaScript reads that one too.
            let row = (y * inverse) as usize * width;
            let cell = |x: &f64| {
                let [skin, detail, colour, boost] = small[row + (x * inverse) as usize].map(|v| f64::from(v) / 255.0);
                Cell {
                    detail,
                    saturation: colour * (detail + options.saturation_bias),
                    skin: skin * (detail + options.skin_bias),
                    boost,
                }
            };
            xs.iter().map(cell).collect()
        });
        let rows = rows.collect();
        Self { xs, ys, rows }
    }
}

fn down_sample(features: &[Rgba], w: usize, width: usize, height: usize, factor: usize) -> Vec<Rgba> {
    let share = 1.0 / (factor * factor) as f64;
    let mut out = Vec::with_capacity(width * height);
    for y in 0..height {
        for x in 0..width {
            let (mut sum, mut most) = ([0u32; 4], [0u8; 4]);
            for v in 0..factor {
                let start = (y * factor + v) * w + x * factor;
                for p in &features[start..start + factor] {
                    for c in 0..4 {
                        sum[c] += u32::from(p[c]);
                        most[c] = most[c].max(p[c]);
                    }
                }
            }
            let (sum, most) = (sum.map(f64::from), most.map(f64::from));
            out.push([
                clamped(sum[0] * share * 0.5 + most[0] * 0.5),
                clamped(sum[1] * share * 0.7 + most[1] * 0.3),
                clamped(sum[2] * share),
                clamped(sum[3] * share),
            ]);
        }
    }
    out
}

/// Room for `len` numbers of 8 bytes.
#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut f64 {
    Box::into_raw(vec![0.0f64; len].into_boxed_slice()).cast()
}

/// # Safety
/// `ptr` and `len` must come from one `alloc` call.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn dealloc(ptr: *mut f64, len: usize) {
    drop(unsafe { Box::from_raw(core::ptr::slice_from_raw_parts_mut(ptr, len)) });
}

/// Writes x, y, width, height, detail, saturation, skin, boost and total of the best crop over
/// the start of `options`. Returns 0 when no crop fits.
///
/// # Safety
/// `pixels` must hold `w * h` RGBA pixels, `options` an `Options` followed by `boosts` boosts.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn analyse(pixels: *const Rgba, w: usize, h: usize, options: *mut f64, boosts: usize) -> u32 {
    let image = unsafe { core::slice::from_raw_parts(pixels, w * h) };
    let found = {
        let areas = unsafe { options.add(size_of::<Options>() / 8) }.cast::<Boost>();
        let areas = unsafe { core::slice::from_raw_parts(areas, boosts) };
        let options = unsafe { &*options.cast::<Options>() };
        let features = options.features(image, w, h, areas);
        let cells = Cells::new(&features, w, h, options);
        options.best(&cells, w as f64, h as f64)
    };
    let Some((c, s)) = found else { return 0 };
    let result = [
        c.x,
        c.y,
        c.width,
        c.height,
        s.detail,
        s.saturation,
        s.skin,
        s.boost,
        s.total,
    ];
    unsafe { options.cast::<[f64; 9]>().write(result) };
    1
}
