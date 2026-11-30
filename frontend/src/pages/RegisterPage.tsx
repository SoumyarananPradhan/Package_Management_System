import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/useAuth";

const schema = z.object({
  fullName: z.string().min(1, "Full name is required").max(150),
  email: z.email("Enter a valid email"),
  phone: z.string().max(32).optional(),
  password: z
    .string()
    .min(8, "Use at least 8 characters")
    .max(128),
});

type FormValues = z.infer<typeof schema>;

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
  });

  const onSubmit = async (values: FormValues) => {
    try {
      await registerUser(
        values.email,
        values.fullName,
        values.password,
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
            name === "password"
          ) {
            const fieldName =
              name === "full_name" ? "fullName" : name;
            setError(fieldName as keyof FormValues, {
              message: Array.isArray(message)
                ? message[0]
                : String(message),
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
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-semibold">Create account</h1>
      <form className="mt-6 space-y-4" onSubmit={handleSubmit(onSubmit)}>
        {[
          ["fullName", "Full name", "text", "name"],
          ["email", "Email", "email", "email"],
          ["phone", "Phone", "tel", "tel"],
          ["password", "Password", "password", "new-password"],
        ].map(([name, label, type, autoComplete]) => (
          <div key={name}>
            <label className="block text-sm font-medium" htmlFor={name}>
              {label}
            </label>
            <input
              id={name}
              type={type}
              autoComplete={autoComplete}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
              {...register(name as keyof FormValues)}
            />
            {errors[name as keyof FormValues]?.message && (
              <p className="mt-1 text-sm text-red-700">
                {String(errors[name as keyof FormValues]?.message)}
              </p>
            )}
          </div>
        ))}
        {errors.root && (
          <p className="text-sm text-red-700" role="alert">
            {errors.root.message}
          </p>
        )}
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {isSubmitting ? "Creating…" : "Register"}
        </button>
      </form>
    </div>
  );
}
