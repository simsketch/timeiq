import { notFound } from "next/navigation";

// Any path no page claims lands here, so it gets the translated 404 inside the root layout.
export default function UnknownPage() {
  notFound();
}
