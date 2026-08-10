"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { usePatients } from "@/hooks/api/usePatients";
import { useDebounce } from "@/hooks/common/useDebounce";
import { formatPatientName } from "@/lib/format";

const DESTINATIONS = [
  { label: "Go to Today", href: "/" },
  { label: "Go to Patients", href: "/patients" },
  { label: "Go to Appointments", href: "/calendar" },
  { label: "Go to Reports", href: "/reports" },
  { label: "Add a new patient", href: "/patients/new" },
] as const;

/**
 * A keyboard shortcut for whoever is comfortable with one. It is explicitly
 * NOT the way patients are meant to be found here — Ctrl+K is undiscoverable by
 * definition, and most of this clinic's staff will never press it. The large
 * labelled search box on the Patients page is the supported path; this exists
 * because it is cheap and helps the one person who does know the shortcut.
 *
 * Search, debounce and pagination all come from the existing `usePatients`
 * hook rather than being reimplemented here.
 */
export function CommandPalette({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [term, setTerm] = useState("");
  const search = useDebounce(term);
  const { patients, isLoading } = usePatients({
    search,
    page: 1,
    limit: 8,
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        onOpenChange(!open);
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  function go(href: string) {
    onOpenChange(false);
    setTerm("");
    router.push(href);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-1/4 translate-y-0 overflow-hidden p-0" showCloseButton>
        <DialogHeader className="sr-only">
          <DialogTitle>Find a patient or a page</DialogTitle>
          <DialogDescription>
            Type a patient&apos;s name, or choose where to go.
          </DialogDescription>
        </DialogHeader>

        {/* Composed by hand rather than using CommandDialog, which does not
            forward shouldFilter. The list is already filtered by the server;
            letting cmdk filter it again drops accented matches — "Lepaña"
            searched correctly by the database would be thrown away here. */}
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Type a patient's name…"
            value={term}
            onValueChange={setTerm}
          />
          <CommandList>
            {search && !isLoading && patients.length === 0 ? (
              <CommandEmpty className="text-base">
                No patient found with that name.
              </CommandEmpty>
            ) : null}

            {patients.length > 0 ? (
              <CommandGroup heading="Patients">
                {patients.map((patient) => (
                  <CommandItem
                    key={patient.id}
                    value={`patient-${patient.id}`}
                    onSelect={() => go(`/patients/${patient.id}`)}
                    className="text-base"
                  >
                    <span className="truncate">{formatPatientName(patient)}</span>
                    <span className="ml-auto shrink-0 text-sm text-muted-foreground">
                      {patient.contact || `Patient no. ${patient.id}`}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}

            {patients.length > 0 ? <CommandSeparator /> : null}

            <CommandGroup heading="Pages">
              {DESTINATIONS.map((destination) => (
                <CommandItem
                  key={destination.href}
                  value={destination.label}
                  onSelect={() => go(destination.href)}
                  className="text-base"
                >
                  {destination.label}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
