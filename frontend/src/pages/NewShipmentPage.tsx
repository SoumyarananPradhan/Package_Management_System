import { zodResolver } from "@hookform/resolvers/zod";
import { cloneElement, isValidElement, useState, type ReactElement, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { useNavigate } from "react-router-dom";
import { z } from "zod";
import { api, ApiError, type QuoteResponse } from "../api/client";
import {
  LogisticsHeader,
  LogisticsPage,
} from "../components/LogisticsUI";

const schema = z.object({
  senderName: z.string().min(1, "Sender name is required").max(150),
  senderPhone: z.string().min(1, "Sender phone is required").max(32),
  senderAddress: z.string().min(1, "Sender address is required").max(500),
  senderPincode: z.string().regex(/^\d{6}$/, "Use a 6-digit pincode"),
  recipientName: z.string().min(1, "Recipient name is required").max(150),
  recipientPhone: z.string().min(1, "Recipient phone is required").max(32),
  recipientAddress: z.string().min(1, "Recipient address is required").max(500),
  recipientPincode: z.string().regex(/^\d{6}$/, "Use a 6-digit pincode"),
  weightGrams: z
    .string()
    .min(1, "Weight is required")
    .refine((value) => /^\d+$/.test(value), "Use a whole number")
    .refine((value) => Number(value) >= 1 && Number(value) <= 30000, "Use 1 to 30000 grams"),
  declaredValuePaise: z
    .string()
    .min(1, "Declared value is required")
    .refine((value) => /^\d+$/.test(value), "Use a whole number"),
});

type FormValues = z.infer<typeof schema>;
type QuoteSummary = QuoteResponse & {
  senderPincode: string;
  recipientPincode: string;
  weightGrams: number;
  declaredValuePaise: number;
};

function fieldMessage(details: unknown, path: string[]): string | undefined {
  let cursor = details as unknown;
  for (const segment of path) {
    if (!cursor || typeof cursor !== "object" || !(segment in cursor)) return undefined;
    cursor = (cursor as Record<string, unknown>)[segment];
  }
  if (Array.isArray(cursor)) return String(cursor[0]);
  if (typeof cursor === "string") return cursor;
  return undefined;
}

function Field({
  id,
  label,
  error,
  help,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  help?: string;
  children: ReactNode;
}) {
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const describedBy = [help && helpId, error && errorId].filter(Boolean).join(" ") || undefined;
  const control = isValidElement(children)
    ? cloneElement(
        children as ReactElement<{
          "aria-invalid"?: boolean;
          "aria-describedby"?: string;
        }>,
        { "aria-invalid": Boolean(error), "aria-describedby": describedBy },
      )
    : children;
  return (
    <div className="logistics-field-stack">
      <label htmlFor={id}>{label}</label>
      {control}
      {help && <p id={helpId} className="logistics-form-help">{help}</p>}
      {error && <p id={errorId} className="logistics-validation" role="alert">{error}</p>}
    </div>
  );
}

export default function NewShipmentPage() {
  const navigate = useNavigate();
  const [quote, setQuote] = useState<QuoteSummary | null>(null);
  const [quoteError, setQuoteError] = useState<Error | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());

  const {
    register,
    handleSubmit,
    getValues,
    setError,
    clearErrors,
    trigger,
    formState: { errors },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const replaceKey = () => {
    setIdempotencyKey(crypto.randomUUID());
    setQuote(null);
    setQuoteError(null);
  };

  const getQuote = async () => {
    clearErrors();
    setQuote(null);
    setQuoteError(null);
    const valid = await trigger([
      "weightGrams",
      "senderPincode",
      "recipientPincode",
      "declaredValuePaise",
    ]);
    if (!valid) return;
    const values = getValues();
    setQuoting(true);
    try {
      const result = await api.quote({
        weight_grams: Number(values.weightGrams),
        sender_pincode: values.senderPincode,
        recipient_pincode: values.recipientPincode,
        declared_value_paise: Number(values.declaredValuePaise),
      });
      setQuote({
        ...result,
        senderPincode: values.senderPincode,
        recipientPincode: values.recipientPincode,
        weightGrams: Number(values.weightGrams),
        declaredValuePaise: Number(values.declaredValuePaise),
      });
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
      } else {
        setQuoteError(
          error instanceof Error ? error : new Error("Could not calculate quote."),
        );
      }
    } finally {
      setQuoting(false);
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
          const party = name.startsWith("sender") ? "sender" : "recipient";
          const attribute = name
            .slice(party.length)
            .replace(/^[A-Z]/, (letter) => letter.toLowerCase());
          const message =
            fieldMessage(details, [party, attribute]) ?? fieldMessage(details, [field]);
          if (message) setError(field, { message });
        }
        if (error.status === 422) setError("root", { message: error.message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const inputClass = "logistics-control";
  return (
    <LogisticsPage className="new-shipment-page">
      <LogisticsHeader eyebrow="Booking desk" title="New shipment" />
      <form className="logistics-simple-form" onChange={replaceKey} onSubmit={handleSubmit(submit)}>
        <section className="logistics-form-panel">
          <h2>Sender</h2>
          <div className="logistics-form-columns">
            <Field id="senderName" label="Sender name" error={errors.senderName?.message}>
              <input id="senderName" className={inputClass} autoComplete="section-sender name" {...register("senderName")} />
            </Field>
            <Field id="senderPhone" label="Sender phone" error={errors.senderPhone?.message}>
              <input id="senderPhone" className={inputClass} type="tel" inputMode="tel" autoComplete="section-sender tel" {...register("senderPhone")} />
            </Field>
            <Field id="senderAddress" label="Sender address" error={errors.senderAddress?.message}>
              <textarea id="senderAddress" className={inputClass} autoComplete="section-sender street-address" {...register("senderAddress")} />
            </Field>
            <Field id="senderPincode" label="Sender pincode" error={errors.senderPincode?.message}>
              <input id="senderPincode" className={inputClass} type="text" inputMode="numeric" autoComplete="section-sender postal-code" maxLength={6} {...register("senderPincode")} />
            </Field>
          </div>
        </section>

        <section className="logistics-form-panel">
          <h2>Recipient</h2>
          <div className="logistics-form-columns">
            <Field id="recipientName" label="Recipient name" error={errors.recipientName?.message}>
              <input id="recipientName" className={inputClass} autoComplete="section-recipient shipping name" {...register("recipientName")} />
            </Field>
            <Field id="recipientPhone" label="Recipient phone" error={errors.recipientPhone?.message}>
              <input id="recipientPhone" className={inputClass} type="tel" inputMode="tel" autoComplete="section-recipient shipping tel" {...register("recipientPhone")} />
            </Field>
            <Field id="recipientAddress" label="Recipient address" error={errors.recipientAddress?.message}>
              <textarea id="recipientAddress" className={inputClass} autoComplete="section-recipient shipping street-address" {...register("recipientAddress")} />
            </Field>
            <Field id="recipientPincode" label="Recipient pincode" error={errors.recipientPincode?.message}>
              <input id="recipientPincode" className={inputClass} type="text" inputMode="numeric" autoComplete="section-recipient shipping postal-code" maxLength={6} {...register("recipientPincode")} />
            </Field>
          </div>
        </section>

        <section className="logistics-form-panel">
          <h2>Parcel</h2>
          <div className="logistics-form-columns">
            <Field id="weightGrams" label="Weight (grams)" error={errors.weightGrams?.message}>
              <input id="weightGrams" className={inputClass} type="number" inputMode="numeric" min={1} max={30000} step={1} {...register("weightGrams")} />
            </Field>
            <Field
              id="declaredValuePaise"
              label="Declared value (paise)"
              help="Enter a whole amount in paise; 100 paise equals ₹1."
              error={errors.declaredValuePaise?.message}
            >
              <input id="declaredValuePaise" className={inputClass} type="number" inputMode="numeric" min={0} step={1} {...register("declaredValuePaise")} />
            </Field>
          </div>
        </section>

        {quoteError && (
          <div className="logistics-state logistics-state--error" role="alert">
            <h2>Could not calculate quote</h2>
            <p>{quoteError.message}</p>
          </div>
        )}
        {quote && (
          <section className="logistics-quote" aria-label="Quote summary">
            <p className="logistics-eyebrow">Quote summary</p>
            <h2 className="logistics-section-heading logistics-quote__heading">
              Estimated shipping price
            </h2>
            <p className="logistics-quote__price">
              {"₹"}{(quote.price_paise / 100).toFixed(2)}
            </p>
            <dl className="logistics-quote__grid">
              <div className="logistics-field">
                <dt>Origin</dt><dd>{quote.senderPincode} · hub {quote.origin_hub_id}</dd>
              </div>
              <div className="logistics-field">
                <dt>Destination</dt><dd>{quote.recipientPincode} · hub {quote.destination_hub_id}</dd>
              </div>
              <div className="logistics-field">
                <dt>Parcel weight</dt><dd>{quote.weightGrams.toLocaleString()} g</dd>
              </div>
              <div className="logistics-field">
                <dt>Declared value</dt><dd>₹{(quote.declaredValuePaise / 100).toFixed(2)}</dd>
              </div>
            </dl>
          </section>
        )}
        {errors.root && (
          <p className="logistics-alert" role="alert">{errors.root.message}</p>
        )}
        <div className="logistics-form-actions">
          <button type="button" onClick={() => void getQuote()} className="logistics-button" disabled={quoting || submitting}>
            {quoting ? "Calculating" : "Get quote"}
          </button>
          <button
            type="submit"
            disabled={submitting || quoting || !quote}
            className="logistics-button logistics-button--primary"
          >
            {submitting ? "Booking" : "Book shipment"}
          </button>
        </div>
      </form>
    </LogisticsPage>
  );
}
