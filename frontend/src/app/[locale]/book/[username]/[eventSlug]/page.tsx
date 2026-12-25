import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import BookingFlow from "@/components/booking/booking-flow";
import { getPublicBookingProfile, getPublicEventType } from "@/lib/public-booking-profile";
import { pageMeta } from "@/lib/site-metadata";
import { EmbedFrame } from "@/components/booking/embed-frame";

// The layout's metadata already looked this profile up, so the event's name costs no extra request.
export async function generateMetadata({ params }: { params: Promise<{ username: string; eventSlug: string }> }): Promise<Metadata> {
  const { username, eventSlug } = await params;
  const profile = await getPublicBookingProfile(username);
  const event = profile?.event_types.find((type) => type.slug === eventSlug);
  if (!profile || !event) return {};
  const name = profile.name || username;
  const t = await getTranslations("booking.meta");
  const title = t("eventTitle", { event: event.name, name });
  const description = t("eventDescription", { event: event.name, name });
  if (!profile.booking_white_label) return pageMeta(`/book/${profile.username}/${event.slug}`, `${title} | TimeIQ`, description);
  // The layout's white-label icons and card apply; only the words change.
  return { title, description, openGraph: { title, description, siteName: name, images: [] }, twitter: { card: "summary", title, description, images: [] } };
}

export default async function BookingFlowPage({ params, searchParams }: {
  params: Promise<{ username: string; eventSlug: string }>;
  searchParams: Promise<{ embed?: string }>;
}) {
  const { embed } = await searchParams;
  const { username, eventSlug } = await params;
  const embedded = embed === "1";
  // Whatever this can't load, the browser asks for again and explains.
  const content = <BookingFlow embed={embedded} initialEvent={await getPublicEventType(username, eventSlug) ?? null} />;
  return embedded ? <EmbedFrame enabled>{content}</EmbedFrame> : content;
}
