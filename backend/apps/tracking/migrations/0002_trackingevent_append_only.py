from django.db import migrations


class Migration(migrations.Migration):
    dependencies = [
        ("tracking", "0001_initial"),
    ]

    operations = [
        migrations.RunSQL(
            sql="""
            CREATE FUNCTION prevent_tracking_event_mutation()
            RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'tracking events are append-only';
            END;
            $$ LANGUAGE plpgsql;

            CREATE TRIGGER tracking_event_append_only
            BEFORE UPDATE OR DELETE ON tracking_trackingevent
            FOR EACH ROW EXECUTE FUNCTION prevent_tracking_event_mutation();
            """,
            reverse_sql="""
            DROP TRIGGER IF EXISTS tracking_event_append_only
                ON tracking_trackingevent;
            DROP FUNCTION IF EXISTS prevent_tracking_event_mutation();
            """,
        ),
    ]
