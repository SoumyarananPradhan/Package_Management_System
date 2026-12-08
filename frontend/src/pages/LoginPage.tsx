import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { ApiError } from "../api/client";
import { portalPathForRole } from "../auth/portal";
import { useAuth } from "../auth/useAuth";
import {
  LogisticsHeader,
  LogisticsPage,
} from "../components/LogisticsUI";

const schema = z.object({
  email: z.email("Enter a valid email"),
  organizationSlug: z.string().min(1, "Organization portal is required").max(80),
  password: z.string().min(1, "Password is required"),
});

type FormValues = z.infer<typeof schema>;

const portalHeadings: Record<string, string> = {
  customer: "Customer sign in",
  "delivery-agent": "Delivery agent sign in",
  operations: "Operations sign in",
};

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const title = portalHeadings[searchParams.get("portal") ?? ""] ?? "Log in";
  const demoPassword = import.meta.env.VITE_DEMO_PASSWORD;
  const demoAccounts = [
    { label: "customer", email: import.meta.env.VITE_DEMO_CUSTOMER_EMAIL },
    { label: "delivery agent", email: import.meta.env.VITE_DEMO_AGENT_EMAIL },
    { label: "operations", email: import.meta.env.VITE_DEMO_OPS_EMAIL },
  ].flatMap(({ label, email }) =>
    import.meta.env.VITE_DEMO_MODE === "true" && email?.trim() && demoPassword
      ? [{ label, email, password: demoPassword }]
      : [],
  );
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { organizationSlug: "legacy" },
  });

  const onSubmit = async (values: FormValues) => {
    try {
      const user = await login(
        values.email,
        values.password,
        values.organizationSlug,
      );
      navigate(portalPathForRole(user.role));
    } catch (error) {
      if (error instanceof ApiError) {
        const fields = error.fieldErrors;
        for (const [name, message] of Object.entries(fields)) {
          if (name === "email" || name === "password" || name === "organization_slug") {
            const fieldName = name === "organization_slug" ? "organizationSlug" : name;
            setError(fieldName, {
              message: Array.isArray(message) ? message[0] : String(message),
            });
          }
        }
        if (Object.keys(fields).length === 0) {
          setError("root", { message: error.message });
        }
      }
    }
  };

  return (
    <LogisticsPage className="auth-page">
      <div className="logistics-auth-shell">
        <LogisticsHeader eyebrow="Account access" title={title} />
        <p className="logistics-auth-intro">Sign in to manage shipments and delivery tasks.</p>
        <form className="logistics-simple-form" onSubmit={handleSubmit(onSubmit)}>
          <div className="logistics-field-stack">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              className="logistics-control"
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? "login-email-error" : undefined}
              {...register("email")}
            />
            {errors.email && (
              <p id="login-email-error" className="logistics-validation">
                {errors.email.message}
              </p>
            )}
          </div>
          <div className="logistics-field-stack">
            <label htmlFor="organizationSlug">Organization portal slug</label>
            <input
              id="organizationSlug"
              type="text"
              autoComplete="organization"
              className="logistics-control"
              aria-invalid={Boolean(errors.organizationSlug)}
              aria-describedby={errors.organizationSlug ? "login-organization-error" : undefined}
              {...register("organizationSlug")}
            />
            {errors.organizationSlug && (
              <p id="login-organization-error" className="logistics-validation">
                {errors.organizationSlug.message}
              </p>
            )}
          </div>
          <div className="logistics-field-stack">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              className="logistics-control"
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? "login-password-error" : undefined}
              {...register("password")}
            />
            {errors.password && (
              <p id="login-password-error" className="logistics-validation">
                {errors.password.message}
              </p>
            )}
          </div>
          {demoAccounts.length > 0 && (
            <div className="login-demo-tools" role="group" aria-label="Demo credential helpers">
              <p className="logistics-label">Demo sign-in</p>
              {demoAccounts.map((account) => (
                <button
                  className="logistics-button"
                  key={account.label}
                  type="button"
                  onClick={() => {
                    setValue("email", account.email, { shouldValidate: true });
                    setValue("password", account.password, { shouldValidate: true });
                  }}
                >
                  Fill {account.label} demo credentials
                </button>
              ))}
            </div>
          )}
          {errors.root && (
            <p className="logistics-alert" role="alert">{errors.root.message}</p>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="logistics-button logistics-button--primary"
          >
            {isSubmitting ? "Signing in" : "Log in"}
          </button>
        </form>
        <p className="logistics-auth-footer">
          Need an account? <Link className="logistics-inline-link" to="/register">Register</Link>
        </p>
      </div>
    </LogisticsPage>
  );
}
