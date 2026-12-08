import type { Metadata } from "next";
import { AppShell } from "@/components/app/shell";

export const metadata: Metadata = {
  title: "Kairos — Trade",
};

export default function TradeLayout({ children }: LayoutProps<"/app">) {
  return <AppShell>{children}</AppShell>;
}
