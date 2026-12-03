from django.db import migrations


CONSTRAINTS = (
    (
        "audit_actor_org_fk",
        "accounts_auditevent",
        "actor_id",
        "accounts_user",
    ),
    (
        "invite_inviter_org_fk",
        "accounts_organizationinvitation",
        "invited_by_id",
        "accounts_user",
    ),
    (
        "shipment_customer_org_fk",
        "shipments_shipment",
        "customer_id",
        "accounts_user",
    ),
    (
        "shipment_origin_hub_org_fk",
        "shipments_shipment",
        "origin_hub_id",
        "tracking_hub",
    ),
    (
        "shipment_dest_hub_org_fk",
        "shipments_shipment",
        "destination_hub_id",
        "tracking_hub",
    ),
    (
        "assignment_shipment_org_fk",
        "shipments_assignment",
        "shipment_id",
        "shipments_shipment",
    ),
    (
        "assignment_agent_org_fk",
        "shipments_assignment",
        "agent_id",
        "accounts_user",
    ),
    (
        "assignment_assigner_org_fk",
        "shipments_assignment",
        "assigned_by_id",
        "accounts_user",
    ),
    (
        "idempotency_user_org_fk",
        "shipments_idempotencykey",
        "user_id",
        "accounts_user",
    ),
    (
        "outbox_shipment_org_fk",
        "shipments_outboxmessage",
        "shipment_id",
        "shipments_shipment",
    ),
    (
        "agent_profile_user_org_fk",
        "tracking_agentprofile",
        "user_id",
        "accounts_user",
    ),
    (
        "agent_profile_hub_org_fk",
        "tracking_agentprofile",
        "hub_id",
        "tracking_hub",
    ),
    (
        "location_ping_agent_org_fk",
        "tracking_locationping",
        "agent_id",
        "accounts_user",
    ),
    (
        "tracking_event_shipment_org_fk",
        "tracking_trackingevent",
        "shipment_id",
        "shipments_shipment",
    ),
    (
        "tracking_event_actor_org_fk",
        "tracking_trackingevent",
        "actor_id",
        "accounts_user",
    ),
    (
        "tracking_event_hub_org_fk",
        "tracking_trackingevent",
        "hub_id",
        "tracking_hub",
    ),
)


def add_constraints(apps, schema_editor):
    with schema_editor.connection.cursor() as cursor:
        for name, table, column, target in CONSTRAINTS:
            cursor.execute(
                f"""
                ALTER TABLE {table}
                ADD CONSTRAINT {name}
                FOREIGN KEY (organization_id, {column})
                REFERENCES {target} (organization_id, id)
                NOT VALID
                """
            )
            cursor.execute(
                f"ALTER TABLE {table} VALIDATE CONSTRAINT {name}"
            )


def remove_constraints(apps, schema_editor):
    with schema_editor.connection.cursor() as cursor:
        for name, table, _column, _target in reversed(CONSTRAINTS):
            cursor.execute(
                f"ALTER TABLE {table} DROP CONSTRAINT {name}"
            )


class Migration(migrations.Migration):

    dependencies = [
        ("accounts", "0004_alter_user_organization"),
        ("shipments", "0007_alter_assignment_organization_and_more"),
        ("tracking", "0005_alter_agentprofile_organization_and_more"),
    ]

    operations = [
        migrations.RunPython(add_constraints, remove_constraints),
    ]
