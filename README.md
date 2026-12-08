# CapLite project page

Source of the project page for the [CapLite arXiv preprint](https://arxiv.org/abs/2611.17115).

Built on Roman Hauksson-Neill's [academic project page template](https://github.com/RomanHauksson/academic-project-astro-template)
(Astro + MDX). The page content is in `src/paper.mdx`.

## Build

Requirements: Node.js 24 or later and Python 3.

```bash
python3 scripts/build_data.py --caplite ../CapLite   # data from the paper repository
npm ci
npm run build                                         # static site in dist/
npx astro preview --port 4391 --host 127.0.0.1        # local preview
```

`scripts/build_data.py` reads the CapLite repository and writes the generated files: the aggregates behind the
interactive figures and the results explorer (`src/data/results.json`, checked against the
paper's main table on every run) and the case-study episodes for the episode browser (`src/data/examples.json`).
It needs the CapLite repository's `.venv` (for the AgentDojo task texts). Rerun it whenever the paper's figures or
numbers change.
