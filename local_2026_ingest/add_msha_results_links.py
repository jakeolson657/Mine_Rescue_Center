"""Attach the 2026 MSHA "Contest Results" PDFs to their calendar events.

Source: msha.gov 2026 Enforcement Mine Rescue Contest Information page,
"Contest Results" box (checked 2026-12-09). Idempotent: skips a link whose
URL is already on the event. Each event is matched by pk AND a title
fragment so it aborts rather than touching the wrong row.

Run: python manage.py shell < local_2026_ingest/add_msha_results_links.py
"""
from pages.models import CalendarEvent

BASE = "https://www.msha.gov/sites/default/files/Mine%20Rescue/"
LINKS = [
    # (event pk, title fragment, label, file)
    (23, "National Mine Rescue", "Final Results", "2026%20NMRC%20Final%20Results.pdf"),
    (14, "Post 6", "Final Results", "2026-%20Post%206%20Scores.pdf"),
    (17, "Illinois", "Final Results", "Illinois%20State%20Contest%20Final%20Results.pdf"),
    (24, "Missouri Regional Mine Rescue", "Final Results", "2026%20Misouri%20Mine%20Rescue%20Contest%20Results.pdf"),
    (19, "Surface Mine First Responder", "Final Results", "2026%20Surface%20Mine%20First%20Responder%20Results.pdf"),
    (21, "Colorado Regional", "Final Results", "2026%20CO%20Regional%20Mine%20Rescue%20Contest%20Results.pdf"),
    (13, "Southwestern Regional", "Final Results", "2026%204Southwestern%20Regional%20Contest%20Results.pdf"),
    (15, "Indiana", "Final Results", "MRAI%20Contest%20Results.pdf"),
    (16, "Rocky Mountain", "Final Results", "2026%20RMMRA%20Price%20Mine%20Rescue%20Results.pdf"),
    (18, "Safety Olympiad", "Final Results", "Western%20Mine%20Rescue-Olympiad%20Results.pdf"),
    (22, "Fallen Heroes", "Final Results", "2026%20Fallen%20Heroes%20Mine%20Rescue%20Results.pdf"),
    (20, "Harlan", "Final Results", "2026%20Harlan%20Safety%20Days%20Results_.pdf"),
]

events = {pk: CalendarEvent.objects.get(pk=pk) for pk, *_ in LINKS}
for pk, frag, _, _ in LINKS:
    e = events[pk]
    assert e.start_date.year == 2026 and frag in e.title, f"pk {pk} is {e.title!r}"

for pk, frag, label, fname in LINKS:
    e = events[pk]
    url = BASE + fname
    res = list(e.resources or [])
    if any(r.get("url") == url for r in res):
        print("skip (present):", pk, e.title)
        continue
    res.append({"label": label, "url": url})
    e.resources = res
    e.save(update_fields=["resources", "updated_at"])
    print("added:", pk, e.title)
