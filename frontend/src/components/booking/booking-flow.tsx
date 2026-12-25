"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { CalendarPicker } from "@/components/booking/calendar-picker";
import { TimeSlots } from "@/components/booking/time-slots";
import { BookingForm, BookingFormData } from "@/components/booking/booking-form";
import { DoneHeading } from "@/components/booking/done-heading";
import { LoadFailed } from "@/components/booking/load-failed";
import { apiFetch, errorKind, isOutage } from "@/lib/api";
import { Calendar, Clock, CheckCircle2, ArrowLeft, MapPin, ExternalLink } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { LogoIcon } from "@/components/logo";
import { ClockLoader } from "@/components/ui/clock-loader";
import { describeSlot, guestTimeZone, slotDates, timeZoneLabel } from "@/lib/booking-time";
import { bookingPrice } from "@/lib/booking-payments";

export interface EventType {
  price_cents: number | null;
  currency: string;
  id: number;
  name: string;
  slug: string;
  duration_minutes: number;
  description: string | null;
  location: string | null;
  color: string;
  buffer_minutes: number;
  host_name: string | null;
  booking_logo?: string | null;
  booking_white_label?: boolean;
  collect_phone: boolean;
  require_phone: boolean;
  collect_company: boolean;
  require_company: boolean;
  collect_url: boolean;
  require_url: boolean;
}

interface AvailableSlot {
  start: string;
}

const noSubscribe = () => () => {};

export default function BookingFlow({ embed = false, initialEvent = null }: { embed?: boolean; initialEvent?: EventType | null }) {
  const params = useParams();
  const username = params.username as string;
  const eventSlug = params.eventSlug as string;
  const t = useTranslations("booking");
  const tc = useTranslations("common");
  const locale = useLocale();

  const [eventType, setEventType] = useState<EventType | null>(initialEvent);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(new Date());
  const [availableSlots, setAvailableSlots] = useState<AvailableSlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null);
  const [loading, setLoading] = useState(!initialEvent);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingConfirmed, setBookingConfirmed] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Bumped when the host's calendars finish re-syncing, so slots refetch quietly.
  const [calendarVersion, setCalendarVersion] = useState(0);
  const [slotsError, setSlotsError] = useState(false);
  // Numbers each slots request. Only the newest one may update the list, so a
  // slow response for a previous date never shows up under the current one.
  const [slotRequests] = useState(() => ({ latest: 0 }));
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  // Dates and times are the guest's own, which the server can't know: they wait for the browser.
  const inBrowser = useSyncExternalStore(noSubscribe, () => true, () => false);

  useEffect(() => {
    if (!initialEvent) fetchEventType();
    refreshCalendars();
  }, []);

  // Slots wait for the event type, so a dead link asks for nothing more.
  useEffect(() => {
    if (eventType && selectedDate) {
      fetchAvailableSlots(selectedDate);
    }
  }, [selectedDate, eventType]);

  useEffect(() => {
    if (eventType && calendarVersion > 0 && selectedDate) {
      fetchAvailableSlots(selectedDate, { quiet: true });
    }
  }, [calendarVersion]);

  function selectDate(date: Date | undefined) {
    setSelectedDate(date);
    setSelectedSlot(null);
    setAvailableSlots([]);
  }

  async function refreshCalendars() {
    try {
      const { refreshed } = await apiFetch<{ refreshed: boolean }>(
        `/api/public/${username}/calendars/refresh`,
        { method: "POST" }
      );
      if (refreshed) setCalendarVersion((v) => v + 1);
    } catch {
      // The cached calendar still applies; booking re-checks before confirming.
    }
  }

  async function fetchEventType() {
    try {
      const data = await apiFetch<EventType>(
        `/api/public/${username}/${eventSlug}`
      );
      setEventType(data);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  async function fetchAvailableSlots(date: Date, { quiet = false } = {}) {
    const request = ++slotRequests.latest;
    if (!quiet) {
      setSlotsLoading(true);
      setSlotsError(false);
      setSelectedSlot(null);
    }
    try {
      const data = (await Promise.all(slotDates(date).map((dateStr) => apiFetch<AvailableSlot[]>(
        `/api/public/${username}/${eventSlug}/slots?date=${dateStr}`
      )))).flat();
      if (request !== slotRequests.latest) return;
      setAvailableSlots(data);
      setSlotsError(false);
      // A quiet refetch keeps the visitor's pick unless that time just got taken.
      setSelectedSlot((prev) =>
        quiet && data.some((slot) => slot.start === prev) ? prev : null
      );
    } catch (e: any) {
      if (request !== slotRequests.latest) return;
      console.error("Failed to fetch slots:", e);
      if (quiet) return;
      setAvailableSlots([]);
      setSlotsError(true);
    } finally {
      if (request === slotRequests.latest) setSlotsLoading(false);
    }
  }

  async function handleBooking(formData: BookingFormData) {
    if (!selectedDate || !selectedSlot) return;
    // The selection is the slot's ISO start, so what was picked is what gets booked.
    const selectedSlotObj = availableSlots.find((slot) => slot.start === selectedSlot);
    if (!selectedSlotObj) return alert(t("slotGone"));

    setBookingLoading(true);
    try {
      const booking = await apiFetch<{ status: string; checkout_url: string | null }>(`/api/public/${username}/${eventSlug}/book`, {
        method: "POST",
        body: JSON.stringify({
          visitor_name: formData.name,
          visitor_email: formData.email,
          visitor_notes: formData.notes || null,
          visitor_phone: formData.phone || null,
          visitor_company: formData.company || null,
          visitor_url: formData.url || null,
          starts_at: selectedSlotObj.start,
          timezone: guestTimeZone(),
        }),
      });
      if (booking.status === "pending_payment" && booking.checkout_url) {
        if (embed) {
          setCheckoutUrl(booking.checkout_url);
          return;
        }
        window.location.assign(booking.checkout_url);
        return;
      }
      setBookingConfirmed(true);
    } catch (e: any) {
      alert(tc(`errors.${errorKind(e)}`));
      // The time may have just been taken; show what is still open.
      fetchAvailableSlots(selectedDate, { quiet: true });
    } finally {
      setBookingLoading(false);
    }
  }

  if (loading) {
    return <ClockLoader fullscreen size="lg" label={t("preparing")} />;
  }

  if (error && isOutage(error)) return <LoadFailed />;

  if (!eventType) {
    return (
      <div className="relative min-h-screen overflow-hidden flex items-center justify-center px-6">
        <div className="aurora-bg aurora-bg-soft" aria-hidden />
        <div className="grain" aria-hidden />
        <div className="relative glass rounded-[1.5rem] p-10 text-center max-w-md">
          <h1 className="text-3xl font-display mb-3">{t("unavailableTitle")}</h1>
          <p className="text-muted-foreground mb-6 text-sm">
            {/* The API's own message is English only. */}
            {t("unavailableBody")}
          </p>
          <Link href={`/book/${username}${embed ? "?embed=1" : ""}`}>
            <Button variant="glass">
              <ArrowLeft className="h-4 w-4" />
              {t("backToProfile")}
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  if (checkoutUrl) {
    return (
      <main className="min-h-screen flex items-center justify-center px-6 py-8">
        <div className="glass rounded-[1.5rem] p-8 text-center max-w-md space-y-4">
          <h1 className="text-2xl font-display">{t("checkoutTitle")}</h1>
          <p className="text-sm text-muted-foreground">{t("checkoutBody")}</p>
          <Button asChild>
            <a href={checkoutUrl} target="_blank" rel="noopener noreferrer">{t("continueToPayment")}</a>
          </Button>
        </div>
      </main>
    );
  }

  if (bookingConfirmed && selectedSlot) {
    const booked = describeSlot(selectedSlot, locale);
    return (
      <div className="relative min-h-screen overflow-hidden flex items-center justify-center px-6">
        <div className="aurora-bg aurora-bg-soft" aria-hidden />
        <div className="grain" aria-hidden />
        <div className="relative reveal reveal-1 max-w-md w-full">
          {/* Celebratory aurora glow */}
          <div
            aria-hidden
            className="absolute inset-0 -m-8 rounded-full opacity-80"
            style={{
              background:
                "radial-gradient(50% 50% at 50% 40%, hsl(var(--aurora-4) / 0.35), transparent 70%)",
              filter: "blur(30px)",
            }}
          />

          <div className="relative glass glass-chroma rounded-[1.75rem] p-10 text-center">
            <div className="relative mb-6 inline-flex">
              <div
                aria-hidden
                className="absolute inset-0 -m-2 rounded-full bg-[hsl(var(--aurora-4))] opacity-30 blur-xl"
              />
              <div className="relative w-16 h-16 rounded-2xl bg-[linear-gradient(135deg,hsl(var(--aurora-4)),hsl(var(--aurora-2)))] flex items-center justify-center shadow-[0_16px_40px_-10px_hsl(var(--aurora-4)/0.55)]">
                <CheckCircle2 className="h-8 w-8 text-white" strokeWidth={2.5} />
              </div>
            </div>

            <div className="text-[10px] font-mono uppercase tracking-[0.25em] text-muted-foreground mb-2">
              {t("confirmedEyebrow")}
            </div>
            <DoneHeading className="font-display text-4xl tracking-[-0.025em] mb-6 text-balance">
              {t("confirmedTitle")}
            </DoneHeading>

            <div className="space-y-2 mb-7">
              <p className="font-semibold text-lg">{eventType.name}</p>
              <p className="text-sm text-muted-foreground font-mono tabular-nums">
                {booked.date}
              </p>
              <p className="text-sm text-muted-foreground font-mono tabular-nums">
                {booked.time}
              </p>
              <p className="text-xs text-muted-foreground font-mono">
                {timeZoneLabel(new Date(selectedSlot))}
              </p>
              {eventType.location && (
                <div className="text-sm text-muted-foreground pt-1">
                  {eventType.location.startsWith("http://") ||
                  eventType.location.startsWith("https://") ? (
                    <a
                      href={eventType.location}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-foreground/80 hover:text-foreground transition-colors underline underline-offset-4 decoration-foreground/20"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {t("joinMeeting")}
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="h-3 w-3" />
                      {eventType.location}
                    </span>
                  )}
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground mb-7">
              {t("confirmationEmail")}
            </p>

            <Link href={`/book/${username}${embed ? "?embed=1" : ""}`}>
              <Button variant="glass" className="w-full">
                <ArrowLeft className="h-4 w-4" />
                {t("backToProfile")}
              </Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <main className="relative min-h-screen overflow-hidden pb-16">
      <div className="aurora-bg aurora-bg-soft" aria-hidden />
      <div className="grain" aria-hidden />

      <div className="relative container mx-auto px-6 lg:px-10 py-10 max-w-6xl">
        <Link
          href={`/book/${username}${embed ? "?embed=1" : ""}`}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-8 font-mono uppercase tracking-[0.15em] text-[11px]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {tc("back")}
        </Link>

        {/* Event header */}
        <div className="mb-10 reveal reveal-1">
          {eventType.booking_logo && (
            // eslint-disable-next-line @next/next/no-img-element -- validated PNG data URL
            <img src={eventType.booking_logo} alt={t("logoAlt", { name: eventType.host_name || username })} className="mb-6 max-h-24 max-w-60 object-contain" />
          )}
          <div className="flex items-center gap-2 mb-4">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: eventType.color }}
            />
            <span className="text-[10px] font-mono uppercase tracking-[0.25em] text-muted-foreground">
              {t("withHost", { name: eventType.host_name || username })}
            </span>
          </div>

          <h1 className="font-display text-4xl lg:text-5xl tracking-[-0.025em] leading-[1.05] mb-5 max-w-3xl">
            {eventType.name}
          </h1>

          <div className="flex items-center gap-6 text-sm text-muted-foreground flex-wrap">
            <div className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              <span className="font-mono tabular-nums">
                {t("minutes", { count: eventType.duration_minutes })}
              </span>
            </div>
            {eventType.price_cents != null && <span>{bookingPrice(eventType.price_cents, eventType.currency, locale)}</span>}
            {eventType.location && (
              <div className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" />
                {eventType.location.startsWith("http://") ||
                eventType.location.startsWith("https://") ? (
                  <a
                    href={eventType.location}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-foreground transition-colors underline underline-offset-4 decoration-foreground/20"
                  >
                    {eventType.location
                      .replace(/^https?:\/\//, "")
                      .split("/")[0]}
                  </a>
                ) : (
                  <span>{eventType.location}</span>
                )}
              </div>
            )}
          </div>

          {eventType.description && (
            <p className="mt-4 text-[15px] text-muted-foreground leading-relaxed max-w-2xl text-pretty">
              {eventType.description}
            </p>
          )}
          {eventType.price_cents != null && <p className="mt-4 text-sm text-muted-foreground">{t("refundPolicy")}</p>}
        </div>

        {/* Booking grid */}
        <div className="grid lg:grid-cols-2 gap-5 reveal reveal-2">
          <div className="glass rounded-[1.5rem] p-6 lg:p-7">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-[10px] font-mono uppercase tracking-[0.2em] text-muted-foreground">
                {t("pickDate")}
              </h2>
              <Calendar className="h-3.5 w-3.5 text-muted-foreground/70" />
            </div>
            <div className="min-h-[19.5rem]">
              {inBrowser && <CalendarPicker selectedDate={selectedDate} onDateSelect={selectDate} />}
            </div>
          </div>

          <div className="space-y-5">
            {selectedDate ? (
              <>
                <div className="glass rounded-[1.5rem] p-6 lg:p-7">
                  <div className="flex items-center justify-between mb-1">
                    <h2 className="text-[10px] font-mono uppercase tracking-[0.2em] text-muted-foreground">
                      {t("availableTimes")}
                    </h2>
                    <Clock className="h-3.5 w-3.5 text-muted-foreground/70" />
                  </div>
                  <p className="min-h-7 text-lg font-display mb-1">
                    {inBrowser && selectedDate.toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric" })}
                  </p>
                  {!inBrowser ? (
                    <div className="flex items-center justify-center py-16"><ClockLoader size="md" label={t("slots.checking")} /></div>
                  ) : slotsError ? (
                    <div className="flex flex-col items-center justify-center py-12 text-center">
                      <p className="text-sm text-muted-foreground mb-3">
                        {t("slotsFailed")}
                      </p>
                      <Button
                        variant="glass"
                        size="sm"
                        onClick={() => fetchAvailableSlots(selectedDate)}
                      >
                        {tc("retry")}
                      </Button>
                    </div>
                  ) : (
                    <TimeSlots
                      slots={availableSlots}
                      date={selectedDate}
                      selectedSlot={selectedSlot}
                      onSlotSelect={setSelectedSlot}
                      loading={slotsLoading}
                    />
                  )}
                </div>

                {selectedSlot && (
                  <div className="glass rounded-[1.5rem] p-6 lg:p-7 reveal reveal-1">
                    <div className="flex items-center justify-between mb-5">
                      <h2 className="text-[10px] font-mono uppercase tracking-[0.2em] text-muted-foreground">
                        {t("yourDetails")}
                      </h2>
                      <span className="text-[10px] font-mono text-muted-foreground tabular-nums">
                        {new Date(selectedSlot).toLocaleDateString(locale, { month: "short", day: "numeric" })} ·{" "}
                        {new Date(selectedSlot).toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}
                      </span>
                    </div>
                    <BookingForm
                      submitLabel={eventType.price_cents != null ? t("continueToPaymentPrice", { price: bookingPrice(eventType.price_cents, eventType.currency, locale) }) : t("confirmBooking")}
                      onSubmit={handleBooking}
                      loading={bookingLoading}
                      collectPhone={eventType.collect_phone}
                      requirePhone={eventType.require_phone}
                      collectCompany={eventType.collect_company}
                      requireCompany={eventType.require_company}
                      collectUrl={eventType.collect_url}
                      requireUrl={eventType.require_url}
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="glass rounded-[1.5rem] py-16 text-center text-muted-foreground text-sm">
                {t("selectDatePrompt")}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        {!embed && !eventType.booking_white_label && <div className="flex items-center justify-center gap-2 mt-16 pt-10 border-t border-foreground/5">
          <LogoIcon className="w-4 h-4" />
          <span className="text-xs text-muted-foreground">
            {t.rich("poweredBy", {
              timeiq: (chunks) => (
                <Link
                  href="/?utm_source=booking_page&utm_medium=powered_by"
                  prefetch={false}
                  className="font-medium text-foreground/80 hover:text-foreground transition-colors"
                >
                  {chunks}
                </Link>
              ),
              yoyo: (chunks) => (
                <a
                  href="https://yoyocode.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-foreground/80 hover:text-foreground transition-colors"
                >
                  {chunks}
                </a>
              ),
            })}
          </span>
        </div>}
      </div>
    </main>
  );
}
