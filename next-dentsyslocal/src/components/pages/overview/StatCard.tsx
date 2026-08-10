import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function StatCard({
  label,
  value,
  hint,
  isLoading,
}: {
  label: string;
  value: string;
  hint?: string;
  isLoading?: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-base font-medium text-muted-foreground">{label}</p>
        {isLoading ? (
          <Skeleton className="mt-2 h-10 w-32" />
        ) : (
          <p className="mt-1 text-4xl font-semibold tabular-nums tracking-tight text-foreground">
            {value}
          </p>
        )}
        {hint ? (
          <p className="mt-1.5 text-base text-muted-foreground">{hint}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
