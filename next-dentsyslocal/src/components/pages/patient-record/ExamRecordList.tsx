"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { usePatientRecords } from "@/hooks/api/usePatientRecords";
import { hasFindings, type PatientRecord } from "@/lib/api/records";
import { explainError } from "@/lib/errors";
import { formatDate } from "@/lib/format";

const FINDINGS: { key: keyof PatientRecord; label: string }[] = [
  { key: "oral_hyg", label: "Mouth cleanliness" },
  { key: "tongue", label: "Tongue" },
  { key: "lips", label: "Lips" },
  { key: "gingi", label: "Gums" },
  { key: "circ_deposit", label: "Deposits on teeth" },
  { key: "muc_mem", label: "Lining of the mouth" },
];

const PROCEDURES: { key: keyof PatientRecord; label: string }[] = [
  { key: "dent_oralex", label: "Mouth examination" },
  { key: "dent_oralprop", label: "Cleaning" },
  { key: "dent_lcc", label: "Light-cured filling" },
  { key: "dent_extract", label: "Tooth taken out" },
  { key: "dent_others", label: "Something else" },
];

/**
 * Kept, but deliberately secondary to the ledger: the legacy app wrote a new
 * row on every save, so a patient can carry hundreds of near-identical rows and
 * 99.3% of them are blank.
 */
export function ExamRecordList({ patientId }: { patientId: number }) {
  const { records, total, error, isLoading } = usePatientRecords(patientId);

  const withFindings = records.filter(hasFindings);
  // `total` is every row the patient has; `records` is only the newest page.
  const emptyCount = records.length - withFindings.length;
  const olderCount = total - records.length;

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-xl">Mouth examinations</CardTitle>
        {total > 0 ? (
          <span className="text-base text-muted-foreground">
            {total.toLocaleString()} on file
          </span>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        {error ? (
          <p role="alert" className="text-base text-destructive">
            The examinations could not be loaded. {explainError(error)}
          </p>
        ) : isLoading ? (
          <Skeleton className="h-20 w-full" />
        ) : records.length === 0 ? (
          <p className="text-base text-muted-foreground">
            No mouth examination has been written down for this patient.
          </p>
        ) : (
          <>
            {withFindings.map((record) => (
              <article key={record.id} className="rounded-lg border p-4">
                <header className="mb-3">
                  <span className="text-base font-medium">
                    Visit on {formatDate(record.last_visit)}
                  </span>
                </header>

                <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                  {FINDINGS.filter((f) => record[f.key]).map((f) => (
                    <div key={String(f.key)} className="flex gap-2 text-base">
                      <dt className="text-muted-foreground">{f.label}:</dt>
                      <dd className="font-medium">{String(record[f.key])}</dd>
                    </div>
                  ))}
                </dl>

                {PROCEDURES.some((p) => record[p.key]) ? (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {PROCEDURES.filter((p) => record[p.key]).map((p) => (
                      <Badge key={String(p.key)} variant="secondary" className="text-sm">
                        {p.label}
                      </Badge>
                    ))}
                  </div>
                ) : null}

                {record.recommendation ? (
                  <p className="mt-3 whitespace-pre-wrap text-base">
                    <span className="text-muted-foreground">What was advised: </span>
                    {record.recommendation}
                  </p>
                ) : null}
              </article>
            ))}

            {emptyCount > 0 || olderCount > 0 ? (
              <p className="text-base text-muted-foreground">
                {emptyCount > 0
                  ? `${emptyCount.toLocaleString()} of the most recent examinations were left blank.`
                  : null}
                {emptyCount > 0 && olderCount > 0 ? " " : null}
                {olderCount > 0
                  ? `${olderCount.toLocaleString()} older examinations brought over from the old system are not shown here.`
                  : null}
              </p>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
