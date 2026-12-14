# Amrabad Tiger Reserve – official website

Static site (index.html + assets/) for GitHub Pages. Content from the ATR achievements note: tiger recovery, prey density, Swachh Sevaks plastic clean-up, jute bag livelihood and the Apollo health initiative.

To publish: Settings → Pages → Deploy from branch `main`, folder `/ (root)`.

## Live figures ("Reserve at a glance")

`assets/live-data.js` reads totals from the ATR DBMS Google Sheets (Water Grid, Base camps, Forest fires, Civil works, RoFR, M-STrIPES patrols) every time the page opens and every 5 minutes. It only sends read queries for counts and totals: it never writes to the sheets and does not download names, phone numbers or locations. The sheets must stay shared "Anyone with the link – Viewer", as they already are for the dashboard modules. Tiger Monitoring and Staff details are private (sign-in only), so their cards show published figures.
