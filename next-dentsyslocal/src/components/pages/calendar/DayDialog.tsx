"use client";

import Link from "next/link";
import { useState } from "react";
import { format } from "date-fns";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PatientPicker } from "@/components/common/PatientPicker";
import {
  createAppointment,
  deleteAppointment,
  updateAppointment,
  type Appointment,
} from "@/lib/api/appointments";
import type { Patient } from "@/lib/api/patients";
import { explainError } from "@/lib/errors";
import { formatPatientName, formatTime } from "@/lib/format";

const STATUS_WORDS: Record<string, string> = {
  booked: "Booked",
  completed: "Seen",
  cancelled: "Cancelled",
  no_show: "Did not arrive",
};

export function DayDialog({
  day,
  appointments,
  onClose,
  onChanged,
}: {
  day: Date | null;
  appointments: Appointment[];
  onClose: () => void;
  onChanged: () => Promise<unknown>;
}) {
  const [adding, setAdding] = useState(false);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [time, setTime] = useState("09:00");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingTime, setEditingTime] = useState("09:00");

  function reset() {
    setAdding(false);
    setPatient(null);
    setTime("09:00");
    setNote("");
    setEditingId(null);
  }

  async function handleBook(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!day || !patient) {
      toast.error("Please choose a patient first.");
      return;
    }

    setSaving(true);
    try {
      await createAppointment({
        patient_id: patient.id,
        // Local wall-clock string, not an ISO UTC stamp: the clinic PC, the API
        // and every tablet are in the same room and the same timezone, and a UTC
        // round-trip is how a 9am booking becomes 1am.
        starts_at: `${format(day, "yyyy-MM-dd")} ${time}:00`,
        note: note.trim() || null,
      });
      await onChanged();
      reset();
      toast.success(
        `${formatPatientName(patient)} is booked in for ${format(day, "d MMMM")}.`,
      );
    } catch (err) {
      toast.error(explainError(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleCancel(appointment: Appointment) {
    try {
      await updateAppointment(appointment.id, { status: "cancelled" });
      await onChanged();
      toast.success("That appointment is now marked as cancelled.");
    } catch (err) {
      toast.error(explainError(err));
    }
  }

  async function handleReschedule(appointment: Appointment) {
    if (!day) return;
    try {
      await updateAppointment(appointment.id, {
        starts_at: `${format(day, "yyyy-MM-dd")} ${editingTime}:00`,
      });
      await onChanged();
      setEditingId(null);
      toast.success("The appointment was moved to the new time.");
    } catch (err) {
      toast.error(explainError(err));
    }
  }

  async function handleDelete(appointment: Appointment) {
    try {
      await deleteAppointment(appointment.id);
      await onChanged();
      toast.success("That appointment was taken off the calendar.");
    } catch (err) {
      toast.error(explainError(err));
    }
  }

  return (
    <Dialog
      open={day !== null}
      onOpenChange={(open) => {
        if (!open) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[85vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl">
            {day ? format(day, "EEEE d MMMM yyyy") : ""}
          </DialogTitle>
          <DialogDescription className="text-base">
            {appointments.length === 0
              ? "Nobody is booked in on this day."
              : `${appointments.length} ${appointments.length === 1 ? "person is" : "people are"} booked in on this day.`}
          </DialogDescription>
        </DialogHeader>

        {appointments.length > 0 ? (
          <ul className="divide-y rounded-lg border">
            {appointments.map((appointment) => (
              <li key={appointment.id} className="p-3">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-base font-semibold tabular-nums">
                    {formatTime(appointment.starts_at)}
                  </span>
                  {appointment.status !== "booked" ? (
                    <Badge variant="secondary" className="text-sm">
                      {STATUS_WORDS[appointment.status] ?? appointment.status}
                    </Badge>
                  ) : null}
                </div>
                <Link
                  href={`/patients/${appointment.patient_id}`}
                  className="block truncate text-base underline-offset-4 hover:underline"
                >
                  {formatPatientName({
                    firstname: appointment.patient_firstname,
                    lastname: appointment.patient_lastname,
                  })}
                </Link>
                {appointment.note ? (
                  <p className="truncate text-base text-muted-foreground">
                    {appointment.note}
                  </p>
                ) : null}

                {editingId === appointment.id ? (
                  <div className="mt-3 flex flex-wrap items-end gap-2">
                    <div>
                      <Label
                        htmlFor={`time-${appointment.id}`}
                        className="text-base font-medium"
                      >
                        New time
                      </Label>
                      <Input
                        id={`time-${appointment.id}`}
                        type="time"
                        value={editingTime}
                        onChange={(e) => setEditingTime(e.target.value)}
                        className="mt-1.5 h-12 w-36 text-base"
                      />
                    </div>
                    <Button
                      className="h-12 px-4 text-base"
                      onClick={() => handleReschedule(appointment)}
                    >
                      Save the new time
                    </Button>
                    <Button
                      variant="ghost"
                      className="h-12 px-4 text-base"
                      onClick={() => setEditingId(null)}
                    >
                      Never mind
                    </Button>
                  </div>
                ) : (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      className="h-11 px-3 text-base"
                      onClick={() => {
                        setEditingId(appointment.id);
                        setEditingTime(
                          format(new Date(appointment.starts_at), "HH:mm"),
                        );
                      }}
                    >
                      Change the time
                    </Button>
                    {appointment.status === "booked" ? (
                      <Button
                        variant="outline"
                        className="h-11 px-3 text-base"
                        onClick={() => handleCancel(appointment)}
                      >
                        Mark as cancelled
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      className="h-11 gap-2 px-3 text-base text-destructive"
                      onClick={() => handleDelete(appointment)}
                    >
                      <Trash2 className="size-4" aria-hidden />
                      Remove
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        ) : null}

        {adding ? (
          <form onSubmit={handleBook} className="space-y-4 border-t pt-4">
            <div>
              <Label className="text-base font-medium">Which patient?</Label>
              <div className="mt-1.5">
                <PatientPicker value={patient} onSelect={setPatient} />
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <div className="w-36">
                <Label htmlFor="appointment-time" className="text-base font-medium">
                  What time?
                </Label>
                <Input
                  id="appointment-time"
                  type="time"
                  value={time}
                  onChange={(e) => setTime(e.target.value)}
                  className="mt-1.5 h-12 text-base"
                />
              </div>
              <div className="min-w-48 flex-1">
                <Label htmlFor="appointment-note" className="text-base font-medium">
                  Note (you can leave this blank)
                </Label>
                <Input
                  id="appointment-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="For example: cleaning"
                  className="mt-1.5 h-12 text-base"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                className="h-12 px-5 text-base"
                disabled={saving}
              >
                {saving ? (
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                ) : null}
                Book this appointment
              </Button>
              <Button
                type="button"
                variant="ghost"
                className="h-12 px-5 text-base"
                onClick={reset}
              >
                Never mind
              </Button>
            </div>
          </form>
        ) : (
          <Button
            className="h-12 w-full gap-2 text-base"
            onClick={() => setAdding(true)}
          >
            <Plus className="size-5" aria-hidden />
            Book someone in on this day
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
