"""Procedurally generates the module's local textures (no remote assets).
Usage: python3 tools/generate-textures.py   (writes into assets/)
All noise is spectral (FFT) or wrap-around Worley, so every texture tiles seamlessly."""
import numpy as np
from PIL import Image
from pathlib import Path

rng = np.random.default_rng(2505_12_25)
OUT = Path(__file__).resolve().parent.parent / "assets"

def spectral(h, w, beta, seed):
    r = np.random.default_rng(seed)
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    f = np.sqrt(fx**2 + fy**2); f[0, 0] = 1
    spec = (r.normal(size=(h, w)) + 1j * r.normal(size=(h, w))) / f**beta
    spec[0, 0] = 0
    n = np.real(np.fft.ifft2(spec))
    return (n - n.min()) / (n.max() - n.min())

def blur(a, sigma):
    h, w = a.shape
    fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.fftfreq(w)[None, :]
    g = np.exp(-2 * (np.pi * sigma) ** 2 * (fx**2 + fy**2))
    return np.real(np.fft.ifft2(np.fft.fft2(a) * g))

def worley_soft(h, w, cells, seed):
    r = np.random.default_rng(seed)
    pts = r.random((cells, 2)) * [h, w]
    yy, xx = np.mgrid[0:h, 0:w]
    d1 = np.full((h, w), 1e9)
    for py, px in pts:
        dy = np.abs(yy - py); dy = np.minimum(dy, h - dy)
        dx = np.abs(xx - px); dx = np.minimum(dx, w - dx)
        d1 = np.minimum(d1, dx * dx + dy * dy)
    v = np.exp(-d1 / (0.35 * (h * w / cells)))
    return (v - v.min()) / (v.max() - v.min())

def worley(h, w, cells, seed):
    r = np.random.default_rng(seed)
    pts = r.random((cells, 2)) * [h, w]
    yy, xx = np.mgrid[0:h, 0:w]
    d1 = np.full((h, w), 1e9); d2 = np.full((h, w), 1e9)
    for py, px in pts:
        dy = np.abs(yy - py); dy = np.minimum(dy, h - dy)
        dx = np.abs(xx - px); dx = np.minimum(dx, w - dx)
        d = np.sqrt(dx * dx + dy * dy)
        d2 = np.where(d < d1, d1, np.minimum(d2, d)); d1 = np.minimum(d1, d)
    e = d2 - d1
    return (e - e.min()) / (e.max() - e.min())

def ramp(v, stops):
    xs = [s[0] for s in stops]; cols = np.array([s[1] for s in stops], float)
    out = np.zeros(v.shape + (3,))
    for c in range(3): out[..., c] = np.interp(v, xs, cols[:, c])
    return out

def sun(n=512):
    gran = blur(worley_soft(n, n, 3200, 1), 1.7)      # convection granules: soft bright cores, dark lanes
    big = spectral(n, n, 1.6, 2)                      # supergranulation / active regions
    fine = spectral(n, n, 0.9, 3)
    v = 0.30 * gran + 0.45 * big + 0.25 * fine
    spots = spectral(n, n, 2.2, 4)                    # a few sunspots
    v = np.where(spots > 0.86, v * (1 - (spots - 0.86) * 5.5), v)
    v = np.clip((v - v.min()) / (v.max() - v.min()), 0, 1)
    rgb = ramp(v, [(0, (70, 10, 2)), (0.25, (150, 40, 6)), (0.5, (230, 110, 20)), (0.72, (255, 175, 55)), (0.9, (255, 225, 140)), (1, (255, 248, 220))])
    Image.fromarray(rgb.astype(np.uint8)).save(OUT / "sun-surface.webp", quality=82, method=6)

def plasma(w=512, h=128):
    a = spectral(h, w, 1.3, 7); b = worley(h, w, 260, 8)
    v = np.clip(0.6 * a + 0.4 * b, 0, 1) ** 1.2
    rgb = ramp(v, [(0, (40, 6, 2)), (0.4, (160, 45, 8)), (0.7, (240, 120, 30)), (1, (255, 220, 150))])
    Image.fromarray(rgb.astype(np.uint8)).save(OUT / "plasma-stream.webp", quality=80, method=6)

def stars(w=1024, h=160):
    img = np.zeros((h, w, 3))
    neb = spectral(h, w, 1.9, 11)
    neb2 = spectral(h, w, 1.7, 12)
    img += (neb[..., None] ** 3) * np.array([38, 22, 60]) + (neb2[..., None] ** 4) * np.array([10, 30, 48])
    count = 900
    ys = rng.integers(0, h, count); xs = rng.integers(0, w, count)
    mag = rng.random(count) ** 6
    tint = rng.choice([(255, 255, 255), (200, 220, 255), (255, 235, 210), (255, 210, 190)], count)
    for y, x, m, c in zip(ys, xs, mag, tint):
        r = 1 if m < 0.5 else 2
        for dy in range(-r, r + 1):
            for dx in range(-r, r + 1):
                d = (dx * dx + dy * dy) ** 0.5
                k = max(0, 1 - d / (r + 0.3)) * (0.25 + 0.75 * m)
                img[(y + dy) % h, (x + dx) % w] += np.array(c) * k
    Image.fromarray(np.clip(img, 0, 255).astype(np.uint8)).save(OUT / "starfield.webp", quality=85, method=6)

if __name__ == "__main__":
    OUT.mkdir(exist_ok=True)
    sun(); plasma(); stars()
    for p in sorted(OUT.glob("*.webp")): print(p.name, p.stat().st_size)
