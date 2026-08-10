"use client";

import Link from "next/link";
import { CalendarDays, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/common/PageHeader";
import { StatCard } from "@/components/pages/overview/StatCard";
import { useDashboard } from "@/hooks/api/useDashboard";
import { toAmount } from "@/lib/api/treatments";
import { explainError } from "@/lib/errors";
import { formatMoney, formatPatientName, formatTime } from "@/lib/format";

/** Plain words for the four appointment states the database stores. */
const STATUS_WORDS: Record<string, string> = {
  booked: "Booked",
  completed: "Seen",
  cancelled: "Cancelled",
  no_show: "Did not arrive",
};

export function OverviewPage() {
  const { dashboard, error, isLoading } = useDashboard();

  const appointments = dashboard?.todaysAppointments ?? [];
  const recent = dashboard?.recentTreatments ?? [];
  const income = toAmount(dashboard?.todaysIncome?.collected);
  const entriesToday = dashboard?.todaysIncome?.entries ?? 0;

  return (
    <>
      <PageHeader
        title="Today"
        description={new Intl.DateTimeFormat("en-PH", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
        }).format(new Date())}
        actions={
          <Button asChild className="h-12 gap-2 px-5 text-base">
            <Link href="/patients/new">
              <Plus className="size-5" aria-hidden />
              Add a new patient
            </Link>
          </Button>
        }
      />

      <div className="flex-1 space-y-6 p-4 sm:p-6">
        {error ? (
          <p
            role="alert"
            className="rounded-lg border-2 border-destructive/40 bg-destructive/10 px-4 py-3 text-base text-destructive"
          >
            Today&apos;s figures could not be loaded. {explainError(error)}
          </p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard
            label="Appointments today"
            value={appointments.length.toLocaleString()}
            hint={
              appointments.length === 0
                ? "Nobody is booked in for today"
                : `First one is at ${formatTime(appointments[0]?.starts_at)}`
            }
            isLoading={isLoading}
          />
          <StatCard
            label="Money received today"
            value={formatMoney(income)}
            hint={
              entriesToday === 1
                ? "From 1 treatment written up today"
                : `From ${entriesToday} treatments written up today`
            }
            isLoading={isLoading}
          />
          <StatCard
            label="Patients on file"
            value={(dashboard?.activePatients ?? 0).toLocaleString()}
            hint="Not counting deleted records"
            isLoading={isLoading}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle className="text-xl">Appointments today</CardTitle>
              <Button asChild variant="outline" className="h-11 gap-2 px-4 text-base">
                <Link href="/calendar">
                  <CalendarDays className="size-5" aria-hidden />
                  Open the calendar
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <ListSkeleton />
              ) : appointments.length === 0 ? (
                <p className="px-6 pb-6 text-base text-muted-foreground">
                  Nobody is booked in for today. Open the calendar to book
                  someone in.
                </p>
              ) : (
                <ul>
                  {appointments.map((appointment) => (
                    <li key={appointment.id} className="border-t first:border-t-0">
                      <Link
                        href={`/patients/${appointment.patient_id}`}
                        className="flex items-center justify-between gap-3 px-6 py-4 hover:bg-accent hover:text-accent-foreground"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-base font-medium">
                            {formatPatientName({
                              firstname: appointment.patient_firstname,
                              lastname: appointment.patient_lastname,
                            })}
                          </span>
                          {appointment.note ? (
                            <span className="block truncate text-base text-muted-foreground">
                              {appointment.note}
                            </span>
                          ) : null}
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          <Badge variant="secondary" className="text-sm">
                            {STATUS_WORDS[appointment.status] ?? appointment.status}
                          </Badge>
                          <span className="text-base tabular-nums">
                            {formatTime(appointment.starts_at)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-xl">
                Treatments and payments just added
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {isLoading ? (
                <ListSkeleton />
              ) : recent.length === 0 ? (
                <p className="px-6 pb-6 text-base text-muted-foreground">
                  No treatments have been written up yet.
                </p>
              ) : (
                <ul>
                  {recent.map((treatment) => (
                    <li key={treatment.id} className="border-t first:border-t-0">
                      <Link
                        href={`/patients/${treatment.patient_id}`}
                        className="flex items-start justify-between gap-3 px-6 py-4 hover:bg-accent hover:text-accent-foreground"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-base font-medium">
                            {formatPatientName(treatment)}
                          </span>
                          <span className="block truncate text-base text-muted-foreground">
                            {treatment.treatment || "No treatment written down"}
                          </span>
                        </span>
                        <span className="shrink-0 text-base font-semibold tabular-nums">
                          {formatMoney(treatment.credit)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}

function ListSkeleton() {
  return (
    <div className="space-y-3 px-6 pb-6">
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-12 w-full" />
    </div>
  );
}
