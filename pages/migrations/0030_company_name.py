"""Record which company can open each company contest today. Several have
changed hands since the contest, so the contest's own name isn't enough.

Rows are matched by pk AND name, like 0029.
"""
from django.db import migrations, models

NAMES = [
    (409, 'ACNR Company Mine Rescue Contest', 'ACNR and Foresight Energy'),
    (425, 'ACNR Company Mine Rescue Contest', 'ACNR and Foresight Energy'),
    (443, 'Alliance Coal Mine Rescue Contest', 'Alliance Coal'),
    (108, 'Alliance Coal Mine Rescue Contest', 'Alliance Coal'),
    (340, 'Metinvest Intra-Company Mine Rescue Contest', 'United Coal and Metinvest'),
    (327, 'Metinvest/United Coal Company Intracompany Mine Rescue Contest', 'United Coal and Metinvest'),
    (283, 'Metinvest Intra Company Contest', 'United Coal and Metinvest'),
    (166, 'Walter Energy Mine Rescue Contest', 'Warrior Met Coal'),
    (141, 'Walter Energy Mine Rescue Contest', 'Warrior Met Coal'),
    (80, 'Jim Walter Resources', 'Warrior Met Coal'),
    (85, 'Knight Hawk Coal Company Contest', 'Knight Hawk Coal'),
    (451, 'Dugout Canyon Mine Rescue Contest', 'Wolverine Fuels'),
]


def fill(apps, schema_editor):
    Competition = apps.get_model('pages', 'Competition')
    for pk, name, company in NAMES:
        Competition.objects.filter(pk=pk, name=name, company_only=True).update(company_name=company)


class Migration(migrations.Migration):

    dependencies = [
        ('pages', '0029_mark_company_contests'),
    ]

    operations = [
        migrations.AddField(
            model_name='competition',
            name='company_name',
            field=models.CharField(blank=True, help_text="Who can open the files today, shown next to the contest, e.g. Warrior Met Coal for a Walter Energy contest. Keep it in step with the company domains below.", max_length=120),
        ),
        migrations.RunPython(fill, migrations.RunPython.noop),
    ]
