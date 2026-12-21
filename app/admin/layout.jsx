import AdminPortalShell from "@/components/admin/AdminPortalShell";

export const metadata = {
  title: { default: "Admin · Touchline", template: "%s · Touchline" },
  description: "Touchline competition administration.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
};

export default function AdminLayout({ children }) {
  return (
    <AdminPortalShell>{children}</AdminPortalShell>
  );
}
