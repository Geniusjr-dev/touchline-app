import { AuthProvider } from "@/components/AuthProvider";

export const metadata = {
  title: "Touchline Team Portal",
  robots: { index: false, follow: false },
};

export default function Layout({ children }) {
  return <AuthProvider>{children}</AuthProvider>;
}
