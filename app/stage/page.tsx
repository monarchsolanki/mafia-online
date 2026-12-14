import type { Metadata } from "next";
import { ClientOnly } from "@/components/ClientOnly";

export const metadata: Metadata = { title: "Omertà — stage screen", robots: { index: false, follow: false } };

export default function StagePage() {
  return <ClientOnly app="stage" />;
}
