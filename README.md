# TODO: Project Title

TODO: A short description of the visualization: what complex subject it
explains, and how the reader interacts with it.

**Live demo:** TODO: https://cmsc-471-group.github.io/Assignment-3/

## Team

CMSC471, Canvas Group TODO

- TODO: Name
- TODO: Name
- TODO: Name

## Running locally

This is a static site (plain HTML/CSS/JS) with no build step. The page loads
data with `fetch`, so you need a local web server. Opening `index.html`
directly will not work.

```bash
# from the repo root
python3 -m http.server 8000
# then open http://localhost:8000
```

## Deploying to GitHub Pages

1. Push to `main`.
2. In the repo, go to **Settings → Pages → Build and deployment**, set the source
   to **Deploy from a branch**, and choose `main` / `/ (root)`.
3. The site will appear at `https://cmsc-471-group.github.io/Assignment-3/`.

## Project structure

```
index.html          Page structure: hero, sections, sources footer
css/style.css       Styles (palette and fonts are TODO)
js/main.js          Entry point: loads data, state, controls, render()
js/chart.js         Reusable chart skeleton (SVG, margins, axes, update())
js/tooltip.js       Tooltip helper for details on demand
data/raw/           Original downloaded data
data/processed/     Cleaned data the site loads
data/README.md      Data sources, transformations, schema, samples
scripts/            Preprocessing scripts
WRITEUP.md          Template for the Canvas PDF
```

## Data sources

TODO: List the datasets (details are in [data/README.md](data/README.md)).

## Acknowledgements

- TODO: Example visualizations or explorables that inspired this project
- TODO: Libraries used
