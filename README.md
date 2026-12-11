# Congressional Gerrymandering Explorer (2022 vs. 2024 U.S. House)

An interactive visualization explaining how congressional district boundaries shape representation in the U.S. House of Representatives, comparing the 2022 (118th Congress) and 2024 (119th Congress) elections. Using official Federal Election Commission (FEC), U.S. House Clerk, and U.S. Census Bureau `.gov` datasets, the project breaks down wasted votes, Efficiency Gaps, seat-vote disproportionality, and Polsby-Popper compactness across all 435 voting districts—including the five states (AL, GA, LA, NY, NC) that redrew their maps between 2022 and 2024.

Live demo: TODO: https://cmsc-471-group.github.io/Assignment-3/

## Team

CMSC471, Canvas Group 8

- Tong Zhan
- Mihail Gjoni

## Task split (~50/50)

**Tong Zhan (~50%)**
- [x] Source the `.gov` raw datasets (`data/raw/`), write `scripts/preprocess.py`, and generate the cleaned 2022/2024 GeoJSON and CSV outputs (`data/processed/`).
- [x] Build the interactive D3 district map (`2022`, `2024`, `Compare Side-by-Side`), `1x–40x` zoom/pan with `non-scaling-stroke`, state filter, and side-by-side comparison tooltips (`js/chart.js`, `js/main.js`, `js/tooltip.js`).
- [x] Build the 3-step `#chart-2` slideshow (`2022 Baseline`, `2024 After Redraw` sequential animation, `Seat vs. Vote Gap` 2D proportionality plot) and add `.gov` sources, inspiration links, and AI Usage in `index.html`.
- [x] Final bug cleanup, verify the live GitHub Pages deployment, and export/submit the final Canvas PDF (`WRITEUP.md`).

**Mihail Gjoni (~50%)**
- [x] Add a **Polsby-Popper Compactness vs. Margin** view (or extra legends/annotations) to `#chart-2` and verify all state/district numbers against `data/processed/`.
- [x] Write the **Key Takeaways** (`#conclusion`) summarizing what the 2022 vs. 2024 data shows (including the coastline caveat for compactness) and fill in your **AI Usage** entry in `index.html`.
- [x] Polish the visual design (typography, mobile/responsive spacing, legend clarity) and help draft the problem/dataset write-up in `WRITEUP.md`.

## Running locally

This is a static site (plain HTML/CSS/JS) with no build step. The page loads data with `fetch`, so you need a local web server rather than opening `index.html` directly.

```bash
# from the repo root
python -m http.server 8000
# then open http://localhost:8000
```

To regenerate the cleaned GeoJSON/CSV files in `data/processed/` from `data/raw/`:

```bash
python scripts/preprocess.py
```

`scripts/preprocess.py` uses Python's built-in modules plus `pypdf` (for reading `statistics2024.pdf`).

## Deploying to GitHub Pages

1. Push to `main`.
2. In the repo, go to Settings -> Pages -> Build and deployment, set the source to Deploy from a branch, and choose `main` / `/ (root)`.
3. The site will appear at `https://cmsc-471-group.github.io/Assignment-3/`.

## Project structure

```
index.html                  Page structure: hero, sections, sources footer
css/style.css               Styles
js/main.js                  Entry point: loads data, state, controls, render()
js/chart.js                 Reusable chart skeleton (SVG, margins, axes, update())
js/tooltip.js               Tooltip helper for details on demand
data/raw/                   Original downloaded .gov data
data/processed/             Cleaned GeoJSON/CSV files loaded by the site
scripts/preprocess.py       Preprocessing script
README.md                   Project overview, data documentation, and run instructions
WRITEUP.md                  Template for the Canvas PDF
```

## Data sources

All data in this project comes from `.gov` files and is credited in `index.html` too. Original downloads sit untouched in `data/raw/`, while the cleaned GeoJSON/CSV files that our D3 charts actually load live in `data/processed/`.

| Dataset | Publisher | URL | Date accessed | License |
|---------|-----------|-----|---------------|---------|
| Federal Elections 2022 (`federalelections2022.xlsx`) | Federal Election Commission (FEC) | https://www.fec.gov/documents/5676/federalelections2022.xlsx | 2026-12-10 | Public Domain (U.S. Government) |
| Statistics of the Presidential and Congressional Election of Nov. 5, 2024 (`statistics2024.pdf`) | Office of the Clerk, U.S. House of Representatives | https://clerk.house.gov/member_info/electionInfo/2024/statistics2024.pdf | 2026-12-10 | Public Domain (U.S. Government) |
| 118th Congressional Districts (`cb_2022_us_cd118_5m.zip`) | U.S. Census Bureau | https://www2.census.gov/geo/tiger/GENZ2022/shp/cb_2022_us_cd118_5m.zip | 2026-12-10 | Public Domain (U.S. Government) |
| 119th Congressional Districts (`cb_2024_us_cd119_5m.zip`) | U.S. Census Bureau | https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_cd119_5m.zip | 2026-12-10 | Public Domain (U.S. Government) |

## Data transformations

We put the entire cleaning pipeline in `scripts/preprocess.py`. First, we read both Census shapefiles (`cb_2022_us_cd118_5m.zip` for 2022 and `cb_2024_us_cd119_5m.zip` for 2024), drop non-voting territories/DC (keeping the 435 voting House districts across 50 states), and round coordinates to 4 decimal places so the GeoJSON loads fast in the browser. Second, we compute Polsby-Popper compactness (`4π · Area / Perimeter²`) for every district polygon using local meter projections.

Third, we pull 2022 House votes from sheet 8 (`US House Results by State`) in `federalelections2022.xlsx`, and 2024 House votes from the `FOR UNITED STATES REPRESENTATIVE` sections of `statistics2024.pdf` using `pypdf` layout extraction. States like NY and CT use fusion voting, which splits one candidate across seperate party rows (like `R` and `CRV`), so we summed their general votes and assigned them to `D` or `R` instead of `OTHER` (skipping `Blank` and `Void` ballot lines in the 2024 PDF). For 2022, we also stripped trailing `*` footnotes from party labels (like `R*` in UT) and prioritized `Full Term` over `Unexpired Term` when a district had a special election on the same day (falling back to `Unexpired Term` for `IN-02` since only that label was present). After joining on `GEOID` (`STATEFP + CD118FP` / `CD119FP`), the 435 districts come out to 213 Democrats and 222 Republicans in 2022, and 215 Democrats and 220 Republicans in 2024.

Finally, we calculate wasted votes (`votes - 50%` for winners, all votes for losers) in contested two-party races, then aggregate to the state level to get seat-vote gaps and Efficiency Gaps (`(wasted_rep - wasted_dem) / two_party_votes`). One caveat to keep in mind is that unopposed races (or districts with only one major party on the ballot) have zero two-party wasted votes so they don't skew the state Efficiency Gap.

## Dataset size & schema

- `data/processed/districts_2022.geojson`: 435 district features, 18 properties each (`3,498,574` bytes / ~3.50 MB)
- `data/processed/house_2022_districts.csv`: 435 rows × 18 columns (`59,702` bytes)
- `data/processed/house_2022_states.csv`: 50 rows × 17 columns (`5,120` bytes)
- `data/processed/districts_2024.geojson`: 435 district features, 18 properties each (`3,517,966` bytes / ~3.52 MB)
- `data/processed/house_2024_districts.csv`: 435 rows × 18 columns (`58,889` bytes)
- `data/processed/house_2024_states.csv`: 50 rows × 17 columns (`5,179` bytes)

District schema (`house_2022_districts.csv` / `districts_2022.geojson`):

| Column | Type | Description | Example |
|--------|------|-------------|---------|
| `geoid` | string | 4-digit FIPS state + district ID | `0102` |
| `state_fips` | string | 2-digit Census state FIPS code | `01` |
| `state_abbr` | string | 2-letter postal abbreviation | `AL` |
| `state_name` | string | Full state name | `Alabama` |
| `district` | string | 2-digit district number (`00` for at-large) | `02` |
| `namelsad` | string | Official Census district label | `Congressional District 2` |
| `winner_party` | string | Winning party (`D`, `R`, or `OTHER`) | `R` |
| `winner_name` | string | Winning candidate name | `Moore, Barry` |
| `dem_votes` | int | Democratic general election votes | `58014` |
| `rep_votes` | int | Republican general election votes | `137460` |
| `other_votes` | int | Third-party/write-in votes | `3487` |
| `total_votes` | int | Total general election votes cast | `198961` |
| `margin_pct` | float | Two-party margin `(D - R) / (D + R)` | `-0.4064` |
| `polsby_popper` | float | Shape compactness score (`0` to `1`) | `0.2981` |
| `wasted_dem` | float | Wasted Democratic votes | `58014.0` |
| `wasted_rep` | float | Wasted Republican votes | `39723.0` |
| `unopposed` | bool | Whether the race was unopposed | `False` |
| `aland_km2` | float | Land area in square kilometers | `26956.43` |

State schema (`house_2022_states.csv`):

| Column | Type | Description | Example |
|--------|------|-------------|---------|
| `state_abbr` | string | 2-letter postal abbreviation | `NM` |
| `seats` | int | Total U.S. House seats | `3` |
| `contested_seats` | int | Seats with both D and R votes > 0 | `3` |
| `dem_seats` | int | Seats won by Democrats | `3` |
| `rep_seats` | int | Seats won by Republicans | `0` |
| `dem_vote_share` | float | Statewide Democratic two-party vote share | `0.5506` |
| `dem_seat_share` | float | Statewide Democratic seat share | `1.0` |
| `seat_vote_gap` | float | `dem_seat_share - dem_vote_share` | `0.4494` |
| `efficiency_gap` | float | Efficiency Gap (positive = pro-D, negative = pro-R) | `0.3987` |
| `mean_polsby_popper` | float | Average district Polsby-Popper score | `0.312` |

Sample rows (`house_2022_districts.csv`):

```csv
geoid,state_fips,state_abbr,state_name,district,namelsad,winner_party,winner_name,dem_votes,rep_votes,other_votes,total_votes,margin_pct,polsby_popper,wasted_dem,wasted_rep,unopposed,aland_km2
0101,01,AL,Alabama,01,Congressional District 1,R,"Carl, Jerry",0,140592,27558,168150,-1.0,0.1427,0.0,0.0,False,14843.89
0102,01,AL,Alabama,02,Congressional District 2,R,"Moore, Barry",58014,137460,3487,198961,-0.4064,0.2981,58014.0,39723.0,False,26956.43
0103,01,AL,Alabama,03,Congressional District 3,R,"Rogers, Mike",47859,135602,6945,190406,-0.4783,0.2983,47859.0,43871.5,False,21381.38
```

## Acknowledgements

- D3.js v7 (https://d3js.org/)
- FiveThirtyEight, *The Atlas of Redistricting* (https://projects.fivethirtyeight.com/redistricting-maps/)
- The New York Times, *U.S. House Election Results & Shift Maps* (https://www.nytimes.com/interactive/2024/11/05/us/elections/results-house.html)
- Princeton Gerrymandering Project, *Redistricting Report Card* (https://gerrymander.princeton.edu/)
