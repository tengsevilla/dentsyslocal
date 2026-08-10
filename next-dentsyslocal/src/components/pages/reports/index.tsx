"use client";

import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/common/PageHeader";
import {
  DateRangePicker,
  defaultRange,
  type DateRange,
} from "@/components/pages/reports/DateRangePicker";
import { IncomeReport } from "@/components/pages/reports/IncomeReport";
import { NewPatientsReport } from "@/components/pages/reports/NewPatientsReport";
import { OutstandingReport } from "@/components/pages/reports/OutstandingReport";
import { StatementReport } from "@/components/pages/reports/StatementReport";
import type { IncomeGroupBy } from "@/lib/api/reports";

export function ReportsPage() {
  const [range, setRange] = useState<DateRange>(defaultRange);
  const [groupBy, setGroupBy] = useState<IncomeGroupBy>("day");
  const [tab, setTab] = useState("income");

  // Money owed and a patient's statement cover the whole history, so a set of
  // dates would only mislead — it is hidden rather than ignored.
  const rangeApplies = tab === "income" || tab === "new-patients";

  return (
    <>
      <PageHeader title="Reports" />

      <div className="flex-1 space-y-6 p-4 sm:p-6">
        {rangeApplies ? (
          <DateRangePicker range={range} onChange={setRange} />
        ) : null}

        <Tabs value={tab} onValueChange={setTab}>
          {/* The variant sets `group-data-horizontal/tabs:h-8`, which a plain
              `h-auto` cannot override — tailwind-merge treats the two as
              different keys, so the 44px triggers spill out of a 32px list. */}
          <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1 group-data-horizontal/tabs:h-auto">
            <TabsTrigger value="income" className="h-11 px-4 text-base">
              Money received
            </TabsTrigger>
            <TabsTrigger value="statement" className="h-11 px-4 text-base">
              One patient&apos;s account
            </TabsTrigger>
            <TabsTrigger value="outstanding" className="h-11 px-4 text-base">
              Who still owes money
            </TabsTrigger>
            <TabsTrigger value="new-patients" className="h-11 px-4 text-base">
              New patients
            </TabsTrigger>
          </TabsList>

          <Card className="mt-4">
            <CardContent className="p-4 sm:p-6">
              <TabsContent value="income" className="mt-0">
                <IncomeReport
                  range={range}
                  groupBy={groupBy}
                  onGroupByChange={setGroupBy}
                />
              </TabsContent>
              <TabsContent value="statement" className="mt-0">
                <StatementReport />
              </TabsContent>
              <TabsContent value="outstanding" className="mt-0">
                <OutstandingReport />
              </TabsContent>
              <TabsContent value="new-patients" className="mt-0">
                <NewPatientsReport range={range} />
              </TabsContent>
            </CardContent>
          </Card>
        </Tabs>
      </div>
    </>
  );
}
