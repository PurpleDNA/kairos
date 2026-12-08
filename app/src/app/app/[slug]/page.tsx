import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NarrativeDetail } from "@/components/app/narrative-detail";
import { NARRATIVES } from "@/lib/narratives";

export function generateStaticParams() {
  return NARRATIVES.map((n) => ({ slug: n.slug }));
}

export async function generateMetadata({ params }: PageProps<"/app/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const def = NARRATIVES.find((n) => n.slug === slug);
  return { title: def ? `${def.name} — Kairos` : "Kairos" };
}

export default async function NarrativePage({ params }: PageProps<"/app/[slug]">) {
  const { slug } = await params;
  if (!NARRATIVES.some((n) => n.slug === slug)) notFound();
  return <NarrativeDetail slug={slug} />;
}
