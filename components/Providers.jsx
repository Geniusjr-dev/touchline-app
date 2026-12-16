"use client";
import { AuthProvider } from "@/components/AuthProvider";
import AdminReturnButton from "@/components/AdminReturnButton";
import PullToRefresh from "@/components/PullToRefresh";
import AnalyticsTracker from "@/components/AnalyticsTracker";
import NavigationWarmup from "@/components/NavigationWarmup";
import { ThemeProvider } from "@/lib/theme";
export default function Providers({ children }) {
  return (
    <ThemeProvider>
      <AuthProvider>{children}</AuthProvider>
      <NavigationWarmup />
      <AnalyticsTracker />
      <PullToRefresh />
      <AdminReturnButton />
    </ThemeProvider>
  );
}
