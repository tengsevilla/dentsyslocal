"use client";

import { PageHeader } from "@/components/common/PageHeader";
import { PatientForm } from "@/components/pages/patients/PatientForm";

export function NewPatientPage() {
  return (
    <>
      <PageHeader
        title="Add a new patient"
        description="Only the first name and family name are needed to start. Everything else can be filled in later."
      />
      <PatientForm patient={null} />
    </>
  );
}
