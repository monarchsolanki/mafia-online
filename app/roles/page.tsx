import type { Metadata } from "next";
import { ClientOnly } from "@/components/ClientOnly";
import { rolePictures } from "@/lib/server/rolePictures";

export const metadata: Metadata = {
  title: "Omertà — role cards",
  description: "The roles that might be in tonight’s game. Tap a card to turn it over: what it does, how it wins, how to play it.",
  openGraph: { title: "Possible roles — Omertà", description: "Tap a card to turn it over: what the role does, how it wins and how to play it." },
};

export default function RolesPage() {
  return <ClientOnly app="roles" photos={rolePictures()} />;
}
