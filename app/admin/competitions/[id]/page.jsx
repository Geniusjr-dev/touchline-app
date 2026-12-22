import { CompetitionDetail } from "@/components/admin/CompetitionAdminWorkspace";

export default async function Page({ params }) {
  const { id } = await params;
  return <CompetitionDetail id={id} />;
}
