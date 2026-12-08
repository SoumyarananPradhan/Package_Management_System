from types import SimpleNamespace
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import IntegrityError, OperationalError, transaction
from django.test import SimpleTestCase, TestCase, override_settings
from rest_framework.test import APIClient

from apps.accounts.models import Organization
from apps.accounts.throttles import get_client_ip


class ClientIpTests(SimpleTestCase):
    @override_settings(NUM_PROXIES=0)
    def test_without_trusted_proxies_uses_remote_addr(self):
        request = SimpleNamespace(
            META={
                "REMOTE_ADDR": "10.0.0.2",
                "HTTP_X_FORWARDED_FOR": "198.51.100.25",
            }
        )

        self.assertEqual(get_client_ip(request), "10.0.0.2")

    @override_settings(NUM_PROXIES=1)
    def test_selects_client_before_one_trusted_proxy(self):
        request = SimpleNamespace(
            META={
                "REMOTE_ADDR": "10.0.0.2",
                "HTTP_X_FORWARDED_FOR": "198.51.100.25",
            }
        )

        self.assertEqual(get_client_ip(request), "198.51.100.25")

    @override_settings(NUM_PROXIES=2)
    def test_selects_client_before_two_trusted_proxies(self):
        request = SimpleNamespace(
            META={
                "REMOTE_ADDR": "10.0.0.3",
                "HTTP_X_FORWARDED_FOR": "198.51.100.25, 10.0.0.2",
            }
        )

        self.assertEqual(get_client_ip(request), "198.51.100.25")

    @override_settings(NUM_PROXIES=2)
    def test_short_forwarded_chain_falls_back_to_remote_addr(self):
        request = SimpleNamespace(
            META={
                "REMOTE_ADDR": "10.0.0.2",
                "HTTP_X_FORWARDED_FOR": "198.51.100.25",
            }
        )

        self.assertEqual(get_client_ip(request), "10.0.0.2")


class UserModelTests(TestCase):
    def setUp(self):
        self.organization = Organization.objects.create(
            name="Account Test Org",
            slug="account-model-test",
        )

    def test_email_is_normalized_and_role_defaults_to_customer(self):
        user = get_user_model().objects.create_user(
            email="Courier.Example@Example.com",
            password="test-password",
            organization=self.organization,
        )

        self.assertEqual(user.email, "courier.example@example.com")
        self.assertEqual(user.role, "CUSTOMER")

    def test_login_lookup_is_case_insensitive(self):
        user = get_user_model().objects.create_user(
            email="person@example.com",
            password="test-password",
            organization=self.organization,
        )

        self.assertEqual(
            get_user_model().objects.get_by_natural_key("PERSON@EXAMPLE.COM"),
            user,
        )

    def test_company_customer_does_not_need_a_legacy_organization(self):
        user = get_user_model().objects.create_user(
            email="company-customer@example.com",
            password="test-password",
            full_name="Company Customer",
        )

        self.assertIsNone(user.organization_id)
        self.assertEqual(user.role, get_user_model().Role.CUSTOMER)

    def test_database_enforces_case_insensitive_email_uniqueness(self):
        user_model = get_user_model()
        user_model.objects.create_user(
            email="person@example.com",
            password="test-password",
            organization=self.organization,
        )

        with self.assertRaises(IntegrityError), transaction.atomic():
            user_model.objects.bulk_create([user_model(email="PERSON@example.com")])


class HealthEndpointTests(SimpleTestCase):
    @override_settings(
        SECURE_SSL_REDIRECT=True,
        SECURE_REDIRECT_EXEMPT=[r"^healthz/?$", r"^readyz/?$"],
    )
    def test_healthz_does_not_open_a_database_connection(self):
        response = self.client.get("/healthz")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})

    @override_settings(
        SECURE_SSL_REDIRECT=True,
        SECURE_REDIRECT_EXEMPT=[r"^healthz/?$", r"^readyz/?$"],
    )
    @patch("config.health.connection.ensure_connection")
    def test_readyz_checks_database_availability(self, ensure_connection):
        response = self.client.get("/readyz")

        self.assertEqual(response.status_code, 200)
        ensure_connection.assert_called_once_with()

    @patch(
        "config.health.connection.ensure_connection",
        side_effect=OperationalError,
    )
    def test_readyz_reports_database_unavailable(self, _ensure_connection):
        response = self.client.get("/readyz")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"status": "unavailable"})


class ApiErrorFormatTests(SimpleTestCase):
    def test_unauthenticated_api_error_uses_the_spec_shape(self):
        from rest_framework.exceptions import NotAuthenticated

        from config.exceptions import api_exception_handler

        response = api_exception_handler(NotAuthenticated(), {})

        self.assertEqual(
            set(response.data),
            {"error"},
        )
        self.assertEqual(
            set(response.data["error"]),
            {"code", "message", "details"},
        )


class AuthenticationApiTests(TestCase):
    def setUp(self):
        cache.clear()
        self.organization = Organization.objects.create(
            name="Legacy Organization",
            slug="legacy",
        )
        self.client = APIClient(enforce_csrf_checks=True)
        self.login_url = "/api/v1/auth/login"
        self.register_url = "/api/v1/auth/register"
        self.csrf_url = "/api/v1/auth/csrf"
        self.me_url = "/api/v1/auth/me"
        self.logout_url = "/api/v1/auth/logout"

    def get_csrf_header(self):
        response = self.client.get(self.csrf_url)
        self.assertEqual(response.status_code, 200)
        return {"HTTP_X_CSRFTOKEN": self.client.cookies["csrftoken"].value}

    def register(self, email="customer@example.com", role="OPS"):
        headers = self.get_csrf_header()
        return self.client.post(
            self.register_url,
            {
                "email": email,
                "organization_slug": "legacy",
                "full_name": "Test Customer",
                "phone": "+91 9999999999",
                "password": "Strong-Password-123",
                "role": role,
            },
            format="json",
            **headers,
        )

    def test_register_and_login_require_csrf(self):
        register_response = self.client.post(
            self.register_url,
            {
                "email": "csrf@example.com",
                "organization_slug": "legacy",
                "full_name": "CSRF Test",
                "password": "Strong-Password-123",
            },
            format="json",
        )
        self.assertEqual(register_response.status_code, 403)

        login_response = self.client.post(
            self.login_url,
            {
                "email": "nobody@example.com",
                "organization_slug": "legacy",
                "password": "Strong-Password-123",
            },
            format="json",
        )
        self.assertEqual(login_response.status_code, 403)

    def test_role_injection_is_ignored_and_register_defaults_to_customer(self):
        response = self.register(role="OPS")

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["role"], "CUSTOMER")
        user = get_user_model().objects.get(email="customer@example.com")
        self.assertEqual(user.role, "CUSTOMER")

    def test_duplicate_email_different_case_fails(self):
        first = self.register()
        self.assertEqual(first.status_code, 201)

        headers = self.get_csrf_header()
        duplicate = self.client.post(
            self.register_url,
            {
                "email": "CUSTOMER@EXAMPLE.COM",
                "organization_slug": "legacy",
                "full_name": "Another Customer",
                "password": "Strong-Password-123",
            },
            format="json",
            **headers,
        )

        self.assertEqual(duplicate.status_code, 400)
        self.assertIn("email", duplicate.data["error"]["details"])

    def test_register_throttle_returns_429(self):
        for index in range(6):
            email = f"customer{index}@example.com"
            response = self.register(email=email)
            if index < 5:
                self.assertEqual(response.status_code, 201)
            else:
                self.assertEqual(response.status_code, 429)

    def test_login_throttle_returns_429(self):
        headers = self.get_csrf_header()
        for index in range(6):
            response = self.client.post(
                self.login_url,
                {
                    "email": "missing@example.com",
                    "organization_slug": "legacy",
                    "password": "Wrong-Password-123",
                },
                format="json",
                **headers,
            )
            if index < 5:
                self.assertEqual(response.status_code, 400)
            else:
                self.assertEqual(response.status_code, 429)

    def test_login_failure_uses_generic_message(self):
        headers = self.get_csrf_header()
        response = self.client.post(
            self.login_url,
            {
                "email": "missing@example.com",
                "organization_slug": "legacy",
                "password": "Wrong-Password-123",
            },
            format="json",
            **headers,
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.data["error"]["message"],
            "Invalid email or password.",
        )

    def test_successful_login_and_me(self):
        user = get_user_model().objects.create_user(
            email="Login.User@Example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Login User",
            phone="+91 8888888888",
        )
        headers = self.get_csrf_header()
        response = self.client.post(
            self.login_url,
            {
                "email": "LOGIN.USER@EXAMPLE.COM",
                "organization_slug": "legacy",
                "password": "Strong-Password-123",
            },
            format="json",
            **headers,
        )

        self.assertEqual(response.status_code, 200)
        me = self.client.get(self.me_url)
        self.assertEqual(me.status_code, 200)
        self.assertEqual(me.data["email"], user.email)

    def test_me_returns_403_when_logged_out(self):
        response = self.client.get(self.me_url)
        self.assertEqual(response.status_code, 403)

    def test_logout_ends_the_session(self):
        get_user_model().objects.create_user(
            email="logout@example.com",
            password="Strong-Password-123",
            organization=self.organization,
            full_name="Logout User",
        )
        headers = self.get_csrf_header()
        login_response = self.client.post(
            self.login_url,
            {
                "email": "logout@example.com",
                "organization_slug": "legacy",
                "password": "Strong-Password-123",
            },
            format="json",
            **headers,
        )
        self.assertEqual(login_response.status_code, 200)

        headers = self.get_csrf_header()
        logout_response = self.client.post(
            self.logout_url,
            {},
            format="json",
            **headers,
        )
        self.assertEqual(logout_response.status_code, 204)
        self.assertEqual(self.client.get(self.me_url).status_code, 403)
