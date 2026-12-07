# Spiral of Primes

An interactive visualizer for prime numbers laid out in spirals: the classic
Ulam spiral and many variations on square, hexagonal and triangular grids.

## How the spirals are drawn

Every spiral follows one rule on a grid:

1. Start at the center and walk straight for **L** steps (the *core length*).
2. From then on, at each step take the sharpest turn into an empty cell; if
   there isn't one, go straight.

The grid and the allowed turns decide the shape:

| Grid     | Directions | Turns       | Result                       |
|----------|------------|-------------|------------------------------|
| Square   | 4          | 90°         | Square spiral (Ulam, L = 1)  |
| Hexagon  | 6          | 60° or 120° | Hexagonal spiral             |
| Triangle | 6          | 120° only   | Triangular spiral            |

Each number along the path gets a dot if it is prime.

## Features

- **Core length L**: the length of the straight run before spiraling.
- **Space the arms L apart**: scales the whole spiral by L, leaving L − 1 empty
  rows between neighboring arms.
- Start direction, clockwise or counterclockwise turning.
- **Fill a shape** instead of spiraling: a triangle built from the top down, a
  square built out from a corner in L-shaped layers, or a rectangle W numbers
  wide. Rows can all run the same way or snake back and forth.
- **Circular spirals**: the Sacks spiral (n at distance √n, one turn per
  perfect square), the polar plot (n at distance n and angle n radians), a
  golden-angle sunflower, or your own turn per number.
- **Prime walk**: step one cell per number and turn at every prime (always
  left, or left/right by the prime's remainder mod 4). Hover shows how many
  times the path crossed a cell.
- Up to 4,000,000 numbers, from any starting number.
- Color modes: plain, twin primes, primes mod 4, primes mod 6, and the gap to
  the previous prime.
- Optional faint dots for non-primes.
- Scroll to zoom, drag to pan; zoom in far to see every number; hover for
  details.
- Shareable links: all settings are kept in the URL.
- Save the current view as a PNG.

## Running it

Live at <https://spiralofprimes.com>.

The app is three static files in `public/` (`index.html`, `style.css`,
`app.js`) with no dependencies or build step. It's deployed on Cloudflare
Workers as static assets (see `wrangler.jsonc`); every push to `main`
redeploys it. The files work on any static host.

To run it locally, serve the `public` folder with any static server, for
example:

```sh
python -m http.server 8000 --directory public
```

then open <http://localhost:8000>.

## License

[MIT](LICENSE)
