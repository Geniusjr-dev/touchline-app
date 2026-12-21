import ScheduledMatchEditor from "@/components/admin/ScheduledMatchEditor";

export const metadata = { title: "Match settings" };

export default async function Page({ params }) {
  const { id } = await params;
  return <ScheduledMatchEditor id={id} />;
}
