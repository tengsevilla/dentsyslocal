"use client";

import { Loader2 } from "lucide-react";
import { ExamRecordList } from "@/components/pages/patient-record/ExamRecordList";
import { FileGallery } from "@/components/pages/patient-record/FileGallery";
import { PatientRecordHeader } from "@/components/pages/patient-record/PatientRecordHeader";
import { TreatmentLedger } from "@/components/pages/patient-record/TreatmentLedger";
import { usePatient } from "@/hooks/api/usePatient";
import { usePatientFiles } from "@/hooks/api/usePatientFiles";
import { explainError } from "@/lib/errors";

export function PatientRecordPage({ id }: { id: string }) {
  const { patient, error, isLoading, mutate } = usePatient(id);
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
      <PatientRecordHeader
        patient={patient}
        photoFileId={photo?.id ?? null}
        onChanged={() => mutate()}
      />

      <div className="flex-1 space-y-6 p-4 sm:p-6">
        {/* Ledger first and full width — it is what staff open this page for. */}
        <TreatmentLedger patientId={patient.id} />

        <div className="grid gap-6 xl:grid-cols-2">
          <FileGallery patientId={patient.id} />
          <ExamRecordList patientId={patient.id} />
        </div>
      </div>
    </>
  );
}
