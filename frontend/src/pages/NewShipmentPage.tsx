import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { api, ApiError, type QuoteResponse } from "../api/client";
import { ErrorState } from "../components/States";

const schema = z.object({
  senderName: z.string().min(1, "Sender name is required").max(150),
  senderPhone: z.string().min(1, "Sender phone is required").max(32),
  senderAddress: z.string().min(1, "Sender address is required").max(500),
  senderPincode: z.string().regex(/^\d{6}$/, "Use a 6-digit pincode"),
  recipientName: z.string().min(1, "Recipient name is required").max(150),
  recipientPhone: z.string().min(1, "Recipient phone is required").max(32),
  recipientAddress: z
    .string()
    .min(1, "Recipient address is required")
    .max(500),
  recipientPincode: z.string().regex(/^\d{6}$/, "Use a 6-digit pincode"),
  weightGrams: z
    .string()
    .min(1, "Weight is required")
    .refine((value) => /^\d+$/.test(value), "Use a whole number")
    .refine(
      (value) => Number(value) >= 1 && Number(value) <= 30000,
      "Use 1 to 30000 grams",
    ),
  declaredValuePaise: z
    .string()
    .min(1, "Declared value is required")
    .refine((value) => /^\d+$/.test(value), "Use a whole number"),
});

type FormValues = z.infer<typeof schema>;

function fieldMessage(details: unknown, path: string[]): string | undefined {
  let cursor = details as unknown;
  for (const segment of path) {
    if (
      !cursor ||
      typeof cursor !== "object" ||
      !(segment in cursor)
    ) {
      return undefined;
    }
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  if (Array.isArray(cursor)) return String(cursor[0]);
  if (typeof cursor === "string") return cursor;
  return undefined;
}

export default function NewShipmentPage() {
  const navigate = useNavigate();
  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoteError, setQuoteError] = useState<ApiError | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() =>
    crypto.randomUUID(),
  );

  const {
    register,
    handleSubmit,
    getValues,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
  });

  const replaceKey = () => setIdempotencyKey(crypto.randomUUID());

  const getQuote = async () => {
    clearErrors();
    setQuoteError(null);
    const values = getValues();
    try {
      const result = await api.quote({
        weight_grams: Number(values.weightGrams),
        sender_pincode: values.senderPincode,
        recipient_pincode: values.recipientPincode,
        declared_value_paise: Number(values.declaredValuePaise),
      });
      setQuote(result);
    } catch (error) {
      if (error instanceof ApiError) {
        setQuoteError(error);
        for (const [name, message] of Object.entries(error.fieldErrors)) {
          if (name === "sender_pincode") {
            setError("senderPincode", {
              message: Array.isArray(message) ? message[0] : String(message),
            });
          }
          if (name === "recipient_pincode") {
            setError("recipientPincode", {
              message: Array.isArray(message) ? message[0] : String(message),
            });
          }
        }
      }
    }
  };

  const submit = async (values: FormValues) => {
    setSubmitting(true);
    try {
      const shipment = await api.createShipment(
        {
          sender: {
            name: values.senderName,
            phone: values.senderPhone,
            address: values.senderAddress,
            pincode: values.senderPincode,
          },
          recipient: {
            name: values.recipientName,
            phone: values.recipientPhone,
            address: values.recipientAddress,
            pincode: values.recipientPincode,
          },
          weight_grams: Number(values.weightGrams),
          declared_value_paise: Number(values.declaredValuePaise),
        },
        idempotencyKey,
      );
      setIdempotencyKey(crypto.randomUUID());
      navigate(`/app/shipments/${shipment.id}`);
    } catch (error) {
      if (error instanceof ApiError) {
        const details = error.details;
        const mappings: Record<string, keyof FormValues> = {
          senderName: "senderName",
          senderPhone: "senderPhone",
          senderAddress: "senderAddress",
          senderPincode: "senderPincode",
          recipientName: "recipientName",
          recipientPhone: "recipientPhone",
          recipientAddress: "recipientAddress",
          recipientPincode: "recipientPincode",
          weightGrams: "weightGrams",
          declaredValuePaise: "declaredValuePaise",
        };
        for (const [name, field] of Object.entries(mappings)) {
          const message =
            fieldMessage(details, ["sender", name.toLowerCase()]) ??
            fieldMessage(details, [field]);
          if (message) setError(field, { message });
        }
        if (error.status === 422) setError("root", { message: error.message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fields: Array<
    [keyof FormValues, string, string, "text" | "tel" | "number"]
  > = [
    ["senderName", "Sender name", "text", "text"],
    ["senderPhone", "Sender phone", "text", "tel"],
    ["senderAddress", "Sender address", "text", "text"],
    ["senderPincode", "Sender pincode", "text", "text"],
    ["recipientName", "Recipient name", "text", "text"],
    ["recipientPhone", "Recipient phone", "text", "tel"],
    ["recipientAddress", "Recipient address", "text", "text"],
    ["recipientPincode", "Recipient pincode", "text", "text"],
    ["weightGrams", "Weight (grams)", "weight", "number"],
    [
      "declaredValuePaise",
      "Declared value (paise)",
      "value",
      "number",
    ],
  ];

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-semibold">New shipment</h1>
      <form
        className="mt-6 space-y-5"
        onChange={replaceKey}
        onSubmit={handleSubmit(submit)}
      >
        {fields.map(([name, label, placeholder, type]) => (
          <div key={name}>
            <label className="block text-sm font-medium" htmlFor={name}>
              {label}
            </label>
            <input
              id={name}
              type={type}
              placeholder={placeholder}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2"
              aria-invalid={Boolean(errors[name])}
              {...register(name)}
            />
            {errors[name]?.message && (
              <p className="mt-1 text-sm text-red-700">
                {String(errors[name]?.message)}
              </p>
            )}
          </div>
        ))}
        {quoteError && (
          <ErrorState
            title="Could not calculate quote"
            message={quoteError.message}
          />
        )}
        {quote && (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-600">Estimated price</p>
            <p className="mt-1 text-xl font-semibold">
              ₹{(quote.price_paise / 100).toFixed(2)}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {quote.price_paise} paise
            </p>
          </div>
        )}
        {errors.root && (
          <p className="text-sm text-red-700" role="alert">
            {errors.root.message}
          </p>
        )}
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => void getQuote()}
            className="rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold"
          >
            Get quote
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-md bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
          >
            {submitting ? "Booking…" : "Book shipment"}
          </button>
        </div>
      </form>
    </div>
  );
}
