#!/usr/bin/env python3
"""Build data/papers.json (and copy PDFs) for the Web3 punishment survey site.

Sources
  * survey repo   SurveyPapers.md (the 145 papers) and PAPER_INDEXES.md (type, domain, mechanism, tags)
  * Zotero        title, authors, year, venue, DOI, abstract, tags and PDF attachments
  * bib files     BibTeX entries (so cite keys match the paper)
  * paper .tex    lens ticks (TS, TF, EV, EmpV) of the 32 in-depth studies and the 16 enforceability studies

Usage
  python3 scripts/build_data.py --survey PATH_TO_PunishmentPolicySurvey_clone \
      --zotero ~/Zotero --bib bib1.bib bib2.bib --paper-tex MainPaper_changes_preview.tex
"""
import argparse, collections, json, os, re, shutil, sqlite3, sys, tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


# ----------------------------------------------------------------------------- helpers
import unicodedata


def norm(s):
    s = unicodedata.normalize("NFKD", s or "")
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", s.lower())


def read(p):
    return Path(p).expanduser().read_text(encoding="utf-8", errors="replace")


def brace_value(text, start):
    """Return text of the {...} group that starts at text[start] == '{'."""
    depth, i = 0, start
    while i < len(text):
        c = text[i]
        if c == "{":
            depth += 1
        elif c == "}":
            depth -= 1
            if depth == 0:
                return text[start + 1 : i], i + 1
        i += 1
    return text[start + 1 :], len(text)


def parse_bib(text):
    entries = []
    for m in re.finditer(r"^@(\w+)\s*\{\s*([^,\s]+)\s*,", text, re.M):
        etype, key = m.group(1), m.group(2)
        body_start = text.index("{", m.start())
        body, end = brace_value(text, body_start)
        fields = {}
        for fm in re.finditer(r"(\w+)\s*=\s*", body):
            name = fm.group(1).lower()
            j = fm.end()
            if j < len(body) and body[j] == "{":
                val, _ = brace_value(body, j)
            elif j < len(body) and body[j] == '"':
                k = body.find('"', j + 1)
                val = body[j + 1 : k]
            else:
                mm = re.match(r"[^,\n]+", body[j:])
                val = mm.group(0) if mm else ""
            fields.setdefault(name, val.strip())
        entries.append(dict(type=etype, key=key, fields=fields, raw=text[m.start() : end].strip()))
    return entries


def strip_tex(s):
    s = re.sub(r"\\[`'^\"~=.]\s*\{?\\?(\w)\}?", r"\1", s or "")
    s = re.sub(r"\\(?:textit|textbf|emph|texttt)\{([^{}]*)\}", r"\1", s or "")
    s = s.replace("{", "").replace("}", "").replace("\\&", "&").replace("\\_", "_").replace("~", " ")
    s = re.sub(r"\\[a-zA-Z]+\s*", "", s)
    return re.sub(r"\s+", " ", s).strip()


# ----------------------------------------------------------------------------- Zotero
def load_zotero(zdir, tmp):
    src = Path(zdir).expanduser() / "zotero.sqlite"
    dst = Path(tmp) / "zotero.sqlite"
    shutil.copy(src, dst)  # Zotero locks the live file
    db = sqlite3.connect(dst)
    db.row_factory = sqlite3.Row
    q = lambda s, *a: db.execute(s, a).fetchall()
    types = {r["itemTypeID"]: r["typeName"] for r in q("select * from itemTypes")}
    fields = {r["fieldID"]: r["fieldName"] for r in q("select * from fields")}
    deleted = {r["itemID"] for r in q("select itemID from deletedItems")}
    items = {}
    for r in q("select itemID,key,libraryID,itemTypeID from items"):
        if r["itemID"] in deleted:
            continue
        items[r["itemID"]] = dict(id=r["itemID"], key=r["key"], lib=r["libraryID"], type=types[r["itemTypeID"]], f={}, tags=[], authors=[], pdfs=[])
    for r in q("select itemID,fieldID,value from itemData join itemDataValues using(valueID)"):
        if r["itemID"] in items:
            items[r["itemID"]]["f"][fields[r["fieldID"]]] = r["value"]
    for r in q(
        "select itemID,firstName,lastName,fieldMode from itemCreators join creators using(creatorID) order by orderIndex"
    ):
        if r["itemID"] in items:
            name = r["lastName"] if r["fieldMode"] == 1 else f"{r['firstName'] or ''} {r['lastName'] or ''}".strip()
            items[r["itemID"]]["authors"].append(name)
    for r in q("select itemID,name from itemTags join tags using(tagID)"):
        if r["itemID"] in items:
            items[r["itemID"]]["tags"].append(r["name"])
    for r in q("select itemID,parentItemID,contentType,path from itemAttachments where contentType='application/pdf'"):
        if r["itemID"] in items and r["parentItemID"] in items and (r["path"] or "").startswith("storage:"):
            att = items[r["itemID"]]
            items[r["parentItemID"]]["pdfs"].append(
                dict(storage=att["key"], file=r["path"][len("storage:") :], lib=att["lib"])
            )
    regular = [i for i in items.values() if i["type"] not in ("attachment", "note", "annotation")]
    return regular


def doi_of(text):
    m = re.search(r"10\.\d{4,9}/[^\s|]+", text or "")
    return m.group(0).lower().rstrip(".,);") if m else ""


class Matcher:
    def __init__(self, items):
        self.items = items
        self.by_doi = collections.defaultdict(list)
        self.by_title = []
        for it in items:
            d = doi_of((it["f"].get("DOI") or "") + " " + (it["f"].get("url") or ""))
            if d:
                self.by_doi[d].append(it)
            t = norm(it["f"].get("title"))
            if len(t) > 12:
                self.by_title.append((t, it))
        self.by_title.sort(key=lambda x: -len(x[0]))

    @staticmethod
    def rank(it):  # prefer the personal library and items that carry a PDF
        return (it["lib"] != 1, not it["pdfs"], -len(it["tags"]))

    ALIASES = {"Crime and Punishment: An Economic Approach": "Essays in the economics of crime and punishment"}

    def find(self, text):
        for needle, zt in self.ALIASES.items():
            if needle.lower() in (text or "").lower():
                for t, it in self.by_title:
                    if t == norm(zt):
                        return it
        d = doi_of(text)
        cands = list(self.by_doi.get(d, [])) if d else []
        if not cands:
            nt = norm(text)
            for t, it in self.by_title:
                if t in nt:
                    cands.append(it)
                    break
            if cands:  # include duplicates of the same title in other libraries
                t0 = norm(cands[0]["f"].get("title"))
                cands = [it for t, it in self.by_title if t == t0]
        return sorted(cands, key=self.rank)[0] if cands else None


# ----------------------------------------------------------------------------- repo docs
def parse_survey_papers(text):
    return [(int(n), t.strip()) for n, t in re.findall(r"^\[(\d+)\]\s+(.*)$", text, re.M)]


def parse_indexes(text):
    rows = []
    section = ""
    for line in text.splitlines():
        if line.startswith("#"):
            low = line.lower()
            if "social" in low:
                section = "Social"
            elif "monetary" in low:
                section = "Monetary"
            elif "hybrid" in low:
                section = "Hybrid"
            elif "legal" in low:
                section = "Legal / other"
            elif "background" in low:
                section = "Background"
            continue
        if not line.startswith("| ["):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        if len(cells) < 4:
            continue
        rows.append(
            dict(
                cite=re.sub(r"^\[\d+\]\s*", "", cells[0]),
                section=section,
                type=cells[1],
                domain=cells[2],
                mechanism=cells[3],
                tags=cells[4] if len(cells) > 4 else "",
            )
        )
    return rows


MECH_RULES = [
    ("Warning", ["warn"]),
    ("Reputation loss", ["reput"]),
    ("Ban / removal", ["ban", "remov", "exclu", "deletion"]),
    ("Blacklist", ["blacklist", "blocklist"]),
    ("Slashing", ["slash"]),
    ("Freeze", ["freez"]),
    ("Forfeiture", ["forfeit", "forfiet", "deposit loss", "confisc"]),
    ("Financial penalty", ["financial", "finiancial", "finalcial", "fine", "fee", "fund", "costs"]),
    ("Legal action", ["legal", "law", "criminal", "regulat"]),
]


def mechanisms(raw, extra=""):
    s = (raw or "").lower()
    out = []
    for name, kws in MECH_RULES:
        if any(k in s for k in kws):
            out.append(name)
    return out


DOMAIN_RULES = [
    ("Consensus", ["consensus", "pos", "pow", "validator", "mining", "block", "proof", "permissionless", "staking", "restaking", "ledger"]),
    ("DAO governance", ["dao", "governance", "voting", "community", "trust system", "reputation system", "social media", "metaverse"]),
    ("Marketplace", ["market", "nft", "defi", "auction", "supply", "trading", "exchange", "stablecoin", "copyright", "e-commerce", "crypto-asset", "oracle", "decentralized finance", "game"]),
]


def domains(raw, ztags):
    out = []
    low = (raw or "").lower()
    for name, kws in DOMAIN_RULES:
        if any(re.search(r"\b" + re.escape(k), low) for k in kws):
            out.append(name)
    tagset = {t.lower() for t in ztags}
    if "consensus" in tagset and "Consensus" not in out:
        out.append("Consensus")
    if "dao" in tagset and "DAO governance" not in out:
        out.append("DAO governance")
    if "marketplace" in tagset and "Marketplace" not in out:
        out.append("Marketplace")
    if not out and re.search(r"legal|law|regulat|criminol|forensic|compliance|aml", low):
        out.append("Legal & theory")
    return out or ["General / other"]


# ----------------------------------------------------------------------------- lens tables from the paper
def unwrap_as(s):
    for _ in range(4):
        s = re.sub(r"\\as\{((?:[^{}]|\{[^{}]*\})*)\}", r"\1", s)
    return s


def parse_lens_tables(tex):
    lines = [l for l in tex.splitlines() if not l.lstrip().startswith("%")]
    body = "\n".join(lines)
    deep, recent = {}, {}
    for env in re.findall(r"\\begin\{table\*\}.*?\\end\{table\*\}", body, re.S):
        if "TS" not in env or "EmpV" not in env:
            continue
        for row in re.findall(r"^((?:\\as\{)?\\cite\{[^}]+\}.*?)\\\\\s*$", env, re.M):
            row = unwrap_as(row)
            cells = [c.strip() for c in row.split(" & ")]
            if len(cells) < 10:
                continue
            key = re.search(r"\\cite\{([^}]+)\}", cells[0]).group(1).strip()
            ticks = [("checkmark" in c) for c in cells[-4:]]
            deep[key] = dict(
                scenario=strip_tex(cells[1]).replace("Market supervision", "Market supervision"),
                penalty_type=strip_tex(cells[2]),
                enforced=strip_tex(cells[3]),
                contribution=strip_tex(cells[4]),
                limitation=strip_tex(cells[5]),
                lens=dict(TS=ticks[0], TF=ticks[1], EV=ticks[2], EmpV=ticks[3]),
            )
    m = re.search(r"\\label\{tab:recent-enforcement\}.*?\\end\{tabularx\}", body, re.S)
    if m:
        for row in re.findall(r"^((?:\\as\{)?\\cite\{[^}]+\}.*?)\\\\\s*$", m.group(0), re.M):
            row = unwrap_as(row)
            cells = [c.strip() for c in row.split(" & ")]
            if len(cells) < 7:
                continue
            key = re.search(r"\\cite\{([^}]+)\}", cells[0]).group(1).strip()
            ticks = [("checkmark" in c) for c in cells[-4:]]
            finding = strip_tex(cells[1])
            recent[key] = dict(
                finding=finding,
                stage=[s.strip() for s in strip_tex(cells[2]).split(",") if s.strip()],
                lens=dict(TS=ticks[0], TF=ticks[1], EV=ticks[2], EmpV=ticks[3]),
            )
    return deep, recent


# ----------------------------------------------------------------------------- main
def make_bibtex(it, key):
    f = it["f"]
    typ = {"journalArticle": "article", "conferencePaper": "inproceedings", "book": "book", "bookSection": "incollection", "thesis": "phdthesis", "report": "techreport"}.get(it["type"], "misc")
    venue_field = "journal" if typ == "article" else ("booktitle" if typ in ("inproceedings", "incollection") else "howpublished")
    venue = f.get("publicationTitle") or f.get("proceedingsTitle") or f.get("bookTitle") or f.get("repository") or f.get("publisher") or ""
    parts = [f"  title={{{f.get('title','')}}}", f"  author={{{' and '.join(it['authors'])}}}"]
    if venue:
        parts.append(f"  {venue_field}={{{venue}}}")
    yr = re.search(r"\d{4}", f.get("date", "") or "")
    if yr:
        parts.append(f"  year={{{yr.group(0)}}}")
    for z, b in (("volume", "volume"), ("issue", "number"), ("pages", "pages"), ("DOI", "doi"), ("url", "url")):
        if f.get(z):
            parts.append(f"  {b}={{{f[z]}}}")
    return f"@{typ}{{{key},\n" + ",\n".join(parts) + "\n}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--survey", required=True)
    ap.add_argument("--zotero", default="~/Zotero")
    ap.add_argument("--bib", nargs="+", required=True)
    ap.add_argument("--paper-tex")
    ap.add_argument("--no-pdfs", action="store_true")
    a = ap.parse_args()

    survey = Path(a.survey).expanduser()
    refs = parse_survey_papers(read(survey / "SurveyPapers.md"))
    idx_rows = parse_indexes(read(survey / "PAPER_INDEXES.md"))

    tmp = tempfile.mkdtemp()
    zitems = load_zotero(a.zotero, tmp)
    matcher = Matcher(zitems)

    bibs = []
    for b in a.bib:
        bibs += parse_bib(read(b))
    bib_titles = []
    for e in bibs:
        t = norm(strip_tex(e["fields"].get("title", "")))
        if len(t) > 12:
            bib_titles.append((t, e))

    def find_bib(title):
        t = norm(title)
        for bt, e in bib_titles:
            if bt == t:
                return e
        for bt, e in bib_titles:  # subtitle or accent differences
            n = min(len(bt), len(t))
            if n >= 18 and (bt.startswith(t[:n]) or t.startswith(bt[:n])) and abs(len(bt) - len(t)) < 90:
                return e
        return None

    overrides = {}
    ov = ROOT / "data" / "overrides.json"
    if ov.exists():
        overrides = json.loads(ov.read_text(encoding="utf-8"))

    deep, recent = ({}, {})
    if a.paper_tex:
        deep, recent = parse_lens_tables(read(a.paper_tex))

    # index rows -> zotero item id
    idx_by_item = {}
    unmatched_idx = []
    for r in idx_rows:
        it = matcher.find(r["cite"])
        if it is None:
            unmatched_idx.append(r["cite"][:90])
            continue
        idx_by_item.setdefault(it["id"], r)

    papers, problems = [], []
    pdf_dir = ROOT / "pdfs"
    zstorage = Path(a.zotero).expanduser() / "storage"
    used_keys = set()
    for n, text in refs:
        it = matcher.find(text)
        if it is None:
            problems.append(f"no Zotero match for [{n}] {text[:80]}")
            continue
        f = it["f"]
        title = re.sub(r"^\(\d{4}-\w+\)\s*", "", strip_tex(f.get("title", "")).strip())
        o = overrides.get(str(n), {})
        title = o.get("title", title)
        bib = find_bib(title)
        if o.get("key"):
            bib = next((e for e in bibs if e["key"] == o["key"]), bib)
        key = bib["key"] if bib else o.get("key")
        if not key:
            first = re.sub(r"[^a-z]", "", (it["authors"][0].split()[-1] if it["authors"] else "anon").lower())
            word = next((w for w in re.findall(r"[a-z]{4,}", title.lower()) if w not in {"with", "from", "that", "using", "towards", "blockchain"}), "paper")
            yr0 = re.search(r"\d{4}", f.get("date", "") or "")
            key = f"{first}{yr0.group(0) if yr0 else ''}{word}"
        while key in used_keys:
            key += "b"
        used_keys.add(key)
        yr = re.search(r"\d{4}", f.get("date", "") or "")
        year = int(yr.group(0)) if yr else None
        if year is None and bib and re.search(r"\d{4}", bib["fields"].get("year", "")):
            year = int(re.search(r"\d{4}", bib["fields"]["year"]).group(0))
        if year is None:
            ym = re.search(r"\b(?:19|20)\d{2}\b", text)
            year = int(ym.group(0)) if ym else None
        venue = f.get("publicationTitle") or f.get("proceedingsTitle") or f.get("bookTitle") or f.get("repository") or f.get("publisher") or f.get("university") or ""
        doi = f.get("DOI") or doi_of(text) or ""
        url = f.get("url") or ""
        if not url and doi:
            url = "https://doi.org/" + doi
        if not url:
            mm = re.search(r"https?://\S+", text)
            url = mm.group(0).rstrip(".") if mm else ""
        year = o.get("year", year)
        venue = o.get("venue", venue)
        doi = o.get("doi", doi)
        url = o.get("url", url)
        idx = idx_by_item.get(it["id"])
        ztags = it["tags"]
        ptype_label = (idx or {}).get("section", "")
        if not ptype_label:
            for t, lab in (("SP", "Social"), ("MP", "Monetary"), ("HP", "Hybrid")):
                if t in ztags:
                    ptype_label = lab
                    break
        ptype_label = ptype_label or "Unclassified"
        mech_raw = (idx or {}).get("mechanism", "")
        mechs = mechanisms(mech_raw if mech_raw != "-" else "")
        if not mechs:
            mechs = mechanisms(" ".join(t for t in ztags if re.match(r"(SP|MP|HP)-", t)))
        dom = domains((idx or {}).get("domain", ""), ztags)
        extra_tags = [t.strip() for t in re.split(r",\s*", (idx or {}).get("tags", "")) if t.strip() and t.strip() != "-"]
        pdf_rel = ""
        if not a.no_pdfs and it["pdfs"]:
            pdfs = sorted(it["pdfs"], key=lambda p: (p["lib"] != 1,))
            srcp = zstorage / pdfs[0]["storage"] / pdfs[0]["file"]
            if srcp.exists():
                pdf_dir.mkdir(exist_ok=True)
                dst = pdf_dir / f"{key}.pdf"
                if not dst.exists() or dst.stat().st_size != srcp.stat().st_size:
                    shutil.copy2(srcp, dst)
                pdf_rel = f"pdfs/{key}.pdf"
        d = deep.get(key) or deep.get(next((k for k in deep if k == key), ""), None)
        rc = recent.get(key)
        authors = it["authors"]
        paper = dict(
            n=n,
            key=key,
            title=title,
            authors=authors,
            year=year,
            venue=strip_tex(venue),
            doi=doi,
            url=url,
            abstract=re.sub(r"\s+", " ", f.get("abstractNote", "") or "").strip(),
            type=ptype_label,
            mechanisms=mechs,
            domains=dom,
            tags=extra_tags,
            pdf=pdf_rel,
            bibtex=bib["raw"] if bib else make_bibtex(it, key),
            bib_source="paper" if bib else "generated",
            depth=bool(d),
            recent=bool(rc),
        )
        if d:
            paper["analysis"] = d
        if rc:
            paper["enforceability"] = rc
        papers.append(paper)

    papers.sort(key=lambda p: p["n"])
    missing_deep = [k for k in deep if k not in used_keys]
    missing_recent = [k for k in recent if k not in used_keys]

    types = collections.Counter(p["type"] for p in papers)
    meta = dict(
        title="Deterring Dishonesty in Web3",
        subtitle="A systematic review of punishment mechanisms and their enforceability",
        counts=dict(collected=290, selected=145, analysed=len(deep), listed=len(papers)),
        types=dict(types),
        repo="https://github.com/BatchTransfer/PunishmentPolicySurvey",
        generated=__import__("datetime").date.today().isoformat(),
    )
    out = dict(meta=meta, papers=papers)
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data" / "papers.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

    (ROOT / "data" / "papers.js").write_text(
        "window.SURVEY_DATA = " + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8"
    )

    # bibtex export of everything
    (ROOT / "data" / "papers.bib").write_text("\n\n".join(p["bibtex"] for p in papers), encoding="utf-8")

    print(f"papers {len(papers)}  with pdf {sum(1 for p in papers if p['pdf'])}  with abstract {sum(1 for p in papers if p['abstract'])}")
    print("types", dict(types))
    print("depth rows parsed", len(deep), "recent rows parsed", len(recent), "flagged depth", sum(p['depth'] for p in papers), "flagged recent", sum(p['recent'] for p in papers))
    print("bib from paper", sum(p['bib_source'] == 'paper' for p in papers), "generated", sum(p['bib_source'] == 'generated' for p in papers))
    print("unmatched index rows", len(unmatched_idx), unmatched_idx[:5])
    print("deep keys not on list", missing_deep)
    print("recent keys not on list", missing_recent)
    print("problems", problems)
    print("no type", [p["n"] for p in papers if p["type"] == "Unclassified"])
    print("domains", dict(collections.Counter(d for p in papers for d in p["domains"])))
    print("no year", [p["n"] for p in papers if not p["year"]])


if __name__ == "__main__":
    main()
