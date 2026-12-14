# Deterring Dishonesty in Web3: Punishment Mechanisms Survey

An explorable companion site for the systematic review of social, monetary and hybrid punishment mechanisms in Web3. It lists the 145 reviewed studies with classification, abstract, PDF and BibTeX, plus charts and the paper's lens analysis.

Survey repository: https://github.com/BatchTransfer/PunishmentPolicySurvey

## What the site offers

- **Papers**: search across title, authors, venue, abstract and tags. Filter by punishment type, scenario, mechanism, evaluation lens (TF, TS, EV, EmpV), evidence (in-depth analysis, enforceability study, PDF) and year. Facet counts update with every filter. Table and card views, sortable columns, column picker.
- **Live charts**: punishment type, papers per year by type, scenario, mechanisms. Click a slice or bar to filter.
- **Paper drawer**: abstract, classification, lens ticks, what the review records (contribution and limitation), enforceability finding, PDF, DOI, BibTeX. Arrow keys move through the current results.
- **Exports**: CSV, BibTeX and JSON of the filtered set, or of everything.
- **Insights**: corpus funnel, type by scenario matrix, lens coverage by penalty type, and the 16 recent enforceability studies.
- **Shareable links**: every filter, sort, view and open paper is stored in the URL hash.
- Dark and light themes, keyboard shortcuts (`/` search, `Esc` close, arrows), mobile layout. No build step and no external CDN.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

`index.html` also works by double-click because the data ships as `data/papers.js`.

## Publish with GitHub Pages

1. Create an empty repository on GitHub and push this folder to `main` (run `git branch -m main` first, since a fresh `git init` may name the branch `master`).
2. Settings, Pages, Source: *Deploy from a branch*, Branch: `main`, folder `/ (root)`.
3. The site appears at `https://<user>.github.io/<repo>/`.

The `pdfs/` folder is about 300 MB. Check the copyright note below before making it public.

## Rebuild the data

`scripts/build_data.py` reads the survey repository, your Zotero library and the paper, then writes `data/papers.json`, `data/papers.js`, `data/papers.bib` and copies PDFs into `pdfs/`.

```bash
git clone https://github.com/BatchTransfer/PunishmentPolicySurvey /tmp/survey
python3 scripts/build_data.py \
  --survey /tmp/survey \
  --zotero ~/Zotero \
  --bib path/to/Main_bib.bib /tmp/survey/TotalPapers.md \
  --paper-tex path/to/MainPaper.tex
```

Add `--no-pdfs` to skip copying PDFs. Manual fixes for items whose Zotero metadata is incomplete live in `data/overrides.json`, keyed by the paper number in `SurveyPapers.md`.

| Source | Provides |
|---|---|
| `SurveyPapers.md` | the 145 studies and their numbers |
| `PAPER_INDEXES.md` | punishment type (from the section heading), domain, mechanism, keywords |
| Zotero | title, authors, year, venue, DOI, abstract, PDF files |
| `.bib` files | cite keys and BibTeX entries that match the paper |
| paper `.tex` | lens ticks of the 32 in-depth and 16 enforceability studies |

## Layout

```
index.html          single page app shell
assets/style.css    design system (dark and light)
assets/app.js       filters, charts, drawer, insights, routing
assets/vendor/      Chart.js 4.4.6 (vendored, MIT)
data/               generated data and manual overrides
pdfs/               PDFs named by cite key
scripts/            data build script
```

## Notes on the data

- Punishment types follow the survey repository index: 42 social, 52 monetary, 35 hybrid, 14 legal or other, 2 background. The paper's Table 2 may use different counts if a study was re-labelled during analysis.
- Lens ticks record whether a study gives explicit evidence on a lens. They show where studies place attention, not how well a mechanism performs.
- Fifteen items have no abstract in Zotero. Three BibTeX entries are generated from Zotero metadata because the paper's `.bib` has no entry for them.
- PDFs are copies kept for research use. Copyright remains with the publishers and authors. Consider publishing only open-access PDFs, or linking to the DOI instead, if you make the repository public.
