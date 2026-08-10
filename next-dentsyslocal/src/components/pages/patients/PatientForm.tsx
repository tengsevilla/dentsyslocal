"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhotoField } from "@/components/pages/patients/PhotoField";
import { createPatient, updatePatient, type Patient, type PatientInput } from "@/lib/api/patients";
import { ApiError } from "@/lib/api/apiClient";
import { uploadFile } from "@/lib/api/files";
import { explainError } from "@/lib/errors";
import { toDateInput } from "@/lib/format";

const PatientSchema = z.object({
  firstname: z.string().trim().min(1, "Please type their first name."),
  lastname: z.string().trim().min(1, "Please type their family name."),
  email: z.union([
    z.literal(""),
    z.email("That email address does not look right. Check for a missing @."),
  ]),
});

type Section = { title: string; fields: FieldSpec[] };
type FieldSpec = {
  name: keyof PatientInput;
  label: string;
  type?: "text" | "date" | "number" | "email" | "tel";
  colSpan?: 1 | 2;
};

/**
 * Grouped rather than one long column: on a tablet the staff member is filling
 * this in with the patient in front of them and needs to find a field fast.
 */
const SECTIONS: Section[] = [
  {
    title: "Who they are",
    fields: [
      { name: "firstname", label: "First name" },
      { name: "middlename", label: "Middle name" },
      { name: "lastname", label: "Family name" },
      { name: "nickname", label: "Nickname" },
      { name: "birthdate", label: "Date of birth", type: "date" },
      { name: "age", label: "Age", type: "number" },
      { name: "gender", label: "Sex" },
      { name: "marital_status", label: "Married or single" },
    ],
  },
  {
    title: "How to contact them",
    fields: [
      { name: "contact", label: "Mobile number", type: "tel" },
      { name: "email", label: "Email address", type: "email" },
      { name: "address", label: "Home address", colSpan: 2 },
      { name: "address_tel", label: "Home telephone", type: "tel" },
    ],
  },
  {
    title: "Work and background",
    fields: [
      { name: "occupation", label: "Job" },
      { name: "nationality", label: "Nationality" },
      { name: "religion", label: "Religion" },
      { name: "office_address", label: "Work address", colSpan: 2 },
      { name: "office_address_tel", label: "Work telephone", type: "tel" },
    ],
  },
  {
    title: "Referral and next of kin",
    fields: [
      { name: "referred_by", label: "Who sent them to us" },
      { name: "referred_by_mobile", label: "That person's mobile", type: "tel" },
      { name: "guardian", label: "Parent or guardian" },
      { name: "guardian_mobile", label: "Parent or guardian's mobile", type: "tel" },
    ],
  },
];

function toFormValues(patient: Patient | null): Record<string, string> {
  const values: Record<string, string> = {};
  for (const section of SECTIONS) {
    for (const field of section.fields) {
      const raw = patient ? patient[field.name as keyof Patient] : null;
      values[field.name] =
        field.type === "date" ? toDateInput(raw as string) : raw == null ? "" : String(raw);
    }
  }
  return values;
}

/** Blank strings must reach the API as NULL, not as "" — 57 legacy rows already carry empty strings. */
function toPayload(values: Record<string, string>): PatientInput {
  const payload: Record<string, string | number | null> = {};
  for (const section of SECTIONS) {
    for (const field of section.fields) {
      const value = values[field.name]?.trim() ?? "";
      if (field.type === "number") {
        payload[field.name] = value === "" ? null : Number(value);
      } else {
        payload[field.name] = value === "" ? null : value;
      }
    }
  }
  return payload as PatientInput;
}

export function PatientForm({
  patient,
  photoFileId = null,
}: {
  patient: Patient | null;
  photoFileId?: number | null;
}) {
  const router = useRouter();
  const [values, setValues] = useState(() => toFormValues(patient));
  const [photo, setPhoto] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  function setField(name: string, value: string) {
    setValues((prev) => {
      const next = { ...prev, [name]: value };
      // Age is stored rather than derived (5,225 legacy rows have no birthdate),
      // so keep it in step when a birthdate is actually entered.
      if (name === "birthdate" && value) {
        const born = new Date(value);
        if (!Number.isNaN(born.getTime())) {
          const now = new Date();
          let age = now.getFullYear() - born.getFullYear();
          const monthDiff = now.getMonth() - born.getMonth();
          if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < born.getDate())) age -= 1;
          if (age >= 0 && age < 130) next.age = String(age);
        }
      }
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const parsed = PatientSchema.safeParse({
      firstname: values.firstname ?? "",
      lastname: values.lastname ?? "",
      email: values.email ?? "",
    });

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        fieldErrors[key] ??= issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    setErrors({});
    setSubmitting(true);

    try {
      const payload = toPayload(values);
      const saved = patient
        ? await updatePatient(patient.id, payload)
        : await createPatient(payload);

      if (photo) {
        // A new patient has no id until the record exists, so the photo is
        // always a second step. A failed upload must not lose the record.
        try {
          await uploadFile(saved.id, photo, "photo");
        } catch (err) {
          toast.error(
            `The patient was saved, but the photo did not go through. ${explainError(err)}`,
          );
          router.push(`/patients/${saved.id}`);
          return;
        }
      }

      toast.success(
        patient
          ? "The changes were saved."
          : `${values.firstname} ${values.lastname} was added to the patient list.`,
      );
      router.push(`/patients/${saved.id}`);
    } catch (err) {
      // A rejected save comes back with meta.fieldErrors keyed by column, so the
      // offending inputs get marked instead of the staff member re-reading a
      // sentence to work out which box is wrong.
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(err.fieldErrors);
      }
      toast.error(explainError(err));
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex-1 space-y-8 p-4 sm:p-6">
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">Photo</h2>
        <PhotoField
          existingFileId={photoFileId}
          file={photo}
          onFileChange={setPhoto}
        />
      </section>

      {SECTIONS.map((section) => (
        <section key={section.title} className="space-y-4">
          <h2 className="text-xl font-semibold">{section.title}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {section.fields.map((field) => (
              <div
                key={field.name}
                className={field.colSpan === 2 ? "sm:col-span-2" : undefined}
              >
                <Label htmlFor={field.name} className="text-base font-medium">
                  {field.label}
                </Label>
                <Input
                  id={field.name}
                  name={field.name}
                  type={field.type ?? "text"}
                  value={values[field.name] ?? ""}
                  onChange={(e) => setField(field.name, e.target.value)}
                  aria-invalid={errors[field.name] ? true : undefined}
                  className="mt-1.5 h-12 text-base"
                />
                {errors[field.name] ? (
                  <p role="alert" className="mt-1 text-base font-medium text-destructive">
                    {errors[field.name]}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ))}

      <div className="flex flex-wrap gap-3 border-t pt-6">
        <Button
          type="submit"
          className="h-12 gap-2 px-6 text-base"
          disabled={submitting}
        >
          {submitting ? (
            <Loader2 className="size-5 animate-spin" aria-hidden />
          ) : null}
          {patient ? "Save these changes" : "Add this patient"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-12 px-6 text-base"
          onClick={() => router.back()}
          disabled={submitting}
        >
          Go back without saving
        </Button>
      </div>
    </form>
  );
}
