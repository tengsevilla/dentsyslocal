import { EditPatientPage } from "@/components/pages/patients/EditPatientPage";

// Gated on a cookie read in the (app) layout, so this segment is allowed to
// block. Declared per segment, not just on the layout: the layout opt-out lets
// the layout block but leaves its children unvalidated, which the dev overlay
// reports as a dropped segment.
export const instant = false;


export default async function Page({ params }: PageProps<"/patients/[id]/edit">) {
  const { id } = await params;
  return <EditPatientPage id={id} />;
}
