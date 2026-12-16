"""Check actual Chromium PDF glyphs and cut/fold geometry, not HTML screenshots.

Run via NERIVA_VERIFY_PRINT_PDF=1 in the A4 word-card Playwright test. Uses the
local pdfplumber package; the default Playwright suite requires no Python.
"""
import json
import sys
import unicodedata
from pathlib import Path

import pdfplumber


def compact(text):
    return "".join(unicodedata.normalize("NFC", text).split())


def extents(char):
    return char["x0"], char["top"], char["x1"], char["bottom"]


def assert_inside(char, x0, y0, x1, y1, message, pad=0):
    left, top, right, bottom = extents(char)
    assert (
        x0 + pad <= left <= right <= x1 - pad
        and y0 + pad <= top <= bottom <= y1 - pad
    ), f"{message}: {char.get('text', 'image')!r} at {extents(char)}"


def check(pdf_path, details):
    expected, geometry = details["expected"], details["geometry"]
    with pdfplumber.open(pdf_path) as pdf:
        assert len(pdf.pages) == len(expected) == len(geometry)
        for number, (page, words, cards) in enumerate(zip(pdf.pages, expected, geometry), 1):
            label = f"{pdf_path.name}, page {number}"
            assert abs(page.width - 595.28) < 1 and abs(page.height - 841.89) < 1, label
            assert len(cards) == len(words), label
            assert page.images, f"{label}: no printed logo"
            # The 8 mm (22.68 pt) floor is a digital guard, not a printer specification.
            for item in page.images + page.chars:
                assert_inside(item, 22.68, 22.68, page.width - 22.68, page.height - 22.68, label)
            panels = [[[], []] for _ in cards]
            heading = []
            for char in page.chars:
                if not char["text"].strip():
                    continue
                left, top, right, bottom = extents(char)
                center_x, center_y = (left + right) / 2, (top + bottom) / 2
                for i, card in enumerate(cards):
                    x, y, w, h = (card[key] for key in ("x", "y", "width", "height"))
                    if not (x <= center_x <= x + w and y <= center_y <= y + h):
                        continue
                    split = x + w / 2
                    is_fold = details["layout"] == "fold"
                    side = int(is_fold and center_x >= split)
                    panel_left = split if side else x
                    panel_right = split if is_fold and not side else x + w
                    assert_inside(char, panel_left, y, panel_right, y + h, label, pad=2)
                    panels[i][side].append(char["text"])
                    break
                else:
                    assert bottom < cards[0]["y"], f"{label}: unexpected glyph {char['text']!r} outside a card"
                    heading.append(char["text"])
            assert compact(details["title"] + "·" + str(number)) == compact("".join(heading)), label
            for i, (card, word, (left, right)) in enumerate(zip(cards, words, panels)):
                term = compact(word["word"])
                answer = compact(word["translation"] + word.get("example", ""))
                assert compact("".join(left)) == (term if details["layout"] == "fold" else term + answer), (label, i, "word")
                assert compact("".join(right)) == (answer if details["layout"] == "fold" else ""), (label, i, "answer")
                x, y, w, h = (card[key] for key in ("x", "y", "width", "height"))
                # CSS borders can appear as adjacent filled paths in the PDF.
                assert any(
                    abs(edge["top"] - y) < 2 and edge["x0"] < x + 2 and edge["x1"] > x + w - 2
                    for edge in page.horizontal_edges
                ), (label, i, "top cut edge")
                assert any(
                    abs(edge["top"] - (y + h)) < 2 and edge["x0"] < x + 2 and edge["x1"] > x + w - 2
                    for edge in page.horizontal_edges
                ), (label, i, "bottom cut edge")
                for border in (x, x + w):
                    assert any(
                        abs(edge["x0"] - border) < 2 and edge["top"] < y + 2 and edge["bottom"] > y + h - 2
                        for edge in page.vertical_edges
                    ), (label, i, "side cut edge")
                crease = x + w / 2
                dashes = [
                    edge for edge in page.vertical_edges
                    if abs(edge["x0"] - crease) < 2 and y - 2 < edge["top"] < edge["bottom"] < y + h + 2
                ]
                assert (len(dashes) >= 2) if details["layout"] == "fold" else not dashes, (label, i, "fold edge")
    print(f"PDF OK: {pdf_path.name}, {len(expected)} A4 page(s), {sum(map(len, expected))} card(s)")


if __name__ == "__main__":
    check(Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text(encoding="utf-8")))
