#!/usr/bin/env python3
"""Collects the quests of the Forge of Empires Fandom wiki (German and English edition).

Run by hand when newer data is wanted, the extension itself never loads anything from the web:
    python3 dev/quest-data.py [cache folder]

Writes
    dev/data/quests.json                   everything: titles, age, task, reward, follow-up quests, dates
    js/web/questguide/data/quests.json     only what the quest box needs

Source: https://forgeofempires.fandom.com (and /de), texts under CC BY-SA 3.0.
"""
import collections
import datetime
import json
import pathlib
import re
import sys
import time
import urllib.parse
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
API = {"de": "https://forgeofempires.fandom.com/de/api.php", "en": "https://forgeofempires.fandom.com/api.php"}
SOURCE = {"url": "https://forgeofempires.fandom.com", "license": "CC BY-SA 3.0"}

# ids as in Technologies.Eras of the extension
ERAS_DE = ["Steinzeit", "Bronzezeit", "Eisenzeit", "Frühes Mittelalter", "Hohes Mittelalter", "Spätes Mittelalter", "Kolonialzeit",
           "Industriezeitalter", "Jahrhundertwende", "Moderne", "Postmoderne", "Gegenwart", "Morgen", "Zukunft", "Arktische Zukunft",
           "Ozeanische Zukunft", "Virtuelle Zukunft", "Raumfahrt: Mars", "Raumfahrt: Asteroidengürtel", "Raumfahrt: Venus",
           "Raumfahrt: Jupitermond", "Raumfahrt: Titan", "Raumfahrt: Weltraumbasis"]
ERAS_EN = ["SA", "BA", "IA", "EMA", "HMA", "LMA", "CA", "InA", "PE", "ME", "PME", "CE", "TE", "FE", "AF", "OF", "VF", "SAM", "SAAB",
           "SAV", "SAJM", "SAT", "SASH"]
ERAS_EN_LONG = ["Stone Age", "Bronze Age", "Iron Age", "Early Middle Ages", "High Middle Ages", "Late Middle Ages", "Colonial Age",
                "Industrial Age", "Progressive Era", "Modern Era", "Postmodern Era", "Contemporary Era", "Tomorrow Era", "Future Era",
                "Arctic Future", "Oceanic Future", "Virtual Future", "Space Age Mars", "Space Age Asteroid Belt", "Space Age Venus",
                "Space Age Jupiter Moon", "Space Age Titan", "Space Age Space Hub"]
KINDS_EN = {"Side Quests": "side", "Story Quests": "story", "Bonus Quests": "bonus", "Recurring Quests": "recurring"}

# same quest in both editions without a link between the pages: matched by age, amount of diamonds and meaning
PAIRS = {
    "Das Mädchen des Narren IV": "Jester's Girl IV", "Mittelalterlicher Gütermeister": "Medieval Master of Goods", "Der Jungbrunnen": "Fountains of Youth",
    "Meister der mittelalterlichen Wissenschaft": "Master of Medieval Science", "Zurück nach Kartuga": "Return to Kartuga",
    "Der Wunsch nach Frieden": "They Want Peace", "Guerillakrieg": "Guerilla Warfare", "Dinge, die noch kommen": "Things to Come (Contemporary Era)",
    "Eine Stadt der Gegenwart": "A Contemporary City", "Wohltätige Aktionen": "Altruistic Actions", "Dekadenz-Zurschaustellung": "Display of Decadence",
    "Feste feiern, wie sie fallen": "Celebrate Good Times", "Stark gefragt": "High Demand", "Raumschiff-Flotte": "Fleet of Spaceships",
    "Verbesserung": "Upgrade", "Ryans Ziel": "Ryan's Goal", "Die nächsten bitte": "Next In Line", "Kinderleicht": "Like Taking Candy",
    'Faustkampf in "The Archives"': "Fistfight In The Archives", "Ein tolles Angebot": "Quite The Offer", "Der Dank einer Prinzessin": "A Princess' Gratitude",
    "Investitionen in die Zukunft": "Future Investments", "Mehr Investitionen in die Zukunft": "More Future Investments",
}
# series without numbers in the title
LEADS = {"Investitionen in die Zukunft": "Even More Future Investments", "Mehr Investitionen in die Zukunft": "Even More Future Investments"}


ICONS = {"ICOI": "Coins", "ISUP": "Supplies", "IMED": "Medals", "IHAP": "Happiness", "FP": "Forge Points", "BP": "Blueprint", "FPS": "Small Forge Point Package",
         "FPM": "Medium Forge Point Package", "FPL": "Large Forge Point Package"}


def ask(lang, **params):
    params.update(format="json", formatversion=2)
    request = urllib.request.Request(API[lang] + "?" + urllib.parse.urlencode(params), headers={"User-Agent": "quest-data/1.0"})
    with urllib.request.urlopen(request, timeout=60) as answer:
        data = json.load(answer)
    time.sleep(1.5)
    return data


def titles(lang, template):
    found, more = [], {}
    while True:
        data = ask(lang, action="query", list="embeddedin", eititle=template, eilimit=500, einamespace=0, **more)
        found += [page["title"] for page in data["query"]["embeddedin"]]
        if "continue" not in data:
            return found
        more = data["continue"]


def load(lang, template, cache):
    """All quest pages of one edition: { title: { text, date } }"""
    file = cache / f"quests-{lang}.json" if cache else None
    if file and file.exists():
        return json.loads(file.read_text("utf-8"))
    names, pages = titles(lang, template), {}
    for i in range(0, len(names), 50):
        data = ask(lang, action="query", prop="revisions", rvprop="timestamp|content", rvslots="main", titles="|".join(names[i:i + 50]))
        for page in data["query"]["pages"]:
            if "revisions" in page:
                revision = page["revisions"][0]
                pages[page["title"]] = {"text": revision["slots"]["main"]["content"], "date": revision["timestamp"][:10]}
    if file:
        file.write_text(json.dumps(pages, ensure_ascii=False), "utf-8")
    return pages


def fields(text, start):
    """The parameters of the quest template, nested templates and links stay whole."""
    i = text.find(start)
    if i < 0:
        return {}
    depth, parts, last, n = 0, [], i + 2, i
    while n < len(text):
        two = text[n:n + 2]
        if two in ("{{", "[["):
            depth += 1
            n += 2
            continue
        if two in ("}}", "]]"):
            depth -= 1
            if not depth:
                break
            n += 2
            continue
        if text[n] == "|" and depth == 1:
            parts.append(text[last:n])
            last = n + 1
        n += 1
    parts.append(text[last:n])
    return {key.strip(): value.strip() for key, _, value in (part.partition("=") for part in parts[1:]) if _}


def resolve_notes(value, text):
    """Hidden and random rewards are described in <ref> notes, also in reused ones."""
    def note(match):
        name = re.escape(match.group(1).strip().strip('"').strip())
        full = re.search(r"<ref\s+name\s*=\s*\"?\s*" + name + r"\s*\"?\s*>(.*?)</ref>", text, re.S | re.I)
        return f" ({full.group(1)})" if full else ""
    value = re.sub(r"<ref\s+name\s*=\s*([^>]*?)/>", note, value, flags=re.I)
    return re.sub(r"<ref[^>]*>(.*?)</ref>", r" (\1)", value, flags=re.S)


def plain(value):
    value = re.sub(r"\[\[(?:File|Datei):[^\]]*diamond[^\]]*\]\]", "Diamanten", value, flags=re.I)
    value = re.sub(r"\[\[(?:File|Datei|Category|Kategorie):[^\]]*\]\]", "", value)
    value = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", value)
    value = re.sub(r"\{\{\s*(?:HiddenReward)\s*\|", "hidden: {{", value)
    value = re.sub(r"\{\{\s*([A-Z]{2,4})\s*\}\}", lambda m: ICONS.get(m.group(1), m.group(0)), value)
    # pure icons, the word follows: {{MiBu}}, {{IPROV}}
    value = re.sub(r"\{\{\s*(?!IDIA\b|IQRA\b)(?=[A-Za-z]{2,5}\s*\}\})(?:[A-Z][a-z]{1,2}[A-Z][a-z]{0,2}|I[A-Z]{2,4})\s*\}\}", "", value)
    for _ in range(4):
        value = re.sub(r"\{\{\s*R\s*\|\s*([^{}|]*)\|\s*([^{}|]*)(?:\|[^{}]*)?\}\}", r"\2 \1", value)
        value = re.sub(r"\{\{\s*IDIA\s*\}\}", "Diamonds", value)
        value = re.sub(r"\{\{\s*(?:IQRA|Random)\s*(?:\|[^{}]*)?\}\}", "Random Reward", value)
        value = re.sub(r"\{\{([^{}|]*)(?:\|([^{}]*))?\}\}", lambda m: (m.group(2) or m.group(1)).replace("|", " "), value)
    value = re.sub(r"<br\s*/?>", " / ", value)
    value = re.sub(r"<[^>]*>|'{2,}|[{}]", "", value)
    value = re.sub(r"\s*\n\s*", " ", value)
    # icon and word name the same reward: "Diamonds 35 Diamonds", "Random Reward 1 Random Reward"
    value = re.sub(r"(Diamonds|Random Reward)\s+(\d+\s+)\1s?", r"\2\1", value, flags=re.I)
    value = re.sub(r"(Diamonds|Diamanten|Random Reward)(?:\s+(?:Diamonds?|Diamanten|Random Rewards?))+", r"\1", value, flags=re.I)
    value = re.sub(r"\s+", " ", value)
    # other names that stand there twice as icon and word
    value = re.sub(r"\b([^\W\d]{2,}(?: [^\W\d]+){0,2})\s+((?:[\d.,]+\s+)?)\1(s?)\b", r"\2\1\3", value, flags=re.I)
    return value.strip(" *,")


def task_de(text):
    match = re.search(r"==\s*Erforderlich\s*==(.*?)(?=\n==|\Z)", text, re.S) or re.search(r"\*\s*'''Aufgabe:?'''(.*?)(?=\n\*\s*'''|\n==|\Z)", text, re.S)
    return listed(plain(re.sub(r"<ref.*?(?:/>|</ref>)|\{\|.*?(?:\|\}|\Z)", "", match.group(1), flags=re.S))) if match else ""


def e_kind(english, title):
    return english.get(title, {}).get("kind")


def listed(value):
    value = re.sub(r"\s*(?:&\s*)?\*+\s*", " & ", value).strip(" &")
    return re.sub(r"\b(OR|ODER|oder|or) & ", r"\1 ", value)


def brief(reward):
    """Reward in a few words: 🎲 for a random one, 🔒 for a hidden one."""
    value = re.sub(r"(?:/\s*)?Anmerkung:[^()]*", "", listed(reward)).replace("Blueprint Blaupause", "Blaupause")
    value = re.sub(r"(?:(\d+)x?\s+)?(?:zuf.llige belohnung(?:en)?|random rewards?)\s*(?:\([^()]*(?:\([^()]*\)[^()]*)*\))?", lambda m: "🎲" * min(int(m.group(1) or 1), 4) + " ", value, flags=re.I)
    value = re.sub(r"versteckte belohnung\s*\((?:d\. ?h\.\s*)?([^()]*(?:\([^()]*\)[^()]*)*)\)", r"🔒 \1", value, flags=re.I)
    value = re.sub(r"(?:\d+\s+)?hidden:\s*", "🔒 ", value)
    return re.sub(r"\s+", " ", re.sub(r"\s*\(d\. ?h\.[^()]*\)", "", value)).strip()


def judge(reward):
    """Fixed diamonds (0 = amount unknown, None = none) and number of random rewards of a plain reward text."""
    text = re.sub(r"Anmerkung:.*", "", reward)
    fixed, dice = None, 0
    for part in re.split(r"\s&\s|(?<=\S)\s\*\s|\s/\s(?=\D)", text):
        random = re.search(r"zuf.llige\s+belohnung|random\s+reward", part, re.I)
        if random:
            count = re.search(r"(\d+)\s*(?:zuf.llige|random)", part, re.I)
            dice += int(count.group(1)) if count and int(count.group(1)) < 5 else 1
            continue
        if re.search(r"diamond|diamant", part, re.I):
            number = re.search(r"([\d.,]+)\s*(?:Diamonds\s*)?(?:diamond|diamant)", part, re.I) or re.search(r"(?:diamonds?|diamanten)\s*([\d.,]+)", part, re.I)
            base = re.search(r"Grund\w*[^\d]{0,60}([\d.,]+)\s*(?:Diamanten)?", part)
            fixed = int(re.sub(r"\D", "", (base or number).group(1)) or 0) if (base or number) else 0
    return fixed, dice


def short(title):
    return re.sub(r"\s*\([^)]*\)\s*$", "", title.replace("_", " ")).strip()


def series(title):
    """Jester's Gift II -> (Jester's Gift, 2)"""
    roman = {"I": 1, "II": 2, "III": 3, "IV": 4, "V": 5, "VI": 6, "VII": 7, "VIII": 8, "IX": 9, "X": 10}
    match = re.match(r"^(.*\S)\s+\(?([IVX]+|\d+)\)?$", title)
    if not match:
        return None
    number = roman.get(match.group(2)) or (int(match.group(2)) if match.group(2).isdigit() else None)
    return (match.group(1), number) if number else None


def collect(cache):
    de, en = load("de", "Vorlage:Infobox Quest", cache), load("en", "Template:Quest", cache)
    # notes for authors name an age as an example: "include the navbox, e.g. {{EMA Side Quests}}"
    for page in [*de.values(), *en.values()]:
        page["text"] = re.sub(r"<!--.*?-->", "", page["text"], flags=re.S)
    english = {}
    for title, page in en.items():
        f = fields(page["text"], "{{Quest")
        if not f:
            continue
        reward = " & ".join(x for x in (plain(f.get("Reward", "")), "hidden: " + plain(f["HiddenReward"]) if f.get("HiddenReward") else "") if x)
        ages = {i + 1 for i, e in enumerate(ERAS_EN) if re.search(r"\{\{" + e + r" (?:Side|Story|Bonus) ?Quests", page["text"])}
        ages |= {i + 1 for i, e in enumerate(ERAS_EN_LONG) if f"[[Category:{e} Quests" in page["text"] or f"[[Category:{e} Story" in page["text"] or f"[[Category:{e}]]" in page["text"]}
        kind = next((k for name, k in KINDS_EN.items() if name in f.get("Category", "") or f"[[Category:{name}" in page["text"]), None)
        link = re.search(r"\[\[de:([^\]]+)\]\]", page["text"])
        english[title] = {"reward": reward, "eras": ages, "kind": kind, "task": plain(f.get("Required", "")), "date": page["date"],
                          "abort": {"y": True, "n": False}.get(f.get("Abortable", "").strip().lower()[:1]), "de": link and link.group(1).replace("_", " ").strip()}
    partner = {}
    for title, quest in english.items():
        if quest["de"]:
            partner.setdefault(quest["de"], title)

    quests, used = [], set()
    missing = [(d, e) for d, e in PAIRS.items() if d not in de or e not in english]
    assert not missing, missing
    for title, page in de.items():
        text = page["text"]
        f = fields(text, "{{Infobox Quest") or fields(text, "{{infobox Quest")
        link = re.search(r"\[\[en:([^\]]+)\]\]", text)
        other = (link.group(1).replace("_", " ").strip() if link else None) or partner.get(title)
        if other not in english:
            other = partner.get(title)
        other = PAIRS.get(title, other)
        if other in used:
            other = None
        # "Schleifenquest. Kann auch in anderen Zeitaltern ..." is a side quest that comes once per age
        looped = "[[Kategorie:Schleifenquests" in text or ("Schleifenquest" in text and "wiederkehrende" in text and "Haupt-Storyline" not in text) or e_kind(english, other) == "recurring"
        kind = "recurring" if looped else "bonus" if "Bonus-Questreihe" in text else "story" if "Haupt-" in text and "[[Kategorie" in text and re.search(r"\[\[Kategorie:[^\]]*Haupt-", text) else "side" if "Allgemeine Questreihe" in text or "(Nebenquest)" in text else None
        ages = {i + 1 for i, e in enumerate(ERAS_DE) if re.search(r"\[\[Kategorie:[^\]]*\(" + re.escape(e) + r"\)", text)}
        ages = ages or {i + 1 for i, e in enumerate(ERAS_DE) if f"[[{e}" in f.get("Zeitalter", "")}
        e = english.get(other, {})
        if e:
            used.add(other)
        quests.append({"de": title, "en": other if e else None, "kind": kind or e.get("kind"), "eras": sorted(ages or e.get("eras", set())),
                       "abort": {"J": True, "N": False}.get(plain(f.get("Abbrechbar", ""))[:1].upper(), e.get("abort")),
                       "reward": {"de": plain(resolve_notes(f.get("Belohnung", ""), text)), "en": e.get("reward", "")}, "task": {"de": task_de(text), "en": e.get("task", "")},
                       "next": [n.replace("_", " ").strip() for n in re.findall(r"\[\[([^\]|#]+)", re.sub(r"<ref.*?(?:/>|</ref>)", "", f.get("Nächstes", ""), flags=re.S))],
                       "prev": [n.replace("_", " ").strip() for n in re.findall(r"\[\[([^\]|#]+)", re.sub(r"<ref.*?(?:/>|</ref>)", "", f.get("Vorheriges", ""), flags=re.S))],
                       "date": {"de": page["date"], "en": e.get("date")}})
    for title, e in english.items():
        if title not in used:
            quests.append({"de": None, "en": title, "kind": e["kind"], "eras": sorted(e["eras"]), "abort": e["abort"], "reward": {"de": "", "en": e["reward"]},
                           "task": {"de": "", "en": e["task"]}, "next": [], "prev": [], "date": {"de": None, "en": e["date"]}})

    for quest in quests:
        (fd, dd), (fe, dn) = judge(quest["reward"]["de"]), judge(quest["reward"]["en"])
        known = {"de": bool(quest["reward"]["de"].strip("? ")), "en": bool(quest["reward"]["en"])}
        newer = "en" if (quest["date"]["en"] or "") > (quest["date"]["de"] or "") else "de"
        first, second = ((fe, fd) if newer == "en" else (fd, fe))
        quest["diamonds"] = first if first else second if second is not None else first
        quest["dice"] = max(dd, dn)
        # one edition names fixed diamonds, the other one something else
        quest["conflict"] = known["de"] and known["en"] and (fd is None) != (fe is None)
        # a hidden reward nobody described is not known either
        secret = re.fullmatch(r"versteckte belohnung", quest["reward"]["de"].strip(), re.I) and not quest["reward"]["en"]
        quest["known"] = (known["de"] or known["en"]) and not secret
    return quests


def leads(quests):
    """Side quests that are followed by fixed diamonds: numbered series, else the direct follow-up of the German edition."""
    by_de = {q["de"]: q for q in quests if q["de"]}
    groups = collections.defaultdict(list)
    for q in quests:
        for lang in ("de", "en"):
            s = q[lang] and series(q[lang])
            if s:
                groups[lang, s[0]].append((s[1], q))
    # "previous quest" of one page is a follow-up of the other one
    for q in quests:
        for name in q["prev"]:
            other = by_de.get(name)
            if other and other is not q and q["de"] not in other["next"]:
                other["next"].append(q["de"])
    for q in quests:
        found = {}
        for lang in ("de", "en"):
            s = q[lang] and series(q[lang])
            for number, other in groups.get((lang, s[0]), []) if s else []:
                if q["kind"] == other["kind"] == "side" and number > s[1] and other["diamonds"] is not None and set(q["eras"]) & set(other["eras"]):
                    found[other["de"] or other["en"]] = other
        for name in q["next"]:
            other = by_de.get(name)
            if other and other is not q and other["kind"] == "side" and other["diamonds"] is not None:
                found[name] = other
        if q["de"] in LEADS:
            found[LEADS[q["de"]]] = True
        # follow-up quests: as given by the German edition, else the next number of the series
        follow = [n for n in q["next"] if n in by_de and by_de[n] is not q]
        for lang in ("de", "en"):
            s = q[lang] and series(q[lang])
            if s and not follow:
                follow = [o["de"] or o["en"] for number, o in groups.get((lang, s[0]), []) if number == s[1] + 1 and set(q["eras"]) & set(o["eras"])]
        q["follow"] = list(dict.fromkeys(follow))
        q["leads"] = sorted(found) if q["kind"] == "side" else []


def number(quests):
    """Position within the kind and age, from the links between the pages. Quests that come in every age get none."""
    by_de = {q["de"]: q for q in quests if q["de"]}
    for kind in ("side", "story", "bonus"):
        for age in range(1, len(ERAS_DE) + 1):
            group = [q for q in quests if q["kind"] == kind and q["eras"][:1] == [age] and len(q["eras"]) <= 2]
            # the pages without a link to the German edition are mostly the same quests again
            group = [q for q in group if q["de"]] or group
            names = {q["de"] or q["en"]: q for q in group}
            after = {name: [] for name in names}

            def reach(quest):
                """Next quests of this group, also behind quests of another kind."""
                found, seen, stack = [], set(), list(reversed(quest["follow"]))
                while stack:
                    name = stack.pop()
                    if name in seen:
                        continue
                    seen.add(name)
                    if name in names:
                        found.append(name)
                    elif name in by_de and by_de[name]["eras"][:1] == [age] and len(by_de[name]["eras"]) <= 2:
                        stack += reversed(by_de[name]["follow"])
                return found

            for name, quest in names.items():
                after[name] = [n for n in reach(quest) if n != name]
            before = collections.Counter(n for targets in after.values() for n in set(targets))
            todo, queue, position = dict.fromkeys(names), [], 0
            size = {}

            def chain(name, seen=()):
                """Length of the chain behind a quest: the main line starts with the longest one."""
                if name in seen:
                    return 0
                if name not in size:
                    size[name] = 1 + max((chain(n, seen + (name,)) for n in after[name]), default=0)
                return size[name]

            while todo:
                ready = [n for n in todo if not before[n]] or [min(todo, key=lambda n: before[n])]
                # stay in the line that was just followed, else take the longest one
                line = [n for n in queue if n in ready]
                name = line[0] if line else max(ready, key=chain)
                del todo[name]
                position += 1
                names[name]["number"] = position
                for target in set(after[name]):
                    before[target] -= 1
                queue = after[name] + [n for n in queue if n != name]


def main():
    cache = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
    quests = collect(cache)
    leads(quests)
    number(quests)
    quests.sort(key=lambda q: (q["eras"] or [99], q["kind"] or "", q["de"] or q["en"]))
    today = datetime.date.today().isoformat()
    full = ROOT / "dev/data/quests.json"
    full.parent.mkdir(exist_ok=True)
    full.write_text(json.dumps({"source": SOURCE, "date": today, "quests": quests}, ensure_ascii=False, indent="\t") + "\n", "utf-8")
    small = []
    for q in quests:
        o = {"t": sorted({short(x) for x in (q["de"], q["en"]) if x}), "n": q["de"] or q["en"], "k": q["kind"], "e": q["eras"], "y": max(q["date"]["de"] or "", q["date"]["en"] or "")[:4]}
        if q["diamonds"] is not None: o["d"] = q["diamonds"]
        if q["dice"]: o["r"] = q["dice"]
        if q["conflict"]: o["c"] = 1
        if q["de"]: o["g"] = 1  # has a German page
        if not q["known"]: o["u"] = 1
        if q["leads"]: o["l"] = q["leads"]
        if q["kind"] in ("side", "bonus", "story"):
            o["w"] = brief(q["reward"]["de"].strip("? ") or q["reward"]["en"])[:160]
            o["a"] = listed(q["task"]["de"] or q["task"]["en"])[:220]
            if q["follow"]: o["x"] = q["follow"]
            if q.get("number"): o["i"] = q["number"]
            if q["abort"] is False: o["s"] = 0  # cannot be skipped
        small.append(o)
    target = ROOT / "js/web/questguide/data/quests.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text('{"source":' + json.dumps(SOURCE) + ',"date":"' + today + '","quests":[\n' + ",\n".join(json.dumps(o, ensure_ascii=False, separators=(",", ":")) for o in small) + "\n]}\n", "utf-8")
    print(len(quests), "quests,", collections.Counter(q["kind"] for q in quests))


if __name__ == "__main__":
    main()
