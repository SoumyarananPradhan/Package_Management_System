from django.db import migrations
from django.db.models import Q


NEW_ROLES = {"ADMIN", "HUB_MANAGER", "COUNTER_STAFF", "FINANCE"}


def snapshot_roles_and_assign_branches(apps, schema_editor):
    database = schema_editor.connection.alias
    User = apps.get_model("accounts", "User")
    Snapshot = apps.get_model("accounts", "RoleMigrationSnapshot")
    AgentProfile = apps.get_model("tracking", "AgentProfile")
    CompanySettings = apps.get_model("accounts", "CompanySettings")

    agent_users = User.objects.using(database).filter(role="AGENT")
    profiled_agent_ids = AgentProfile.objects.using(database).values("user_id")
    if agent_users.exclude(pk__in=profiled_agent_ids).exists():
        raise RuntimeError(
            "Every existing AGENT needs an AgentProfile hub before migration; "
            "assign missing agents explicitly and retry."
        )

    snapshots = []
    for user in User.objects.using(database).all().iterator():
        legacy_branch_id = None
        if user.role == "AGENT":
            legacy_branch_id = (
                AgentProfile.objects.using(database)
                .filter(user_id=user.pk)
                .values_list("hub_id", flat=True)
                .first()
            )
        snapshots.append(
            Snapshot(
                user_id=user.pk,
                legacy_role=user.role,
                legacy_branch_id=legacy_branch_id,
            )
        )
    Snapshot.objects.using(database).bulk_create(snapshots)

    for snapshot in Snapshot.objects.using(database).iterator():
        user = User.objects.using(database).get(pk=snapshot.user_id)
        if snapshot.legacy_role == "OWNER":
            user.role = "ADMIN"
            user.save(update_fields=["role"])
        if snapshot.legacy_role == "AGENT" and snapshot.legacy_branch_id:
            user.branch_id = snapshot.legacy_branch_id
            user.save(update_fields=["branch"])

    CompanySettings.objects.using(database).get_or_create(pk=1)


def restore_legacy_roles_and_branches(apps, schema_editor):
    database = schema_editor.connection.alias
    User = apps.get_model("accounts", "User")
    Snapshot = apps.get_model("accounts", "RoleMigrationSnapshot")

    if User.objects.using(database).filter(organization_id__isnull=True).exists():
        raise RuntimeError(
            "Cannot downgrade single-company users without legacy organizations; "
            "map them explicitly or restore the pre-migration database."
        )

    unsnapshotted_new_users = User.objects.using(database).filter(
        Q(role__in=NEW_ROLES) | Q(branch_id__isnull=False),
    ).exclude(
        pk__in=Snapshot.objects.using(database).values("user_id"),
    )
    if unsnapshotted_new_users.exists():
        raise RuntimeError(
            "Cannot downgrade users with new roles and no legacy snapshot; "
            "map them explicitly or restore the pre-migration database."
        )

    for snapshot in Snapshot.objects.using(database).iterator():
        User.objects.using(database).filter(pk=snapshot.user_id).update(
            role=snapshot.legacy_role,
            branch_id=snapshot.legacy_branch_id,
        )


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0006_user_branch_alter_user_organization_alter_user_role_and_more"),
        ("tracking", "0006_hub_address_hub_branch_type_hub_created_at_and_more"),
    ]

    operations = [
        migrations.RunPython(
            snapshot_roles_and_assign_branches,
            restore_legacy_roles_and_branches,
        ),
    ]
