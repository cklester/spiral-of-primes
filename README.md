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
- Up to 4,000,000 numbers, from any starting number.
- Color modes: plain, twin primes, primes mod 4, primes mod 6, and the gap to
  the previous prime.
- Optional faint dots for non-primes.
- Scroll to zoom, drag to pan; zoom in far to see every number; hover for
  details.
- Shareable links: all settings are kept in the URL.
- Save the current view as a PNG.

## Running it

It's three static files (`index.html`, `style.css`, `app.js`) with no
dependencies or build step. Host them anywhere that serves static files
(GitHub Pages, Netlify, Cloudflare Pages, any web server).

To run it locally, serve the folder with any static server, for example:

```sh
python -m http.server 8000
```

then open <http://localhost:8000>.

## License

[MIT](LICENSE)
