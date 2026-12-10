import { notFound } from "next/navigation";
import { type Metadata } from "next";

import { ComponentGallery } from "./gallery";

/**
 * Every shared component and style token on one page, in light and dark, so
 * primitives are tuned here rather than on a feature page (style guide 05).
 *
 * Open `http://localhost:3000/ui-test/components` while `next dev` is running.
 * Not reachable in production.
 */
export const metadata: Metadata = {
  title: "Component gallery",
  robots: { index: false, follow: false },
};

export default function ComponentGalleryPage() {
  if (process.env.NODE_ENV === "production") return notFound();
  return <ComponentGallery />;
}
