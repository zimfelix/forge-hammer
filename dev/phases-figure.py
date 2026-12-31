#!/usr/bin/env python3
"""Draws the teaser of the README: python3 dev/phases-figure.py

A long panorama: a 2.5D road swings in waves, every text lies free in one of its bends. The size of a loop stands for
what the tricks bring: an estimate, not a measurement. Result: Stats tab of 31 December 2026.
"""
import math
from pathlib import Path

OUT = Path(__file__).parent / 'docs' / 'img' / 'phases.svg'
W, H = 1000, 498
UP, LOW, TILT, RW = 166, 316, .56, 15  # the two heights of the road, how flat a loop lies, width of the road
LIGHT, GOLD, CYAN, INK, EDGE = '#fff4dc', '#ffd66b', '#8fe3f2', '#2a1a12', '#1c0f0a'
LOOPS = [(48, UP, 17), (106, UP, 26), (176, UP, 38), (326, LOW, 25), (432, LOW, 66),
         (622, UP, 48), (712, UP, 26), (842, LOW, 17), (884, LOW, 10)]
BENDS = {2: (212, 296), 4: (488, 572), 6: (738, 812)}  # after loop n the road changes its height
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


def phase(x, y, name, lines, missing, color):
    out = [text(x, y, name, 21, '#ffe6ad', 700, True)] + [text(x, y + 21 + k * 19, s) for k, s in enumerate(lines)]
    return out + [text(x, y + 22 + len(lines) * 19, 'Missing: ' + missing, 15, color, 700)]


def draw():
    points, cuts, goal = road()
    o = [f'''<defs><linearGradient id="bg"><stop offset="0" stop-color="#1b4158"/><stop offset=".24" stop-color="#4f4650"/><stop offset=".45" stop-color="#87452f"/><stop offset=".68" stop-color="#63303a"/><stop offset="1" stop-color="#241733"/></linearGradient>
<radialGradient id="gl" gradientUnits="userSpaceOnUse" cx="432" cy="280" r="300"><stop offset="0" stop-color="#ffc766" stop-opacity=".75"/><stop offset=".3" stop-color="#ef9a45" stop-opacity=".36"/><stop offset="1" stop-color="#d9703a" stop-opacity="0"/></radialGradient>
<clipPath id="fr"><rect width="{W}" height="{H}" rx="12"/></clipPath></defs>
<g clip-path="url(#fr)"><rect width="{W}" height="{H}" fill="url(#bg)"/><rect width="{W}" height="{H}" fill="url(#gl)"/>''',
         text(30, 40, 'Playing a city builder like a hedge fund', 27, '#ffe6ad', 700, True),
         text(30, 64, 'A browser extension that shows where Forge Points (FP) pay off.'),
         f'<path d="{line(points)}" transform="translate(4 15)" fill="none" stroke="#140a08" stroke-opacity=".35" stroke-width="{RW + 2}" stroke-linejoin="round"/>']
    # the city stands behind the shrinking loops: the only thing that still grows
    for x, w, h, c in ((902, 22, 60, '#cfc3a8'), (974, 20, 74, '#cfc3a8'), (920, 25, 92, '#fff8e8'), (948, 27, 116, '#e0a63c')):
        y = LOW - 6
        o.append(f'<rect x="{x}" y="{y - h}" width="{w}" height="{h}" fill="{c}" stroke="{INK}" stroke-width="2"/>'
                 + ''.join(f'<path d="M{x + 5} {y - h + z}H{x + w - 4}" stroke="{INK}" stroke-width="2.8" stroke-dasharray="3.4 3.4"/>' for z in range(11, h - 16, 11)))
    ends = [0] + sorted(cuts + [goal]) + [len(points) - 1]
    for a, b in zip(ends, ends[1:]):
        o.append(slab(points[max(0, a - 1):b + 1], *(('#f0b23e', '#8f5215', '#fff6d6') if b <= goal else ('#a08c78', '#574637', '#e9dcc8'))))
    o += [motif(2, HOUSE, .72, 7, 13), motif(4, ARC, .8, 15, 32), motif(5, PARTNERS, .68, 9, 24)]
    o.append(f'<path id="r" d="{line(points)}" fill="none"/>')
    for k in range(7):
        o.append(f'<g class="mv"><ellipse cy="2.5" rx="6.8" ry="5" fill="#8c5514"/><ellipse rx="6.8" ry="5" fill="#ffe08a" stroke="#8c5514" stroke-width="1.3"/>'
                 f'<animateMotion dur="42s" begin="-{k * 6 + 2}s" repeatCount="indefinite"><mpath href="#r"/></animateMotion></g>')
    o += phase(30, 222, 'I · Snipe', ['Snipe, profit, repeat'], 'FP', '#9fd0ff')
    o += phase(296, 118, 'II · Arc', ['Every FP into the Arc'], 'Arc blueprints', '#ffdcb0')
    o += phase(582, 222, 'III · Gold', ['Kick out snipers,', 'join gold boost chains'], 'gold blueprints', '#ffdf70')
    o += phase(808, 118, 'IV · City', ['Beats every trick'], 'a goal', '#d8c4f2')
    o += [text(300, 357, 'Arc 100 after about 2 weeks', 18, GOLD, 700, True), text(300, 377, '502,426 FP spent, +318,900 FP profit', 14.5)]
    # below the ground: what the extension does, data packets run through the four boxes
    o += [f'<path d="M0 392Q250 384 500 392T{W} 392V{H}H0Z" fill="#0d1720"/><path d="M0 392Q250 384 500 392T{W} 392" fill="none" stroke="#4fc3d9" stroke-width="2" opacity=".7"/>',
          f'<path d="M0 446H{W}" stroke="#1f3a47" stroke-width="10"/><path class="f" d="M0 446H{W}" stroke="#4fc3d9" stroke-width="2.6" stroke-dasharray="7 11" stroke-linecap="round"/>']
    for k in range(6):
        o.append(f'<g class="mv"><rect x="-6" y="-6" width="12" height="12" rx="3" fill="{CYAN}"/><animateMotion dur="15s" begin="-{k * 2.5 + 1}s" repeatCount="indefinite" path="M-10 446H{W + 10}"/></g>')
    for x, (icon, verb, rest) in zip((30, 272, 514, 756), BOXES):
        o.append(f'<rect x="{x}" y="412" width="214" height="68" rx="9" fill="#132531" stroke="#4fc3d9" stroke-width="1.8"/>'
                 f'<g transform="translate({x + 15} 427) scale(.95)" fill="none" stroke="{CYAN}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">{icon}</g>'
                 + text(x + 68, 441, verb, 17, '#e8fbff', 700) + text(x + 68, 462, rest, 14.5, '#bcd8e0'))
    o.append('</g>')
    OUT.write_text(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" font-family="system-ui, -apple-system, \'Segoe UI\', sans-serif"><title>{TITLE}</title>\n'
                   '<style>@media (prefers-reduced-motion: reduce){.mv{display:none}.f{animation:none}}.f{animation:f 1.6s linear infinite}@keyframes f{to{stroke-dashoffset:-18}}</style>\n'
                   + '\n'.join(o) + '\n</svg>\n', encoding='utf-8')


if __name__ == '__main__':
    draw()
