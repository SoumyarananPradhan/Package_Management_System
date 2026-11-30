import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";

const schema = z.object({
  trackingNumber: z
    .string()
    .trim()
    .regex(/^CT[0-9A-HJKMNP-TV-Z]{12}$/i, "Enter a valid CT tracking number"),
});

export default function TrackPage() {
  const navigate = useNavigate();
  const { register, handleSubmit, formState } = useForm({
    resolver: zodResolver(schema),
  });

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="text-2xl font-semibold">Track a shipment</h1>
      <form
        className="mt-6"
        onSubmit={handleSubmit((values) =>
          navigate(`/track/${values.trackingNumber.toUpperCase()}`),
        )}
      >
        <label className="block text-sm font-medium" htmlFor="tracking-number">
          Tracking number
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="tracking-number"
            className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2"
            placeholder="CT..."
            autoComplete="off"
            aria-invalid={Boolean(formState.errors.trackingNumber)}
            {...register("trackingNumber")}
          />
          <button
            type="submit"
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Track
          </button>
        </div>
        {formState.errors.trackingNumber && (
          <p className="mt-2 text-sm text-red-700">
            {formState.errors.trackingNumber.message}
          </p>
        )}
      </form>
    </div>
  );
}
