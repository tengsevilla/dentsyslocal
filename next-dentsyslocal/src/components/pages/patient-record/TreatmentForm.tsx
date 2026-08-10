"use client";

import { useState } from "react";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createTreatment } from "@/lib/api/treatments";
import { explainError } from "@/lib/errors";
import { formatMoney, toDateInput } from "@/lib/format";

/**
 * Adding a ledger line is the single most-used action in the app, so it lives
 * inline on the record rather than behind a dialog.
 *
 * `debit == credit` on 6,383 of 6,551 legacy rows — payment is normally settled
 * on the spot — so "Amount paid" mirrors "Amount charged" as it is typed, and
 * only has to be touched on the rare occasion someone is left owing.
 */
export function TreatmentForm({
  patientId,
  onSaved,
}: {
  patientId: number;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(() => toDateInput(new Date()));
  const [treatment, setTreatment] = useState("");
  const [charged, setCharged] = useState("");
  const [paid, setPaid] = useState("");
  const [paidTouched, setPaidTouched] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const chargedValue = Number.parseFloat(charged) || 0;
  const paidValue = Number.parseFloat(paid) || 0;
  const stillOwed = chargedValue - paidValue;

  function handleChargedChange(value: string) {
    setCharged(value);
    if (!paidTouched) setPaid(value);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!treatment.trim()) {
      setError("Please write down what was done before saving.");
      return;
    }

    setSubmitting(true);
    try {
      await createTreatment(patientId, {
        treatment: treatment.trim(),
        debit: chargedValue,
        credit: paidValue,
        balance: stillOwed,
        treatment_date: date || null,
      });
      setTreatment("");
      setCharged("");
      setPaid("");
      setPaidTouched(false);
      onSaved();
      toast.success("Saved to this patient's record.");
    } catch (err) {
      setError(explainError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t bg-muted/30 p-4 sm:p-6"
      aria-labelledby="add-treatment-heading"
    >
      <h3 id="add-treatment-heading" className="text-lg font-semibold">
        Add a treatment
      </h3>

      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <div className="lg:col-span-3">
          <Label htmlFor="treatment-date" className="text-base font-medium">
            Date
          </Label>
          <Input
            id="treatment-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="mt-1.5 h-12 text-base"
          />
        </div>

        <div className="lg:col-span-5">
          <Label htmlFor="treatment-text" className="text-base font-medium">
            What was done
          </Label>
          <Textarea
            id="treatment-text"
            value={treatment}
            onChange={(e) => setTreatment(e.target.value)}
            rows={1}
            placeholder="For example: filling, upper left back tooth"
            className="mt-1.5 min-h-12 text-base"
          />
        </div>

        <div className="lg:col-span-2">
          <Label htmlFor="treatment-charged" className="text-base font-medium">
            Amount charged
          </Label>
          <Input
            id="treatment-charged"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={charged}
            onChange={(e) => handleChargedChange(e.target.value)}
            className="mt-1.5 h-12 text-base tabular-nums"
          />
        </div>

        <div className="lg:col-span-2">
          <Label htmlFor="treatment-paid" className="text-base font-medium">
            Amount paid
          </Label>
          <Input
            id="treatment-paid"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={paid}
            onChange={(e) => {
              setPaidTouched(true);
              setPaid(e.target.value);
            }}
            className="mt-1.5 h-12 text-base tabular-nums"
          />
          <p className="mt-1.5 text-sm text-muted-foreground">
            Filled in for you. Change it only if they did not pay in full.
          </p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button
          type="submit"
          className="h-12 gap-2 px-5 text-base"
          disabled={submitting}
        >
          {submitting ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : (
            <Plus className="size-5" aria-hidden />
          )}
          Save this treatment
        </Button>
        <p className="text-base text-muted-foreground">
          Still owed after this:{" "}
          <span
            className={
              stillOwed > 0
                ? "font-semibold tabular-nums text-destructive"
                : "font-medium tabular-nums text-foreground"
            }
          >
            {formatMoney(stillOwed)}
          </span>
        </p>
        {error ? (
          <p role="alert" className="text-base font-medium text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </form>
  );
}
