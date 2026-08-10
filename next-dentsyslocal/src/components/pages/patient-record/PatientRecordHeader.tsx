"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Pencil, RotateCcw, Trash2, User } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AuthImage } from "@/components/common/AuthImage";
import { deletePatient, restorePatient, type Patient } from "@/lib/api/patients";
import { explainError } from "@/lib/errors";
import { formatDate, formatPatientName } from "@/lib/format";

export function PatientRecordHeader({
  patient,
  photoFileId,
  onChanged,
}: {
  patient: Patient;
  photoFileId: number | null;
  onChanged: () => void;
}) {
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const details: { label: string; value: string }[] = [
    { label: "Patient number", value: `${patient.id}` },
    { label: "Age", value: patient.age != null ? String(patient.age) : "Not recorded" },
    { label: "Sex", value: patient.gender || "Not recorded" },
    { label: "Date of birth", value: formatDate(patient.birthdate) },
    { label: "Mobile number", value: patient.contact || "Not recorded" },
    { label: "Email", value: patient.email || "Not recorded" },
    { label: "Home address", value: patient.address || "Not recorded" },
    { label: "Marital status", value: patient.marital_status || "Not recorded" },
  ];

  async function handleDelete() {
    setConfirmDelete(false);
    try {
      await deletePatient(patient.id);
      toast.success(
        `${formatPatientName(patient)} was deleted. Their treatments and files were kept.`,
      );
      router.push("/patients");
    } catch (err) {
      toast.error(explainError(err));
    }
  }

  async function handleRestore() {
    try {
      await restorePatient(patient.id);
      onChanged();
      toast.success(`${formatPatientName(patient)} is back on the patient list.`);
    } catch (err) {
      toast.error(explainError(err));
    }
  }

  return (
    <div className="border-b bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start gap-5">
        <div className="size-24 shrink-0 overflow-hidden rounded-xl border bg-muted sm:size-28">
          {photoFileId ? (
            <AuthImage
              fileId={photoFileId}
              alt={`Photo of ${formatPatientName(patient)}`}
              className="size-full object-cover"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-muted-foreground">
              <User className="size-10" aria-hidden />
              <span className="sr-only">No photo on file</span>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">
              {formatPatientName(patient)}
            </h1>
            {patient.deleted_at ? (
              <Badge variant="destructive" className="text-sm">
                Deleted
              </Badge>
            ) : null}
          </div>

          <dl className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            {details.map((detail) => (
              <div key={detail.label} className="min-w-0">
                <dt className="text-sm font-medium text-muted-foreground">
                  {detail.label}
                </dt>
                <dd className="truncate text-base">{detail.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="h-12 gap-2 px-4 text-base">
            <Link href={`/patients/${patient.id}/edit`}>
              <Pencil className="size-5" aria-hidden />
              Change details
            </Link>
          </Button>
          {patient.deleted_at ? (
            <Button
              variant="outline"
              className="h-12 gap-2 px-4 text-base"
              onClick={handleRestore}
            >
              <RotateCcw className="size-5" aria-hidden />
              Bring this record back
            </Button>
          ) : (
            <Button
              variant="outline"
              className="h-12 gap-2 px-4 text-base text-destructive"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="size-5" aria-hidden />
              Delete this patient
            </Button>
          )}
        </div>
      </div>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl">
              Delete {formatPatientName(patient)}?
            </AlertDialogTitle>
            {/* Spells out the consequence and that it can be undone, rather
                than asking "are you sure" about something unstated. */}
            <AlertDialogDescription className="text-base">
              This takes {formatPatientName(patient)} off the patient list and
              out of the reports. Nothing is thrown away — their treatments,
              examinations and files are all kept, and you can bring the record
              back afterwards.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-12 text-base">
              No, keep this record
            </AlertDialogCancel>
            <AlertDialogAction className="h-12 text-base" onClick={handleDelete}>
              Yes, delete this patient
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
