from django.db import migrations

# The accounts that help run the site, found once by the address each has now:
# the moderator, Jacob Olson and Joe Wyshel. After this the mark stays with the
# account whatever its email; change it in /admin/ (forum profiles).
EMAILS = ['info@minerescuecenter.com', 'jacob_olson1@outlook.com', 'jwysh359@gmail.com']


def mark(apps, schema_editor):
    User = apps.get_model('auth', 'User')
    ForumProfile = apps.get_model('forum', 'ForumProfile')
    for email in EMAILS:
        for user in User.objects.filter(email__iexact=email):
            ForumProfile.objects.update_or_create(user=user, defaults={'site_team': True})


class Migration(migrations.Migration):

    dependencies = [
        ('forum', '0007_forumprofile_site_team'),
        ('auth', '0012_alter_user_first_name_max_length'),
    ]

    operations = [
        migrations.RunPython(mark, migrations.RunPython.noop),
    ]
