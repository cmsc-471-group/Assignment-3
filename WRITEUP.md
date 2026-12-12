# Congressional Gerrymandering Explorer (2022 vs. 2024 U.S. House)

## Team

- Tong Zhan
- Mihail Gjoni

**Canvas Group:** 8

## Visualization problem

Getting over half the votes in a state doesn't always give a party half the House seats. Whoever draws the district lines can pack the other side's voters into one or two safe seats, or split them across several close losses. A regular results map hides that completely because every district just shows up as red or blue. Here, you can put all 435 districts from 2022 and 2024 side by side, zoom into urban areas, and check wasted votes or Efficiency Gaps directly (especially in AL, GA, LA, NY, and NC, where 11 of the 20 seat flips occured after court redraws). Putting those seat/vote numbers next to the maps lets you see if a state's delegation actually matches how people voted.

## Dataset

- **Sources** (public domain U.S. government files):
  - Federal Election Commission (FEC), *Federal Elections 2022*: https://www.fec.gov/documents/5676/federalelections2022.xlsx
  - Office of the Clerk, U.S. House of Representatives, *Statistics of the Presidential and Congressional Election of November 5, 2024*: https://clerk.house.gov/member_info/electionInfo/2024/statistics2024.pdf
  - U.S. Census Bureau, Cartographic Boundary Shapefiles for the 118th & 119th Congressional Districts: https://www2.census.gov/geo/tiger/GENZ2022/shp/cb_2022_us_cd118_5m.zip and https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_cd119_5m.zip
- **Transformations:** All of our cleaning happens in one Python script (`scripts/preprocess.py`). First, we read both Census shapefiles and drop DC/territories so only the 435 voting districts remain. We rounded coordinates to 4 decimal places so the GeoJSON loads fast in the browser, then computed Polsby-Popper compactness (`4π · Area / Perimeter²`) for each district (where 1 is a circle and values near 0 are stretched or jagged). Second, we pull 2022 House votes from the FEC spreadsheet and 2024 votes from the House Clerk PDF using `pypdf`. States like NY and CT use fusion voting, which puts one candidate on seperate party lines, so we summed their general votes and gave the total to D or R instead of dropping them into OTHER. We also stripped `*` footnotes from party labels and used the full-term race when a district had a special election on the same day. After joining on `GEOID`, our counts match the official totals of 213 D / 222 R in 2022 and 215 D / 220 R in 2024.
- **Size:** For each year, one district CSV (435 rows × 18 columns), one state CSV (50 rows × 17 columns), and one GeoJSON file (435 polygon features with the same 18 properties). Across both years, that's 870 district rows and 100 state rows.
- **Schema:** District files include `geoid`, `state_fips`, `state_abbr`, `state_name`, `district`, `namelsad`, `winner_party`, `winner_name`, `dem_votes`, `rep_votes`, `other_votes`, `total_votes`, `margin_pct` (`(D - R) / (D + R)`), `polsby_popper` (`0` to `1`), `wasted_dem`, `wasted_rep`, `unopposed`, and `aland_km2`. State files include `seats`, `contested_seats`, `dem_seats`, `rep_seats`, `dem_votes`, `rep_votes`, `total_votes`, `dem_vote_share`, `dem_seat_share`, `seat_vote_gap`, `efficiency_gap`, `wasted_dem`, `wasted_rep`, and `mean_polsby_popper`.
- **Sample items** (`data/processed/house_2022_districts.csv`):

```csv
geoid,state_abbr,district,winner_party,winner_name,dem_votes,rep_votes,other_votes,total_votes,margin_pct,polsby_popper,wasted_dem,wasted_rep,unopposed
0101,AL,01,R,"Carl, Jerry",0,140592,27558,168150,-1.0,0.1427,0.0,0.0,False
0102,AL,02,R,"Moore, Barry",58014,137460,3487,198961,-0.4064,0.2981,58014.0,39723.0,False
0103,AL,03,R,"Rogers, Mike",47859,135602,6945,190406,-0.4783,0.2983,47859.0,43871.5,False
```

## What's new in our approach

Most gerrymandering maps only show one election or judge districts by how odd they look. We put 2022 and 2024 side by side on the same 435 districts with 1x–40x urban zoom, gold borders on the 20 flipped seats, and a 4-step story chart (`2022 Baseline`, `2024 After Redraw`, `Seat vs. Vote Gap`, and `Compactness vs. Margin`). Even though 11 of the 20 flipped seats were in the five redrawn states, those redraws mostly cancelled out nationally (going from 29 D / 38 R to 32 D / 35 R). When we tested whether weird shapes mean gerrymandering, our Step 4 scatter plot showed almost no correlation between Polsby-Popper scores and lopsided margins in either year (plus coastal/island districts like AK-AL, LA-01, MA-09, and MI-01 naturally score low because of jagged shorelines). That's why our explorer focuses readers on seat/vote numbers instead of shape alone.

## Links

- **Live demo:** https://cmsc-471-group.github.io/Assignment-3/
- **Video demonstration:** https://drive.google.com/file/d/1LbTPT7OUW__u8phkGIDLPEJ6s1XEEPHu/view?usp=sharing
- **Code repo:** https://github.com/cmsc-471-group/Assignment-3
