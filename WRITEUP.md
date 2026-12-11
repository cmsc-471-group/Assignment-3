# Congressional Gerrymandering Explorer (2022 vs. 2024 U.S. House)

## Team

- Tong Zhan
- Mihail Gjoni

**Canvas Group:** 8

## Visualization problem

So the problem we wanted to look at is that the share of votes a party gets in a state
doesn't always match the share of House seats it wins, because the people drawing the
district lines can pack the other side's voters into a few districts or split them up
across many. This is very hard to see from a normal results map, since every district
just shows up as red or blue and you can't tell whether the lines themselves made the
difference. Our visualization lets the reader compare all 435 districts from 2022 and
2024 side by side, color them by margin or by shape, and then walk through what happened
in the five states that redrew their maps between the two elections (AL, GA, LA, NY and
NC), ending with a chart of each state's seat share against its vote share.

The audience is regular voters and students who have heard the word gerrymandering but
have never seen the numbers behind it. This matters because a handful of redrawn states
can move several House seats without the national vote really changing, which is what we
found, since 11 of the 20 seats that flipped were in those five states. We think people
should be able to check for themselves whether their state's map is fair, instead of
just going off how strange the district shapes look.

## Dataset

- **Sources:** (all public domain U.S. government data, accessed 2026-12-10)
  - Federal Election Commission, *Federal Elections 2022*:
    https://www.fec.gov/documents/5676/federalelections2022.xlsx
  - Office of the Clerk, U.S. House of Representatives, *Statistics of the Presidential and
    Congressional Election of November 5, 2024*:
    https://clerk.house.gov/member_info/electionInfo/2024/statistics2024.pdf
  - U.S. Census Bureau, cartographic boundary shapefiles for the 118th and 119th
    congressional districts:
    https://www2.census.gov/geo/tiger/GENZ2022/shp/cb_2022_us_cd118_5m.zip and
    https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_cd119_5m.zip
- **Transformations:** Everything is done in `scripts/preprocess.py`. We read both Census
  shapefiles, dropped DC and the territories so only the 435 voting districts are left,
  rounded coordinates to 4 decimals so the GeoJSON loads faster, and computed Polsby-Popper
  compactness (4π · area / perimeter²) for each district. House votes for 2022 come from
  the FEC spreadsheet and for 2024 from the House Clerk PDF, which we parsed with `pypdf`.
  States with fusion voting, such as NY and CT, list one candidate on several party lines,
  so we added those rows back together under D or R. We also cleaned up footnote marks in
  party labels and picked the full-term race when a district had a special election on the
  same day. Then we joined votes to shapes on GEOID, computed each district's two-party
  margin and wasted votes, and rolled everything up to the state level to get seat share,
  vote share, seat-vote gap and Efficiency Gap. The results line up with the official
  totals, 213 D / 222 R in 2022 and 215 D / 220 R in 2024.
- **Size:** For each year, a district file with 435 rows × 18 columns (CSV, plus a GeoJSON
  with the same 18 properties on each of the 435 shapes) and a state file with 50 rows ×
  17 columns. That's 870 district rows and 100 state rows across both years.
- **Schema:** District files: `geoid`, `state_fips`, `state_abbr`, `state_name`,
  `district`, `namelsad`, `winner_party`, `winner_name`, `dem_votes`, `rep_votes`,
  `other_votes`, `total_votes`, `margin_pct` (two-party margin, (D − R) / (D + R)),
  `polsby_popper` (0 to 1), `wasted_dem`, `wasted_rep`, `unopposed`, `aland_km2`. State
  files include `seats`, `contested_seats`, `dem_seats`, `rep_seats`, `dem_vote_share`,
  `dem_seat_share`, `seat_vote_gap`, `efficiency_gap` (positive = pro-D, negative = pro-R)
  and `mean_polsby_popper`. Full column tables are in `README.md`.
- **Sample items** (`data/processed/house_2022_districts.csv`):

```
geoid,state_abbr,district,winner_party,winner_name,dem_votes,rep_votes,other_votes,total_votes,margin_pct,polsby_popper,wasted_dem,wasted_rep,unopposed
0102,AL,02,R,"Moore, Barry",58014,137460,3487,198961,-0.4064,0.2981,58014.0,39723.0,False
0103,AL,03,R,"Rogers, Mike",47859,135602,6945,190406,-0.4783,0.2983,47859.0,43871.5,False
```

(See `README.md` for the full details.)

## What's new in our approach

Most gerrymandering graphics show one election's map, or judge districts by how odd they
look. We tried to do something different and put two elections next to each other on the
same 435 districts. That way the reader can see what changed when only the lines changed.
The Compare Side-by-Side mode and the animated "2024 After Redraw" step make that change
visible, and the side-by-side tooltips let you check any district in both years.

This setup led to a finding we didn't expect. 11 of the 20 seats that flipped were in the
five redrawn states, but those redraws mostly cancelled out nationally (29 D / 38 R became
32 D / 35 R). We also tested the "weird shapes mean gerrymandering" idea instead of just
assuming it. Our Compactness vs. Margin scatter plot shows almost no relationship between a
district's Polsby-Popper score and how lopsided its race was (correlation about 0 in both
years). The plot also points out the coastline problem, where districts with jagged coasts
or islands score as "irregular" even though nobody drew them that way. So our tool steers
readers toward seat-vote and Efficiency Gap numbers instead of district shapes.

## Links

- **Live demo:** https://cmsc-471-group.github.io/Assignment-3/
- **Code repo:** https://github.com/cmsc-471-group/Assignment-3
