"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PatientPicker } from "@/components/common/PatientPicker";
import { usePatientStatement } from "@/hooks/api/useReports";
import type { Patient } from "@/lib/api/patients";
import { toAmount } from "@/lib/api/treatments";
import { CLINIC } from "@/lib/clinic";
import { explainError } from "@/lib/errors";
import { formatDate, formatMoney, formatPatientName } from "@/lib/format";

export function StatementReport() {
  const [patient, setPatient] = useState<Patient | null>(null);
  const { statement, error, isLoading } = usePatientStatement(patient?.id ?? null);

  const owed = toAmount(statement?.totals.balanceFromLedger);

  return (
    <div className="space-y-5">
      <div className="max-w-xl" data-print="hide">
        <PatientPicker
          value={patient}
          onSelect={setPatient}
          placeholder="Type the patient's name"
        />
      </div>

      {!patient ? (
        <p className="text-base text-muted-foreground" data-print="hide">
          Choose a patient above to see everything they have been charged and
          everything they have paid.
        </p>
      ) : error ? (
        <p role="alert" className="text-base text-destructive" data-print="hide">
          The statement could not be loaded. {explainError(error)}
        </p>
      ) : isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : statement ? (
        <>
          <div data-print="hide">
            {/* Printing must not depend on knowing Ctrl+P. */}
            <Button
              className="h-12 gap-2 px-5 text-base"
              onClick={() => window.print()}
            >
              <Printer className="size-5" aria-hidden />
              Print this statement
            </Button>
          </div>

          <div data-print="area" className="space-y-5">
            {/* Only shows on paper — on screen the clinic name is already in
                the sidebar and would just be noise. */}
            <header className="hidden print:block">
              <h2 className="text-xl font-semibold">{CLINIC.name}</h2>
              {CLINIC.addressLines.map((line) => (
                <p key={line} className="text-base">
                  {line}
                </p>
              ))}
              {CLINIC.phone ? <p className="text-base">{CLINIC.phone}</p> : null}
              <p className="mt-4 text-lg font-semibold">
                Statement of account for{" "}
                {formatPatientName(statement.patient ?? patient)}
              </p>
              <p className="text-base">
                Printed on {formatDate(new Date().toISOString())}
              </p>
            </header>

            <dl className="flex flex-wrap gap-8 rounded-lg border p-4">
              <div>
                <dt className="text-sm text-muted-foreground">Patient</dt>
                <dd className="text-base font-medium">
                  {formatPatientName(statement.patient ?? patient)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Total charged</dt>
                <dd className="text-base font-semibold tabular-nums">
                  {formatMoney(statement.totals.charged)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Total paid</dt>
                <dd className="text-base font-semibold tabular-nums">
                  {formatMoney(statement.totals.paid)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Still owed</dt>
                <dd
                  className={
                    owed > 0
                      ? "text-base font-semibold tabular-nums text-destructive"
                      : "text-base font-semibold tabular-nums"
                  }
                >
                  {formatMoney(statement.totals.balanceFromLedger)}
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">
                  Treatments on record
                </dt>
                <dd className="text-base font-semibold tabular-nums">
                  {statement.totals.entries}
                </dd>
              </div>
            </dl>

            {statement.lines.length === 0 ? (
              <p className="text-base text-muted-foreground">
                This patient has not been charged for anything yet.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-36 text-base">Date</TableHead>
                    <TableHead className="text-base">What was done</TableHead>
                    <TableHead className="text-right text-base">Charged</TableHead>
                    <TableHead className="text-right text-base">Paid</TableHead>
                    <TableHead className="text-right text-base">Still owed</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {statement.lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell className="whitespace-nowrap py-3 text-base tabular-nums text-muted-foreground">
                        {formatDate(line.treatment_date)}
                      </TableCell>
                      <TableCell className="py-3 text-base">
                        {line.treatment || "Not written down"}
                      </TableCell>
                      <TableCell className="py-3 text-right text-base tabular-nums">
                        {formatMoney(line.debit)}
                      </TableCell>
                      <TableCell className="py-3 text-right text-base tabular-nums">
                        {formatMoney(line.credit)}
                      </TableCell>
                      <TableCell className="py-3 text-right text-base tabular-nums">
                        {formatMoney(line.balance)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
