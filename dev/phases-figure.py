#!/usr/bin/env python3
"""Draws the teaser of the README: python3 dev/phases-figure.py

A panorama: a 2.5D road swings in waves, every phase lies free in one of its bends as a cycle of three steps, in line
with the four boxes below. A coin runs through every cycle, as on the road. The size of a loop on the road stands for what the tricks bring: an estimate, not a measurement. Result: Stats tab of 31 December 2026.
"""
import math
from pathlib import Path

OUT = Path(__file__).parent / 'docs' / 'img' / 'phases.svg'
W, H = 1000, 588
UP, LOW, TILT, RW = 170, 425, .56, 15  # the two heights of the road, how flat a loop lies, width of the road
LIGHT, GOLD, CYAN, INK, EDGE = '#fff4dc', '#ffd66b', '#8fe3f2', '#2a1a12', '#1c0f0a'
LOOPS = [(48, UP, 17), (106, UP, 26), (176, UP, 38), (312, LOW, 22), (392, LOW, 58),
         (590, UP, 44), (668, UP, 24), (812, LOW, 17), (852, LOW, 10)]
BENDS = {2: (216, 300), 4: (458, 542), 6: (700, 784)}  # after loop n the road changes its height
TITLE = ('A road in four phases: Snipe, Arc, Gold, City. The loops grow until Arc 100 after about two weeks and shrink '
         'afterwards, while the city grows. Below: the extension reads along, stores, analyses and shows.')


def text(x, y, s, size=15, fill=LIGHT, weight=400, serif=False, anchor='start'):
    font = ' font-family="Georgia, serif"' if serif else ''
    return f'<text x="{x}" y="{y}" font-size="{size}" fill="{fill}" font-weight="{weight}" text-anchor="{anchor}"{font}>{s}</text>'


def line(points):
    return 'M' + 'L'.join(f'{x:.1f} {y:.1f}' for x, y in points)


def road():
    """Points of the road, places where a piece ends (a later piece crosses over an earlier one), index of Arc 100."""
    p, cuts, goal = [(-12, UP)], [], 0
    for i, (cx, y, r) in enumerate(LOOPS):
        d = r * .45
        p.append((cx - d, y))
        start = len(p)
        for k in range(1, 41):
            a = 2 * math.pi * k / 40
            p.append((cx - d + 2 * d * k / 40 + r * math.sin(a), y - r * (1 - math.cos(a)) * TILT))
        cuts.append(start + 20)
        if i in BENDS:
            x0, x1 = BENDS[i]
            y1 = LOW if y == UP else UP
            p.append((x0, y))
            if i == 4:
                goal = len(p)
            for k in range(1, 31):
                u, v = k / 30, 1 - k / 30
                p.append((x0 * v**3 + 3 * x1 * u * v * v + 3 * x0 * u * u * v + x1 * u**3, (y * (v**3 + 3 * u * v * v) + y1 * (3 * u * u * v + u**3))))
    p.append((W + 12, LOW))
    return p, cuts, goal


def slab(points, color, side, dash):
    d, s = line(points), 'fill="none" stroke-linejoin="round" stroke-width'
    return (f'<path d="{d}" transform="translate(0 8)" {s}="{RW}" stroke="{side}"/><path d="{d}" transform="translate(0 4)" {s}="{RW}" stroke="{side}"/>'
            f'<path d="{d}" {s}="{RW + 3.5}" stroke="{EDGE}"/><path d="{d}" {s}="{RW}" stroke="{color}"/>'
            f'<path class="f" d="{d}" {s}="1.9" stroke="{dash}" stroke-dasharray="8 10"/>')


def motif(i, body, scale, dy, shadow):
    x, y = LOOPS[i][0], LOOPS[i][1] - LOOPS[i][2] * TILT + dy
    return (f'<ellipse cx="{x}" cy="{y:.1f}" rx="{shadow}" ry="{shadow * .28:.1f}" fill="#140a08" opacity=".35"/>'
            f'<g transform="translate({x} {y:.1f}) scale({scale})" stroke="{INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round">{body}</g>')


HOUSE = '<path d="M-15 0V-17H15V0Z" fill="#fff8e8"/><path d="M-20 -16L0 -34L20 -16Z" fill="#d9573a"/><path d="M-4 0V-10H4V0" fill="#735c49"/>'
ARC = ('<path d="M-40 -22H40Q34 0 18 0H-18Q-34 0 -40 -22Z" fill="#b9733a"/><path d="M-22 -22V-40H22V-22Z" fill="#fff8e8"/>'
       '<path d="M-29 -39L0 -60L29 -39Z" fill="#d9573a"/><path d="M-5 -22V-33H5V-22M-34 -11H34" fill="none"/>')
PERSON = '<g transform="translate({} 0)"><path d="M-10 0V-13Q-10 -23 0 -23T10 -13V0Z" fill="{}"/><circle cy="-31" r="7.5" fill="#fff8e8"/></g>'
PARTNERS = (PERSON.format(-25, '#3f7f8c') + PERSON.format(25, '#c8643f')
            + '<path d="M-13 -30H13V-8H-13Z" fill="#ffd25e"/><path d="M-7 -13V-25H2V-19H7V-13ZM-7 -19H2V-13" fill="none" stroke-width="1.6"/>')

BOXES = [
    ('<path d="M13 4Q6 4 6 11T1 20Q6 21 6 29T13 36M29 4Q36 4 36 11T41 20Q36 21 36 29T29 36"/><path d="M15 20h.1M21 20h.1M27 20h.1" stroke-width="4.5"/>', 'Read', 'server answers'),
    ('<ellipse cx="21" cy="8" rx="16" ry="5.5"/><path d="M5 8V32C5 40 37 40 37 32V8M5 20C5 28 37 28 37 20"/>', 'Store', 'in your browser'),
    ('<circle cx="17" cy="17" r="13"/><path d="M27 27L38 38M11 22V17M17 22V11M23 22V14"/>', 'Analyse', 'what really pays'),
    ('<path d="M3 3V37H40"/><path d="M9 30L18 21L25 25L38 8M30 8H38V16" stroke="#ffd75e"/>', 'Show', 'live in the game')]


def phase(x, y, number, name, sub, steps, bottleneck, color):
    """One phase around the middle of its ring: cycle 1-2-3 with a running coin, name, steps, bottleneck."""
    r = 42

    def at(deg):
        a = math.radians(deg - 90)
        return x + r * math.cos(a), y + r * math.sin(a)

    out = [f'<circle cx="{x}" cy="{y}" r="{r}" fill="#140a08" opacity=".38"/>']
    for k in range(3):
        (x0, y0), (x1, y1) = at(k * 120 + 20), at(k * 120 + 92)
        out.append(f'<path d="M{x0:.1f} {y0:.1f}A{r} {r} 0 0 1 {x1:.1f} {y1:.1f}" fill="none" stroke="{color}" stroke-width="4"/>'
                   f'<path d="M-2 -7L9 0L-2 7Z" fill="{color}" transform="translate({x1:.1f} {y1:.1f}) rotate({k * 120 + 94})"/>')
    out.append(f'<g class="mv"><ellipse cy="1.8" rx="5" ry="4" fill="#8c5514"/><ellipse rx="5" ry="4" fill="#ffe08a" stroke="#8c5514" stroke-width="1.1"/>'
               f'<animateMotion dur="7s" begin="-{x % 7}s" repeatCount="indefinite" path="M{x} {y - r}A{r} {r} 0 0 1 {x} {y + r}A{r} {r} 0 0 1 {x} {y - r}"/></g>')
    for k in range(3):
        nx, ny = at(k * 120)
        out += [f'<circle cx="{nx:.1f}" cy="{ny:.1f}" r="11.5" fill="{EDGE}" stroke="{color}" stroke-width="2.2"/>', text(f'{nx:.1f}', f'{ny + 4.8:.1f}', k + 1, 13.5, LIGHT, 700, anchor='middle')]
    out += [text(x, y + 8, number, 23, '#ffe6ad', 700, True, 'middle'), text(x, y + 71, name, 21, '#ffe6ad', 700, True, 'middle'),
            text(x, y + 88, sub, 14, '#f0dcbc', anchor='middle')]
    for k, s in enumerate(steps):
        out += [text(x - 90, y + 110 + k * 19, k + 1, 15, color, 700), text(x - 73, y + 110 + k * 19, s)]
    return out + [text(x, y + 170, 'Bottleneck: ' + bottleneck, 14.5, color, 700, anchor='middle')]


def draw():
    points, cuts, goal = road()
    o = [f'''<defs><linearGradient id="bg"><stop offset="0" stop-color="#1b4158"/><stop offset=".24" stop-color="#4f4650"/><stop offset=".45" stop-color="#87452f"/><stop offset=".68" stop-color="#63303a"/><stop offset="1" stop-color="#241733"/></linearGradient>
<radialGradient id="gl" gradientUnits="userSpaceOnUse" cx="392" cy="392" r="300"><stop offset="0" stop-color="#ffc766" stop-opacity=".75"/><stop offset=".3" stop-color="#ef9a45" stop-opacity=".36"/><stop offset="1" stop-color="#d9703a" stop-opacity="0"/></radialGradient>
<clipPath id="fr"><rect width="{W}" height="{H}" rx="12"/></clipPath></defs>
<g clip-path="url(#fr)"><rect width="{W}" height="{H}" fill="url(#bg)"/><rect width="{W}" height="{H}" fill="url(#gl)"/>''',
         text(30, 40, 'Playing a city builder like a hedge fund', 27, '#ffe6ad', 700, True),
         text(30, 64, 'A browser extension that shows where Forge Points (FP) pay off.'),
         f'<path d="{line(points)}" transform="translate(4 15)" fill="none" stroke="#140a08" stroke-opacity=".35" stroke-width="{RW + 2}" stroke-linejoin="round"/>']
    # the city stands behind the shrinking loops: the only thing that still grows
    for x, w, h, c in ((902, 22, 50, '#cfc3a8'), (974, 20, 61, '#cfc3a8'), (920, 25, 72, '#fff8e8'), (948, 27, 94, '#e0a63c')):
        y = LOW - 6
        o.append(f'<rect x="{x}" y="{y - h}" width="{w}" height="{h}" fill="{c}" stroke="{INK}" stroke-width="2"/>'
                 + ''.join(f'<path d="M{x + 5} {y - h + z}H{x + w - 4}" stroke="{INK}" stroke-width="2.8" stroke-dasharray="3.4 3.4"/>' for z in range(11, h - 16, 11)))
    ends = [0] + sorted(cuts + [goal]) + [len(points) - 1]
    for a, b in zip(ends, ends[1:]):
        o.append(slab(points[max(0, a - 1):b + 1], *(('#f0b23e', '#8f5215', '#fff6d6') if b <= goal else ('#a08c78', '#574637', '#e9dcc8'))))
    o += [motif(2, HOUSE, .72, 7, 13), motif(4, ARC, .7, 13, 28), motif(5, PARTNERS, .62, 8, 22)]
    o.append(f'<path id="r" d="{line(points)}" fill="none"/>')
    for k in range(7):
        o.append(f'<g class="mv"><ellipse cy="2.5" rx="6.8" ry="5" fill="#8c5514"/><ellipse rx="6.8" ry="5" fill="#ffe08a" stroke="#8c5514" stroke-width="1.3"/>'
                 f'<animateMotion dur="42s" begin="-{k * 6 + 2}s" repeatCount="indefinite"><mpath href="#r"/></animateMotion></g>')
    o += phase(137, 258, 'I', 'Snipe', 'FP, nothing else', ['Snipe the GBs of friends', 'Take the profit in FP', 'Snipe more, repeat'], 'FP', '#8cc4ff')
    o += phase(379, 140, 'II', 'Arc', 'FP into Arc blueprints', ['Keep sniping for FP', 'Pay into Arcs: blueprints', 'Level up: higher rewards'], 'Arc blueprints', '#ffbe78')
    o += phase(621, 258, 'III', 'Gold', 'blueprints over FP', ['Swap snipes for boosters', 'Join gold boost groups', 'Collect gold blueprints'], 'gold blueprints', '#ffdf70')
    o += phase(870, 140, 'IV', 'City', 'it outgrows the tricks', ['City makes more FP', 'Higher attack boosts', 'More battles, more points'], 'a reason to go on', '#b5da7c')
    o += [text(500, 468, 'Arc 100 after about 2 weeks<tspan dx="16" font-family="system-ui, -apple-system, \'Segoe UI\', sans-serif" font-size="14.5" font-weight="400" fill="' + LIGHT + '">502,426 FP spent, +318,900 FP profit</tspan>', 17, GOLD, 700, True, 'middle')]
    # below the ground: what the extension does, data packets run through the four boxes
    o += [f'<path d="M0 482Q250 474 500 482T{W} 482V{H}H0Z" fill="#0d1720"/><path d="M0 482Q250 474 500 482T{W} 482" fill="none" stroke="#4fc3d9" stroke-width="2" opacity=".7"/>',
          f'<path d="M0 536H{W}" stroke="#1f3a47" stroke-width="10"/><path class="f" d="M0 536H{W}" stroke="#4fc3d9" stroke-width="2.6" stroke-dasharray="7 11" stroke-linecap="round"/>']
    for k in range(6):
        o.append(f'<g class="mv"><rect x="-6" y="-6" width="12" height="12" rx="3" fill="{CYAN}"/><animateMotion dur="15s" begin="-{k * 2.5 + 1}s" repeatCount="indefinite" path="M-10 536H{W + 10}"/></g>')
    for x, (icon, verb, rest) in zip((30, 272, 514, 756), BOXES):
        o.append(f'<rect x="{x}" y="502" width="214" height="68" rx="9" fill="#132531" stroke="#4fc3d9" stroke-width="1.8"/>'
                 f'<g transform="translate({x + 15} 517) scale(.95)" fill="none" stroke="{CYAN}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">{icon}</g>'
                 + text(x + 68, 531, verb, 17, '#e8fbff', 700) + text(x + 68, 552, rest, 14.5, '#bcd8e0'))
    o.append('</g>')
    OUT.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" font-family="system-ui, -apple-system, \'Segoe UI\', sans-serif"><title>{TITLE}</title>\n'
                   '<style>@media (prefers-reduced-motion: reduce){.mv{display:none}.f{animation:none}}.f{animation:f 1.6s linear infinite}@keyframes f{to{stroke-dashoffset:-18}}</style>\n'
                   + '\n'.join(o) + '\n</svg>\n', encoding='utf-8')


if __name__ == '__main__':
    draw()
