import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { api, ApiError } from "../api/client";
import { portalPathForRole } from "../auth/portal";
import { LogisticsHeader, LogisticsPage } from "../components/LogisticsUI";

const schema = z.object({
  fullName: z.string().min(1, "Full name is required").max(150),
  password: z.string().min(8, "Use at least 8 characters").max(128),
});

type FormValues = z.infer<typeof schema>;

export default function AcceptInvitationPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get("token");
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    if (!token) {
      setError("root", { message: "This invitation link is invalid." });
      return;
    }
    try {
      await api.csrf();
      const user = await api.acceptInvitation({
        token,
        full_name: values.fullName,
        password: values.password,
      });
      navigate(portalPathForRole(user.role), { replace: true });
    } catch (error) {
      setError("root", {
        message:
          error instanceof ApiError
            ? error.message
            : "The invitation could not be accepted.",
      });
    }
  };

  return (
    <LogisticsPage className="auth-page">
      <div className="logistics-auth-shell">
        <LogisticsHeader eyebrow="Organization" title="Accept invitation" />
        <form className="logistics-simple-form" onSubmit={handleSubmit(onSubmit)}>
          <div className="logistics-field-stack">
            <label htmlFor="invite-full-name">Full name</label>
            <input
              id="invite-full-name"
              className="logistics-control"
              autoComplete="name"
              {...register("fullName")}
            />
            {errors.fullName && (
              <p className="logistics-validation">{errors.fullName.message}</p>
            )}
          </div>
          <div className="logistics-field-stack">
            <label htmlFor="invite-password">Password</label>
            <input
              id="invite-password"
              type="password"
              className="logistics-control"
              autoComplete="new-password"
              {...register("password")}
            />
            {errors.password && (
              <p className="logistics-validation">{errors.password.message}</p>
            )}
          </div>
          {errors.root && (
            <p className="logistics-alert" role="alert">
              {errors.root.message}
            </p>
          )}
          <button
            type="submit"
            className="logistics-button logistics-button--primary"
            disabled={isSubmitting || !token}
          >
            {isSubmitting ? "Accepting invitation" : "Accept invitation"}
          </button>
        </form>
      </div>
    </LogisticsPage>
  );
}
