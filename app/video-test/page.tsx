import { notFound } from "next/navigation";
import VideoTest from "./VideoTest";

export const metadata = { title: "Omertà — Video test", robots: { index: false, follow: false } };

export default function VideoTestPage() {
  if (process.env.VERCEL_ENV === "production") notFound();
  return <VideoTest />;
}
