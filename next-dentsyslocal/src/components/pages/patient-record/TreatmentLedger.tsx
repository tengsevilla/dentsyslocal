"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TreatmentForm } from "@/components/pages/patient-record/TreatmentForm";
import { useTreatments } from "@/hooks/api/useTreatments";
import { deleteTreatment, toAmount, type Treatment } from "@/lib/api/treatments";
import { explainError } from "@/lib/errors";
import { formatDate, formatMoney } from "@/lib/format";

/**
 * The ledger is the workflow this clinic actually runs on, so it gets the
 * visual weight on this page — the oral-exam block below it is empty for 99.3%
 * of patients.
 */
export function TreatmentLedger({ patientId }: { patientId: number }) {
  const { treatments, totals, total, error, isLoading, mutate } =
    useTreatments(patientId);
  const [pendingDelete, setPendingDelete] = useState<Treatment | null>(null);

  async function confirmDelete() {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    try {
      await deleteTreatment(target.id);
      await mutate();
      toast.success("That line was removed from the ledger.");
    } catch (err) {
      toast.error(explainError(err));
    }
  }

  return (
    <Card className="border-2">
      <CardHeader className="gap-3 border-b bg-muted/40">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <CardTitle className="text-2xl">Treatments and payments</CardTitle>
          {/* The endpoint paginates, so say plainly what the totals cover. */}
          {total > treatments.length ? (
            <span className="text-base text-muted-foreground">
              Showing the {treatments.length} most recent of{" "}
              {total.toLocaleString()}
            </span>
          ) : null}
        </div>

        <dl className="flex flex-wrap gap-x-8 gap-y-2">
          <div>
            <dt className="text-sm text-muted-foreground">Total charged</dt>
            <dd className="text-xl font-semibold tabular-nums">
              {formatMoney(totals.debit)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Total paid</dt>
            <dd className="text-xl font-semibold tabular-nums">
              {formatMoney(totals.credit)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Still owed</dt>
            <dd
              className={
                totals.balance > 0
                  ? "text-xl font-semibold tabular-nums text-destructive"
                  : "text-xl font-semibold tabular-nums"
              }
            >
              {formatMoney(totals.balance)}
            </dd>
          </div>
        </dl>
      </CardHeader>

      <CardContent className="p-0">
        {error ? (
          <p role="alert" className="px-6 py-6 text-base text-destructive">
            The treatments could not be loaded. {explainError(error)}
          </p>
        ) : isLoading ? (
          <div className="space-y-2 px-6 py-6">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : treatments.length === 0 ? (
          <p className="px-6 py-6 text-base text-muted-foreground">
            Nothing has been written up for this patient yet. Add the first
            treatment using the form below.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-36 text-base">Date</TableHead>
                <TableHead className="text-base">What was done</TableHead>
                <TableHead className="w-32 text-right text-base">Charged</TableHead>
                <TableHead className="w-32 text-right text-base">Paid</TableHead>
                <TableHead className="w-32 text-right text-base">Still owed</TableHead>
                <TableHead className="w-32 text-base">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {treatments.map((treatment) => {
                const balance = toAmount(treatment.balance);
                return (
                  <TableRow key={treatment.id}>
                    <TableCell className="whitespace-nowrap py-4 text-base tabular-nums text-muted-foreground">
                      {formatDate(treatment.treatment_date)}
                    </TableCell>
                    <TableCell className="py-4 text-base">
                      {treatment.treatment || "Not written down"}
                    </TableCell>
                    <TableCell className="py-4 text-right text-base tabular-nums">
                      {formatMoney(treatment.debit)}
                    </TableCell>
                    <TableCell className="py-4 text-right text-base tabular-nums">
                      {formatMoney(treatment.credit)}
                    </TableCell>
                    <TableCell
                      className={
                        balance > 0
                          ? "py-4 text-right text-base font-semibold tabular-nums text-destructive"
                          : "py-4 text-right text-base tabular-nums text-muted-foreground"
                      }
                    >
                      {formatMoney(balance)}
                    </TableCell>
                    <TableCell className="py-4">
                      {/* Word, not just a bin icon, and visible at rest. */}
                      <Button
                        variant="ghost"
                        className="h-11 gap-2 px-3 text-base text-destructive"
                        onClick={() => setPendingDelete(treatment)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                        Remove
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        <TreatmentForm patientId={patientId} onSaved={() => mutate()} />
      </CardContent>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl">
              Remove this line from the ledger?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base">
              “{pendingDelete?.treatment || "This line"}” for{" "}
              {formatMoney(pendingDelete?.debit)} on{" "}
              {formatDate(pendingDelete?.treatment_date)} will stop showing on
              this patient&apos;s record and will no longer be counted in the
              money reports. It is kept in the system and can be brought back by
              whoever looks after the clinic computer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-12 text-base">
              No, keep it
            </AlertDialogCancel>
            <AlertDialogAction className="h-12 text-base" onClick={confirmDelete}>
              Yes, remove it
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
