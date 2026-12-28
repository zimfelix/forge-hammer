#!/usr/bin/env python3
"""Draws the charts of DATA-SCIENCE.md and ENGINEERING.md: python3 dev/doc-figures.py

Only sums, no player names. Source: full backup of 27 December 2026, 16:53, whose last booking is from 22 December, 19:03
(580 finished investments, 53 of them reconstructed). The date figure is a schematic, not a measurement.
"""
from pathlib import Path

OUT = Path(__file__).parent / 'docs' / 'img'
BG, INK, SOFT, GRID, OFF = '#191919', '#efefef', '#9c9c9c', '#303030', '#474747'
BLUE, ORANGE = '#338ced', '#e76624'
RAMP = ['#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#1757ac']  # small to large stake


def text(x, y, s, size=14, fill=INK, anchor='start', weight=400):
    s = str(s).replace('&', '&amp;').replace('<', '&lt;')
    return f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" text-anchor="{anchor}" font-weight="{weight}">{s}</text>'


def rect(x, y, w, h, fill, r=4):
    return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{r}" fill="{fill}"/>'


def line(x1, y1, x2, y2, color=OFF, width=1, dash=''):
    return f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{color}" stroke-width="{width}"' + (f' stroke-dasharray="{dash}"' if dash else '') + '/>'


def dot(x, y, r, fill):
    return f'<circle cx="{x:.1f}" cy="{y:.1f}" r="{r}" fill="{fill}" stroke="{BG}" stroke-width="2"/>'


def save(name, width, height, title, parts):
    (OUT / name).write_text(
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" '
        f'font-family="system-ui, -apple-system, \'Segoe UI\', sans-serif"><title>{title}</title>\n'
        + rect(0, 0, width, height, BG, 10) + '\n' + '\n'.join(parts) + '\n</svg>\n', encoding='utf-8')


def stakes():
    names = ['1–10 FP', '11–50', '51–100', '101–500', 'over 500']
    paid, profit = [1151, 1631, 2355, 25702, 33600], [62267, 13738, 2672, 20970, 9462]
    p = [text(32, 40, 'Tiny stakes bring most of the profit', 20, weight=600),
         text(32, 64, '527 recorded investments, grouped by the FP paid into each one', 14, SOFT)]
    x = 32
    for name, color in zip(names, RAMP):
        p += [rect(x, 84, 12, 12, color, 3), text(x + 18, 95, name, 13, SOFT)]
        x += 34 + len(name) * 8
    for y, label, values in ((124, f'FP paid in: {sum(paid):,}', paid), (204, f'Net profit: {sum(profit):,} FP', profit)):
        p.append(text(32, y + 10, label, 14))
        x, full = 32, 736 - 2 * 4
        for i, v in enumerate(values):
            w = full * v / sum(values)
            p.append(rect(x, y + 20, w, 28, RAMP[i]))
            if w > 44:
                p.append(text(x + 8, y + 39, f'{v / sum(values):.0%}', 14, '#0b0b0b' if i < 2 else '#ffffff', weight=600))
            x += w + 2
    p.append(text(32, 282, 'Stakes of 1–10 FP: 2% of the money, 57% of the profit.', 14, SOFT))
    save('ds-stakes.svg', 800, 304, 'Share of FP paid in and of net profit by stake size', p)


def skew():
    rows = [('top 1%', 14.9), ('top 5%', 39.2), ('top 10%', 58.2), ('top 20%', 78.7)]
    p = [text(32, 40, 'A few investments carry the result', 20, weight=600),
         text(32, 64, 'Share of the net profit, 580 finished investments', 14, SOFT), line(104, 82, 104, 222)]
    for i, (name, v) in enumerate(rows):
        y = 90 + i * 34
        p += [text(94, y + 15, name, 14, SOFT, 'end'), rect(104, y, v * 3.4, 20, BLUE), rect(104, y, 6, 20, BLUE, 0),
              text(104 + v * 3.4 + 8, y + 15, f'{v:.0f}%', 14, weight=600)]
    p += [line(500, 32, 500, 222, GRID),
          text(532, 40, 'So the average misleads', 20, weight=600), text(532, 64, 'Return per investment', 14, SOFT),
          text(532, 126, '+5,356%', 40, weight=600), text(532, 148, 'mean', 14, SOFT),
          text(532, 198, '+163%', 40, weight=600), text(532, 220, 'median: the typical one', 14, SOFT)]
    save('ds-skew.svg', 800, 246, 'Concentration of the profit, mean against median return', p)


def silent():
    friends, quiet, cols = 127, 33, 32
    p = [text(32, 40, 'The silent ones are the interesting ones', 20, weight=600),
         text(32, 64, f'One dot = one of {friends} friends on the list, state of 22 December', 14, SOFT)]
    for i in range(friends):
        p.append(dot(42 + (i % cols) * 23, 94 + (i // cols) * 23, 8, BLUE if i < friends - quiet else OFF))
    p += [dot(42, 198, 7, BLUE), text(56, 203, f'{friends - quiet} with at least one finished investment', 14),
          dot(382, 198, 7, OFF), text(396, 203, f'{quiet} without any so far: look closer', 14)]
    save('ds-silent.svg', 800, 224, 'Friends with and without a finished investment', p)


def ceiling():
    days = [('19 Dec', 23075), ('20 Dec', 32674), ('21 Dec', 24681), ('22 Dec*', 17423)]
    base, top, k = 310, 90, 220 / 60000
    p = [text(32, 40, 'Why optimising stops paying off', 20, weight=600),
         text(32, 64, 'Net profit of investments finished per day, in FP', 14, SOFT)]
    for v in (0, 20000, 40000, 60000):
        y = base - v * k
        p += [line(80, y, 768, y, OFF if not v else GRID), text(70, y + 5, f'{v // 1000}K' if v else '0', 13, SOFT, 'end')]
    for i, (name, v) in enumerate(days):
        x, h = 154 + i * 172, v * k
        p += [rect(x, base - h, 24, h, BLUE), rect(x, base - 6, 24, 6, BLUE, 0), text(x + 12, base - h - 9, f'{v / 1000:.1f}K', 14, weight=600, anchor='middle'),
              text(x + 12, base + 22, name, 13, SOFT, 'middle')]
    y = base - 50000 * k
    p += [line(80, y, 768, y, SOFT, 1.5, '6 4'), text(768, y - 9, 'Production of a late city: about 50K (my estimate)', 14, INK, 'end'),
          text(32, 358, '* until 19:03. The friends list is limited to 140 places, the city keeps growing.', 13, SOFT)]
    save('ds-ceiling.svg', 800, 378, 'Investment profit per day against the estimated production of a late city', p)


def dates():
    x = lambda d: 180 + (d - 21) * 92
    real = [23.2, 23.6, 24.1, 24.7, 25.2, 25.8, 26.4]
    p = [text(32, 40, 'The bug: a break becomes one day', 20, weight=600),
         text(32, 64, 'Schematic. One dot = one finished investment with a safe place', 14, SOFT),
         rect(x(23), 84, x(27) - x(23) - 16, 190, '#232323', 6), text((x(23) + x(27) - 16) / 2, 104, 'not in the game', 13, SOFT, 'middle')]
    for d in range(21, 28):
        p.append(text(x(d), 300, f'{d} Dec', 13, SOFT, 'middle'))
    for y, a, b in ((150, 'What happened', ''), (232, 'What the', 'charts showed')):
        p += [line(x(21) - 20, y, x(27) + 30, y), text(32, y + (5 if not b else -3), a, 14)] + ([text(32, y + 15, b, 14)] if b else [])
    p += [dot(x(d), 150, 7, BLUE) for d in real]
    p += [dot(x(27), 232 - i * 9, 7, ORANGE) for i in range(len(real))]
    save('eng-date-bug.svg', 800, 322, 'Investments that finished during a break are all booked on the day of the return', p)


if __name__ == '__main__':
    for draw in (stakes, skew, silent, ceiling, dates):
        draw()
