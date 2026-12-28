# Alibaba homepage study (2026-12-09)

Source: https://www.alibaba.com/ via headed browser (Playwright).  
Native Alibaba app: **not available** on this VM — used official mobile web + owner’s pasted app screenshot for 3-up carousel density.

## Breakpoints measured

| Surface | Viewport | Notes |
|---|---|---|
| Mobile | 390×844 | Primary reference |
| Tablet (iPad UA) | 768×1024 | Serves mobile site |
| Desktop | 1440×900 | Desktop chrome; feed blocked by bot slider |

## Key measurements (mobile 390)

- Fixed header ~50px (logo + search pill)
- Category chips ~22px text row
- Shortcut tiles ~128×52, 4px gap
- Product feed: **2 columns** on live mobile web; **3-up horizontal carousels** in app-style sections
- Feed card image: ~179×179 square; gap ~8px; side pad 12px
- Title ~12px; price ~14px bold
- Bottom bar ~56px fixed

## Flexa product decision

Owner brief requires **3 products per row on mobile** (Alibaba app density / carousel style), not the live 2-col feed. We implement **3-col mobile** while keeping Flexa green identity.

## Artifacts

Screenshots + scroll video under `/opt/cursor/artifacts/alibaba-home-study/` (copied into this folder when available).
