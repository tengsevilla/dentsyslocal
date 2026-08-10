"use client";

import { Loader2 } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { PatientForm } from "@/components/pages/patients/PatientForm";
import { usePatient } from "@/hooks/api/usePatient";
import { usePatientFiles } from "@/hooks/api/usePatientFiles";
import { explainError } from "@/lib/errors";
import { formatPatientName } from "@/lib/format";

export function EditPatientPage({ id }: { id: string }) {
  const { patient, error, isLoading } = usePatient(id);
  const { photo } = usePatientFiles(id);

  if (isLoading) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden />
        <p className="text-base text-muted-foreground">Opening the record…</p>
      </div>
    );
  }

  if (error || !patient) {
    return (
      <div className="p-6">
        <p
          role="alert"
          className="rounded-lg border-2 border-destructive/40 bg-destructive/10 px-4 py-3 text-base text-destructive"
        >
          Patient number {id} could not be opened. {explainError(error)}
        </p>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title={formatPatientName(patient)}
        description={`Changing the details for patient number ${patient.id}`}
      />
      <PatientForm patient={patient} photoFileId={photo?.id ?? null} />
    </>
  );
}
