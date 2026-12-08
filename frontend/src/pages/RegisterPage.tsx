import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/useAuth";
import { LogisticsHeader, LogisticsPage } from "../components/LogisticsUI";

const schema = z.object({
  fullName: z.string().min(1, "Full name is required").max(150),
  organizationSlug: z.string().min(1, "Organization portal is required").max(80),
  email: z.email("Enter a valid email"),
  phone: z.string().max(32).optional(),
  password: z.string().min(8, "Use at least 8 characters").max(128),
});

type FormValues = z.infer<typeof schema>;

const fields = [
  { name: "fullName", label: "Full name", type: "text", autoComplete: "name" },
  { name: "organizationSlug", label: "Organization portal slug", type: "text", autoComplete: "organization" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "phone", label: "Phone (optional)", type: "tel", autoComplete: "tel" },
  { name: "password", label: "Password", type: "password", autoComplete: "new-password" },
] as const;

export default function RegisterPage() {
  const { register: registerUser } = useAuth();
  const navigate = useNavigate();
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { organizationSlug: "legacy" },
  });

  const onSubmit = async (values: FormValues) => {
    try {
      await registerUser(
        values.email,
        values.fullName,
        values.password,
        values.organizationSlug,
        values.phone,
      );
      navigate("/app/shipments");
    } catch (error) {
      if (error instanceof ApiError) {
        for (const [name, message] of Object.entries(error.fieldErrors)) {
          if (
            name === "email" ||
            name === "full_name" ||
            name === "phone" ||
            name === "password" ||
            name === "organization_slug"
          ) {
            const fieldName =
              name === "full_name"
                ? "fullName"
                : name === "organization_slug"
                  ? "organizationSlug"
                  : name;
            setError(fieldName as keyof FormValues, {
              message: Array.isArray(message) ? message[0] : String(message),
            });
          }
        }
        if (Object.keys(error.fieldErrors).length === 0) {
          setError("root", { message: error.message });
        }
      }
    }
  };

  return (
    <LogisticsPage className="auth-page">
      <div className="logistics-auth-shell">
        <LogisticsHeader eyebrow="Account access" title="Create account" />
        <p className="logistics-auth-intro">Create an account to book and follow shipments.</p>
        <form className="logistics-simple-form" onSubmit={handleSubmit(onSubmit)}>
          {fields.map(({ name, label, type, autoComplete }) => {
            const error = errors[name]?.message;
            return (
              <div className="logistics-field-stack" key={name}>
                <label htmlFor={name}>{label}</label>
                <input
                  id={name}
                  type={type}
                  autoComplete={autoComplete}
                  inputMode={type === "tel" ? "tel" : undefined}
                  className="logistics-control"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `register-${name}-error` : undefined}
                  {...register(name)}
                />
                {error && (
                  <p id={`register-${name}-error`} className="logistics-validation">
                    {String(error)}
                  </p>
                )}
              </div>
            );
          })}
          {errors.root && (
            <p className="logistics-alert" role="alert">{errors.root.message}</p>
          )}
          <button
            type="submit"
            disabled={isSubmitting}
            className="logistics-button logistics-button--primary"
          >
            {isSubmitting ? "Creating account" : "Register"}
          </button>
        </form>
        <p className="logistics-auth-footer">
          Already registered? <Link className="logistics-inline-link" to="/login">Log in</Link>
        </p>
      </div>
    </LogisticsPage>
  );
}
